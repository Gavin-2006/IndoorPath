import { sessionRejected, user } from "./session.js";
import { normalizeShuangliExit } from "../src/data/shuangliExit.js";
export { user, loginMessage } from "./session.js";
export const roles = {
  VIEWER: "只读人员",
  EDITOR: "采集员",
  HR: "人事专员",
  ADMIN: "管理员",
};
export const canMaintainMap = (role) => role === "ADMIN" || role === "EDITOR";
const viewAccess = [
  [
    "查看数据",
    "查看所有楼栋的地图、草稿、房间、地点资料、通行状态、封闭记录和历史版本，预览漫游。",
  ],
  ["个人账号", "查看自己的账号信息，修改登录密码。"],
];
const collectionAccess = [
  ...viewAccess,
  [
    "地图草稿",
    "新建和编辑草稿，维护楼层和房间，导入楼层地图，增删改导航点与连线，标出房门，绑定楼梯和电梯，分别设置 A、B 梯通行状态。发布后生效。",
  ],
  ["地点资料", "维护房间别名、设施位置和入口说明，可批量删除资料。保存后立即生效。"],
  [
    "漫游管理",
    "维护门牌、关联副门、调整楼梯落点，设置开放楼层和 A、B 梯各自的漫游范围。已封闭的通道无法进入。",
  ],
  [
    "紧急封闭",
    "可单独或批量封闭楼层、走廊、楼梯和单部电梯，也可解除封闭。确认后立即生效。",
  ],
];
const personnelAccess = [
  "校内人员管理",
  "查看校内人员名册，批量导入学号和工号，单独或批量重置校内登录密码。",
];
export const roleInfo = {
  VIEWER: viewAccess,
  EDITOR: collectionAccess,
  HR: [personnelAccess, viewAccess[1]],
  ADMIN: [
    ...collectionAccess,
    ["版本管理", "发布地图或恢复历史地图，放弃或重置草稿。"],
    ["楼栋管理", "新增楼栋、修改名称、启用或停用楼栋。"],
    ["账号管理", "添加账号，修改其他账号的角色，单独或批量启用、停用其他账号。"],
    personnelAccess,
  ],
};
export function usernameError(username) {
  if (!username) return "请输入账号。";
  if (!/^[a-z][a-z0-9_-]{2,39}$/.test(username))
    return "账号需以小写字母开头，长度为 3 至 40 位，只能包含小写字母、数字、下划线和短横线。";
  return "";
}
export function passwordError(password) {
  if (password.length < 12 || !password.trim())
    return "密码至少 12 个字符，不能全为空格。";
  if (new TextEncoder().encode(password).length > 72)
    return "密码太长，请减少几个字再试。";
  return "";
}
const messages = {
  bad_login: "账号或密码不正确，请重新输入。",
  unauthorized: "请重新登录后再试。",
  forbidden: "你没有权限执行这项操作，请联系管理员。",
  conflict: "数据已变更，请刷新后核对。",
  payload_too_large: "提交的内容太大，请缩小文件或分批导入。",
  unavailable: "服务暂时不可用，请稍后重试。",
  internal_error: "服务出错了，请稍后重试。",
  invalid_request: "请检查填写的内容。",
  password_rule: "请使用至少 12 个字符的新密码，不能和原密码相同。",
  setup_code: "初始化码无效，请核对后重试。",
  not_found: "这条记录已找不到，请刷新后重新选择。",
  invalid_floor: "请检查楼层地图、起点和目的地。一楼必须开放导航。",
  restricted_passage: "这条通道的出入口暂不可用，请核对楼层地图。",
  point_in_use: "此导航点仍被使用，请先改绑房门、设施、默认起点或通道。",
  point_disconnected: "请把新导航点连接到已有路线。",
  invalid_anchor: "请重新选择房间所在区域和门外的地点。",
  room_conflict: "本层已用过这个房间号或简称，请加上区域名来区分。",
  draft_exists: "已有其他人新建了草稿，请刷新后打开这份草稿。",
  rate_limited: "操作太频繁，请稍等片刻再试。",
  method_not_allowed: "此功能暂时不可用，请联系管理员。",
  not_acceptable: "此功能暂时不可用，请联系管理员。",
  unsupported_media_type: "无法读取这份内容，请检查后重试。",
};
const fields = {
  username: "账号",
  password: "密码",
  label: "楼层名称",
  name: "名称",
  code: "房间号或简称",
  location: "房间位置",
  area: "面积",
  source: "资料来源",
  evidenceRef: "修改说明",
  tags: "搜索关键词",
  reason: "原因",
  detail: "资料内容",
  place: "地点",
  floors: "楼层数",
  from: "下层出入口",
  to: "上层出入口",
  next: "新密码",
  current: "当前密码",
};
function messageFor(result, path, status) {
  if (result.error === "bad_login" && path === "/admin/auth/password")
    return "当前密码不正确，请重新输入。";
  if (status === 429 && path.startsWith("/admin/auth/"))
    return "尝试次数过多，请 5 分钟后再试。";
  if (result.error === "invalid_request" && Array.isArray(result.violations)) {
    const problem = result.violations.find((v) => Object.hasOwn(fields, v.field));
    if (problem) return "请检查“" + fields[problem.field] + "”。" + problem.message;
  }
  const fallback = {
    401: messages.unauthorized,
    403: messages.forbidden,
    409: messages.conflict,
    413: messages.payload_too_large,
    429: messages.rate_limited,
  };
  return (
    messages[result.error] ||
    fallback[status] ||
    (status >= 500 ? messages.unavailable : "暂时没有收到结果，请刷新后查看。")
  );
}
export const segment = (value) => encodeURIComponent(String(value));
let lastRequest = Promise.resolve();
export function request(path, method = "GET", body, optional = false, signal) {
  const owner = user.value;
  const send = () => sendRequest(owner, path, method, body, optional, signal);
  if (!path.startsWith("/admin/")) return send();
  // A rotating HttpOnly cookie is shared by all tabs. Keep normal requests
  // concurrent, but never rotate between sending a write and authenticating it.
  const locks = globalThis.window?.navigator?.locks;
  if (locks) {
    const exclusive = method !== "GET" && path.startsWith("/admin/auth/");
    return locks.request(
      "indoorpath-admin-session",
      { mode: exclusive ? "exclusive" : "shared" },
      send,
    );
  }
  // Browsers without Web Locks still serialize changes within this tab.
  const result = lastRequest.then(send, send);
  lastRequest = result.then(
    () => {},
    () => {},
  );
  return result;
}

async function sendRequest(owner, path, method, body, optional, signal) {
  if (user.value !== owner)
    throw Object.assign(Error("登录状态已变化，请重新操作。"), { status: 401 });
  const response = await fetch("/api/indoorpath/v1" + path, {
    credentials: "same-origin",
    cache: "no-store",
    method,
    headers: {
      "X-Admin-Request": "1",
      ...(body && { "Content-Type": "application/json" }),
      ...(method !== "GET" && owner && { "X-Admin-CSRF": owner.csrf }),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: signal || AbortSignal.timeout(15000),
  }).catch((error) => {
    if (path === "/admin/xiaozhu/ask")
      throw Error("暂时没有收到小筑的回答，请稍后重试。");
    if (method !== "GET" && !["/admin/auth/login", "/admin/auth/setup"].includes(path))
      throw Error("连接中断，暂时无法确认操作结果。请刷新核对后再试。");
    if (error.name === "TimeoutError") throw Error("请求超时，请检查网络后重试。");
    throw Error("暂时连不上系统，请检查网络后重试。");
  });
  const result = (await response.json().catch(() => null)) ?? {};
  if (
    response.status === 401 &&
    result.error !== "bad_login" &&
    path.startsWith("/admin/") &&
    (owner || path === "/admin/auth/me")
  ) {
    sessionRejected(owner);
    if (optional && path === "/admin/auth/me") return null;
  }
  if (optional && response.status === 404 && result.error === "not_found") return null;
  if (!response.ok || !result.requestId || result.data == null) {
    const e = Error(messageFor(result, path, response.status));
    e.status = response.status;
    e.code = result.error;
    e.fields = result.violations;
    throw e;
  }
  return result.data;
}

export const auth = (path, body) =>
  request("/admin/auth/" + path, body ? "POST" : "GET", body, path === "me");
export async function buildingDirectory() {
  try {
    return { items: await request("/admin/buildings"), limited: false };
  } catch (error) {
    if (error.status === 401 || !user.value) throw error;
    // Only the selector can use public data. All map reads still require the admin API.
    const published = await request("/public/buildings");
    return {
      items: published.map((b) => ({ ...b, listed: true })),
      limited: true,
    };
  }
}
export const accounts = (name, body) =>
  request(
    "/admin/accounts" + (name ? "/" + segment(name) : ""),
    name ? "PATCH" : body ? "POST" : "GET",
    body,
  );
export function publications(building) {
  const root = "/admin/publications/" + segment(building);
  const preview = (result) =>
    result ? { ...result, map: normalizeShuangliExit(result.map) } : result;
  const endpoint = (d) => "/drafts/" + segment(d.snapshotId);
  const write = (draft, path, method, body) =>
    request(root + endpoint(draft) + path + "?edit=" + draft.edit, method, body);
  return {
    version: (snapshot) => request(root + "/versions/" + segment(snapshot)).then(preview),
    versions: (page) => request(root + "/versions?page=" + page + "&size=12"),
    draft: () => request(root + "/draft", "GET", undefined, true).then(preview),
    create: (baseId) => request(root + "/drafts", "POST", { baseId }),
    discard: (d) => write(d, "", "DELETE"),
    publish: (d, evidenceRef) => write(d, "/publish", "POST", { evidenceRef }),
    rollback: (baseId, targetId, evidenceRef) =>
      request(root + "/rollback", "POST", { baseId, targetId, evidenceRef }),
    floor: (d, n, body) =>
      write(
        d,
        "/floors" + (n ? "/" + n : ""),
        n ? (body ? "PATCH" : "DELETE") : "POST",
        body,
      ),
    model: (d, n, body) => write(d, "/floors/" + n + "/model", "POST", body),
    saveRooms: (d, n, batch) => write(d, "/floors/" + n + "/rooms", "PATCH", batch),
    room: (d, n, id, body) =>
      write(
        d,
        "/floors/" + n + "/rooms" + (id ? "/" + segment(id) : ""),
        id ? (body ? "PATCH" : "DELETE") : "POST",
        body,
      ),
    passages: (d, body) => write(d, "/passages", "PUT", body),
    passage: (d, p, body) =>
      write(d, "/floors/" + p.floor + "/passages/" + p.edge, "PUT", body),
    connector: (d, id, body) =>
      write(d, "/connectors" + (id ? "/" + segment(id) : ""), id ? "PUT" : "POST", body),
  };
}
