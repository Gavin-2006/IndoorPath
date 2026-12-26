import assert from "node:assert/strict";
import test from "node:test";
import {
  clearWorkspace,
  lastPage,
  readWorkspace,
  saveWorkspace,
} from "../admin/workspace.js";

const admin = { username: "owner", role: "ADMIN", csrf: "sensitive-token" };

function tab(t) {
  const data = new Map();
  const original = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
  Object.defineProperty(globalThis, "sessionStorage", {
    configurable: true,
    value: {
      getItem: (key) => data.get(key) ?? null,
      setItem: (key, value) => data.set(key, value),
      removeItem: (key) => data.delete(key),
    },
  });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "sessionStorage", original);
    else delete globalThis.sessionStorage;
  });
  return data;
}

test("只保存浏览位置，编辑内容、登录凭据和人员导入数据不写入标签页", (t) => {
  const data = tab(t);
  saveWorkspace(admin, {
    tab: "person",
    panel: {
      page: 2,
      query: "T100",
      kind: "STAFF",
      status: "LOCKED",
      checked: ["sensitive-id"],
      raw: "sensitive-import",
    },
    modal: { password: "sensitive-password" },
    draft: "sensitive-draft",
  });
  assert.deepEqual(readWorkspace(admin).panel, {
    page: 2,
    query: "T100",
    kind: "STAFF",
    status: "LOCKED",
  });
  assert.doesNotMatch([...data.values()].join(""), /sensitive/);
  clearWorkspace();
  assert.equal(readWorkspace(admin), null);
});

test("账号或角色变化时清除原浏览位置", (t) => {
  tab(t);
  for (const identity of [
    { ...admin, username: "other" },
    { ...admin, role: "VIEWER" },
  ]) {
    saveWorkspace(admin, { tab: "shield", term: "review" });
    assert.equal(readWorkspace(identity), null);
    assert.equal(readWorkspace(admin), null);
  }
});

test("取消选中草稿房间后刷新不会又选中原房间", (t) => {
  tab(t);
  const view = { tab: "plan", view: "draft", selected: "6107" };
  saveWorkspace(admin, view);
  assert.equal(readWorkspace(admin).panel.selected, "6107");
  saveWorkspace(admin, { ...view, panel: { selected: "" } });
  assert.equal(readWorkspace(admin).panel.selected, "");
});

test("无效的历史版本、页码或缓存不会阻碍打开后台", (t) => {
  const data = tab(t);
  saveWorkspace(admin, { tab: "clock", view: "past", snapshot: "../draft", page: -1 });
  assert.equal(readWorkspace(admin).snapshot, "");
  assert.equal(readWorkspace(admin).page, 1);
  data.set([...data.keys()][0], "{");
  assert.equal(readWorkspace(admin), null);
  assert.equal(data.size, 0);
  Object.defineProperty(globalThis, "sessionStorage", {
    configurable: true,
    get() {
      throw new Error("Storage disabled");
    },
  });
  saveWorkspace(admin, { tab: "go" });
  assert.equal(readWorkspace(admin), null);
  clearWorkspace();
});

test("刷新时保留页码，条目减少时落在最后一个有效页", () => {
  assert.equal(lastPage({ size: 12, total: 32 }, 2), 2);
  assert.equal(lastPage({ size: 12, total: 24 }, 3), 2);
  assert.equal(lastPage({ size: 20, total: 0 }, 3), 1);
});
