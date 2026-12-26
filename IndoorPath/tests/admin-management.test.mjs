import test from "node:test";
import assert from "node:assert/strict";
import {
  auth,
  buildingDirectory,
  canMaintainMap,
  loginMessage,
  passwordError,
  roleInfo,
  user,
  request,
} from "../admin/api.js";
import { endSession, watchSession, sessionWarning } from "../admin/session.js";
import { idleTimeout } from "../src/services/activity.js";
import { mapChanges } from "../admin/diff.js";
import { parseNumbers, parseRoster } from "../admin/personnel.js";

test("角色说明和地图编辑权限一致，发布和名册批量重置分别授权", () => {
  for (const role of ["ADMIN", "EDITOR", "HR", "VIEWER"]) {
    const scope = Object.fromEntries(roleInfo[role]);
    const edit = ["ADMIN", "EDITOR"].includes(role);
    assert.equal(canMaintainMap(role), edit);
    for (const section of ["地图草稿", "漫游管理", "紧急封闭"])
      assert.equal(section in scope, edit);
    if (edit) {
      assert.match(scope["地图草稿"], /增删改导航点与连线/);
      assert.match(scope["紧急封闭"], /批量.*单部电梯/);
      assert.match(scope["漫游管理"], /A、B 梯/);
    }
    assert.equal("版本管理" in scope, role === "ADMIN");
    assert.equal(/批量重置/.test(scope["校内人员管理"]), ["ADMIN", "HR"].includes(role));
  }
  assert.equal(canMaintainMap(undefined), false);
});

test("按名单勾选保留前导零，区分重复编号和格式错误，限制每次 5000 人", () => {
  assert.deepEqual(
    parseNumbers('\uFEFF学号\t工号\r\n"00123456"\tt12345\n00123456,T12345，错号'),
    {
      numbers: ["00123456", "T12345"],
      repeated: ["00123456", "T12345"],
      invalid: ["错号"],
    },
  );
  assert.equal(
    parseNumbers(Array.from({ length: 5001 }, (_, i) => i + 100000).join("\n")).numbers
      .length,
    5001,
  );
});

test("导入按表头分列并保留前导零，重复工号按大写合并", () => {
  const batch = parseRoster('\uFEFF学号\t工号\r\n"00123456"\tt12345\n\tT12345', "STAFF");
  assert.equal(batch.error, "");
  assert.equal(batch.header, "学号、工号");
  assert.equal(batch.duplicates, 1);
  assert.deepEqual(batch.repeated, ["T12345"]);
  assert.deepEqual(batch.entries, [
    { number: "00123456", kind: "STUDENT" },
    { number: "T12345", kind: "STAFF" },
  ]);
  assert.equal(parseRoster("工号\n000002", "STUDENT").entries[0].kind, "STAFF");
  assert.equal(parseRoster("000002", "STAFF").entries[0].kind, "STAFF");
});

test("导入拒绝空表、冲突编号、错误格式、无表头的多列和超限名册", () => {
  for (const invalid of [
    "学号,工号",
    "工号,学号\nt10001,T10001",
    "2026",
    "123456,T10001",
  ]) {
    assert.ok(parseRoster(invalid, "STUDENT").error);
  }
  const text = Array.from({ length: 5000 }, (_, i) => 100000 + i).join("\n");
  assert.equal(parseRoster(text, "STUDENT").error, "");
  assert.match(parseRoster(text + "\n000001", "STUDENT").error, /5000/);
});

test("登录过期后停止加载楼栋，不能转用公开目录", async (t) => {
  user.value = { role: "VIEWER" };
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ requestId: "fixture", error: "unauthorized" }, { status: 401 }),
  );
  await assert.rejects(buildingDirectory(), { status: 401 });
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal(user.value, null);
  assert.match(loginMessage.value, /登录已过期.*重新登录/);
});

test("改密时密码错误、权限不足和服务异常不会误报登录过期", async (t) => {
  user.value = { role: "EDITOR" };
  loginMessage.value = "";
  t.after(() => endSession(user.value));
  const calls = [
    Response.json({ error: "bad_login" }, { status: 401 }),
    new Response("Forbidden", { status: 403 }),
    new Response("Bad Gateway", { status: 502 }),
    new Response("Too many requests", { status: 429 }),
    new Response("", { status: 401 }),
  ];
  t.mock.method(globalThis, "fetch", async () => calls.shift());
  await assert.rejects(auth("password", {}), /当前密码不正确/);
  await assert.rejects(request("/admin/accounts"), /没有权限/);
  await assert.rejects(request("/admin/buildings"), /服务暂时不可用/);
  await assert.rejects(auth("password", {}), /5 分钟/);
  await assert.rejects(request("/public/buildings"), { status: 401 });
  assert.equal(loginMessage.value, "");
  assert.equal(user.value.role, "EDITOR");
});

test("首次打开不提示过期，已登录标签刷新时凭证失效只提示一次", async (t) => {
  const saved = new Map();
  const previous = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
  Object.defineProperty(globalThis, "sessionStorage", {
    configurable: true,
    value: { getItem: (key) => saved.get(key), removeItem: (key) => saved.delete(key) },
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "sessionStorage", previous);
    else delete globalThis.sessionStorage;
    loginMessage.value = "";
  });
  t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 401 }));
  loginMessage.value = "";
  assert.equal(await auth("me"), null);
  assert.equal(loginMessage.value, "");
  saved.set("indoorpath-admin-active", "1");
  assert.equal(await auth("me"), null);
  assert.match(loginMessage.value, /重新登录/);
  assert.equal(saved.size, 0);
});

test("先前账号迟到的登录失效响应不会退出新账号", async (t) => {
  user.value = { role: "EDITOR" };
  t.after(() => {
    user.value = null;
  });
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ requestId: "fixture", error: "unauthorized" }, { status: 401 }),
  );
  const oldRequest = request("/admin/buildings");
  user.value = { role: "VIEWER" };
  await assert.rejects(oldRequest, { status: 401 });
  assert.equal(user.value.role, "VIEWER");
});

function activeEditor(t, authenticate) {
  const listeners = new Map();
  globalThis.document = {
    hidden: false,
    addEventListener: (key, fn) => listeners.set(key, fn),
    removeEventListener: (key) => listeners.delete(key),
  };
  globalThis.window = new EventTarget();
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  user.value = {
    username: "editor",
    role: "EDITOR",
    csrf: "signed-in",
    expiresAt: new Date(now + idleTimeout).toISOString(),
    expiresInMs: idleTimeout,
  };
  const owner = user.value;
  let dispose;
  t.after(() => {
    dispose();
    endSession(user.value);
    loginMessage.value = "";
    delete globalThis.document;
    delete globalThis.window;
  });
  watchSession(owner, (cleanup) => (dispose = cleanup), authenticate);
  return {
    owner,
    advance: (ms) => (now += ms),
    type: (isTrusted = true) => listeners.get("input")({ isTrusted }),
  };
}

test("只有前台真实操作能换发凭证，连续输入只发一次，到期前发出的请求可完成", async (t) => {
  let finish;
  const auth = t.mock.fn(() => new Promise((resolve) => (finish = resolve)));
  const { owner, advance, type } = activeEditor(t, auth);
  type();
  advance(idleTimeout - 1000);
  window.dispatchEvent(new Event("focus"));
  type(false);
  document.hidden = true;
  type();
  document.hidden = false;
  assert.equal(auth.mock.callCount(), 0);
  type();
  type();
  advance(2000);
  window.dispatchEvent(new Event("focus"));
  assert.equal(auth.mock.callCount(), 1);
  assert.deepEqual(auth.mock.calls[0].arguments, ["refresh", {}]);
  const expiresAt = new Date(Date.now() + idleTimeout).toISOString();
  finish({ ...owner, expiresAt });
  await Promise.resolve();
  type();
  assert.equal(auth.mock.callCount(), 1);
  assert.equal(user.value, owner);
  assert.equal(user.value.expiresAt, expiresAt);
  assert.equal(sessionWarning.value, "");
});

test("闲置后只查询登录状态，不接管其他标签页的新账号", async (t) => {
  const auth = t.mock.fn(async () => ({
    ...user.value,
    username: "another",
    csrf: "new",
  }));
  const { advance, type } = activeEditor(t, auth);
  advance(idleTimeout);
  type();
  await Promise.resolve();
  assert.deepEqual(auth.mock.calls[0].arguments, ["me"]);
  assert.equal(user.value, null);
  assert.match(loginMessage.value, /重新登录/);
});

test("退出后迟到的续期响应不能恢复原账号", async (t) => {
  const { advance, type, owner } = activeEditor(t, async () => ({ ...user.value }));
  advance(3600000);
  type();
  endSession(owner);
  await Promise.resolve();
  assert.equal(user.value, null);
  assert.equal(loginMessage.value, "");
});

test("账号表单同时检查字符数和 UTF-8 字节数", () => {
  assert.ok(passwordError("a".repeat(11)));
  assert.ok(passwordError(" ".repeat(12)));
  assert.equal(passwordError("a".repeat(12)), "");
  assert.equal(passwordError("楼".repeat(24)), "");
  assert.ok(passwordError("楼".repeat(24) + "a"));
});

test("仅修改楼栋名称时，发布和回退均能展示名称变化", () => {
  const preview = (name) => ({
    map: { manifest: { building: { name }, levels: [] }, floors: [], connections: [] },
    passages: [],
  });
  const old = preview("图书馆");
  const next = preview("中心图书馆");
  assert.deepEqual(mapChanges(old, old), []);
  assert.deepEqual(mapChanges(old, next), ["楼栋名称 图书馆 → 中心图书馆"]);
  assert.deepEqual(mapChanges(next, old), ["楼栋名称 中心图书馆 → 图书馆"]);
});
