<script setup>
import {
  ref,
  computed,
  watch,
  watchPostEffect,
  nextTick,
  defineAsyncComponent,
  onBeforeUnmount,
} from "vue";
import ZhuMark from "./xiaozhu/ZhuMark.vue";
import BuildingList from "./BuildingList.vue";
import RoamManager from "./RoamManager.vue";
import BatchBar from "./BatchBar.vue";
import BatchDialog from "./BatchDialog.vue";
import Personnel from "./Personnel.vue";
import Operations from "./Operations.vue";
import PassageList from "./PassageList.vue";
import Login from "./Login.vue";
import Plan from "./Plan.vue";
import RoomStudio from "./RoomStudio.vue";
import Editor from "./Editor.vue";
import { closedCars, carFromLink } from "../src/data/liftCars.js";
import { localTime, operatorName, releaseNote } from "./records.js";
import { edgeKey } from "../src/services/passageKey.js";
import { passageMap } from "./passageMap.js";
import { watchSession } from "./session.js";
import { lastPage, readWorkspace, saveWorkspace } from "./workspace.js";
import {
  auth,
  request,
  user,
  roles,
  canMaintainMap,
  buildingDirectory,
  accounts,
  publications,
} from "./api.js";
import mark from "../src/static/guide/mark.svg";
const Xiaozhu = defineAsyncComponent(() => import("./xiaozhu/Xiaozhu.vue"));
const defaultBuilding = import.meta.env.VITE_INDOORPATH_BUILDING_ID?.trim() || "shuangli";
const tabs = [
  ["plan", "楼层地图"],
  ["room", "房间目录"],
  ["layers", "楼层管理"],
  ["route", "通道管理"],
  ["clock", "版本记录"],
  ["shield", "账号管理"],
  ["info", "地点资料"],
  ["report", "楼栋管理"],
  ["person", "校内人员管理"],
  ["go", "漫游管理"],
];
const section = ref(0),
  list = ref([]),
  building = ref(""),
  live = ref(null),
  draft = ref(null),
  historic = ref(null),
  view = ref("live"),
  history = ref(null),
  page = ref(1),
  members = ref([]);
const floor = ref(1),
  selected = ref(""),
  term = ref(""),
  working = ref(false),
  warning = ref(""),
  directoryWarning = ref(""),
  accountWarning = ref(""),
  loadingMembers = ref(false),
  notice = ref(""),
  noticeWarning = ref(false),
  modal = ref(null);
const rail = ref(null);
const studio = ref(null);
const startDrawing = ref(false);
const mapLoad = ref(0);
const roamManager = ref(null);
const panel = ref({});
function leaveDrawing(next) {
  if (roamManager.value) return roamManager.value.beforeLeave(next);
  if (studio.value) studio.value.beforeLeave(next);
  else next();
}
function chooseBuilding(event) {
  const id = event.target.value;
  event.target.value = building.value;
  leaveDrawing(() => switchBuilding(id));
}
function drawRoom(id = "") {
  navigate(0);
  selected.value = id;
  startDrawing.value = !id;
}
function floorSaved({
  draft: revision,
  rooms: updated,
  floor: refreshed,
  passages,
  connections,
}) {
  draft.value.draft = revision;
  if (passages) draft.value.passages = passages;
  if (connections) draft.value.map.connections = connections;
  if (refreshed) Object.assign(model.value, refreshed);
  else model.value.rooms = updated;
  if (buildingInfo.value) {
    buildingInfo.value.edit = revision.edit;
    if (!live.value)
      buildingInfo.value.rooms = map.value.floors.reduce(
        (sum, f) => sum + f.rooms.length,
        0,
      );
  }
}
const api = computed(() => publications(building.value));
const isAdmin = computed(() => user.value?.role === "ADMIN");
const hrOnly = computed(() => user.value?.role === "HR");
const personnelPage = computed(
  () => section.value === 8 && (isAdmin.value || hrOnly.value),
);
const personnel = ref(null);
function visibleTab(i) {
  if (hrOnly.value) return i === 8;
  return isAdmin.value || ![5, 8].includes(i);
}
const canMaintain = computed(() => canMaintainMap(user.value?.role));
const canEdit = computed(() => !!history.value && canMaintain.value);
const accountsPage = computed(() => section.value === 5 && isAdmin.value);
const busy = computed(() => (accountsPage.value ? loadingMembers.value : working.value));
const banner = computed(() => {
  if (accountsPage.value) return accountWarning.value;
  if (section.value !== 7 && warning.value) return warning.value;
  if (directoryWarning.value) return directoryWarning.value;
  if (
    section.value === 0 &&
    !working.value &&
    view.value === "live" &&
    online.value &&
    restrictions.value?.snapshotId !== version.value?.snapshotId
  )
    return "暂时无法核对紧急封闭情况，地图可能未标出最新限制。";
  return "";
});
const buildingInfo = computed(() => list.value.find((b) => b.id === building.value));
const online = computed(() => !!live.value && !!buildingInfo.value?.listed);
const accountSelection = ref(new Set());
const accountBatch = ref(null);
watch([accountsPage, members], () => {
  accountSelection.value.clear();
  accountBatch.value = null;
});
const shownMembers = computed(() =>
  members.value.filter((u) => find(u.username + " " + roles[u.role])),
);
const otherMembers = computed(() =>
  shownMembers.value.filter((u) => u.username !== user.value.username),
);
const selectedAccounts = computed(() =>
  members.value.filter(
    (u) => accountSelection.value.has(u.username) && u.username !== user.value.username,
  ),
);
function reviewAccounts(enabled) {
  const items = selectedAccounts.value.filter((u) => u.enabled !== enabled);
  if (!isAdmin.value || loadingMembers.value || !items.length) return;
  accountBatch.value = { enabled, items, label: enabled ? "启用" : "停用" };
}
async function changeAccounts() {
  const { enabled, items } = accountBatch.value;
  return request("/admin/accounts", "PATCH", {
    enabled,
    accounts: items.map(({ username, role }) => ({ username, role })),
  });
}
function finishAccounts(count) {
  if (count) notify("已" + accountBatch.value.label + " " + count + " 个账号");
  accountBatch.value = null;
  void loadMembers();
}
const current = computed(() =>
  view.value === "draft"
    ? draft.value
    : view.value === "past"
      ? historic.value
      : live.value,
);
const editable = computed(() => view.value === "draft" && canEdit.value);
const map = computed(() => current.value?.map);
const levels = computed(() => map.value?.manifest.levels || []);
const model = computed(() =>
  map.value?.floors.find((f) => f.building.floor === floor.value),
);
const level = computed(() => levels.value.find((l) => l.floor === floor.value));
const rooms = computed(() => model.value?.rooms || []);
const active = computed(() => rooms.value.find((r) => r.id === selected.value));
const labels = ref(false);
const focus = ref(null);
const restrictions = ref(null);
// Refresh only the operational layer. Replacing the draft would discard
// unsaved points and edges when someone changes a closure in another tab.
watch([section, live], ([tab, published], _, cleanup) => {
  if (!published || ![0, 9].includes(tab) || !buildingInfo.value?.listed) return;
  const id = building.value;
  let stopped = false;
  async function checkPassages() {
    if (stopped || document.hidden || working.value) return;
    const s = await request(
      "/public/buildings/" + encodeURIComponent(id) + "/passages",
    ).catch(() => null);
    if (stopped || !s || s.snapshotId !== published.map.manifest.building.snapshotId)
      return;
    if (!restrictions.value || s.passageRevision > restrictions.value.passageRevision)
      restrictions.value = s;
  }
  const timer = setInterval(checkPassages, 30000);
  window.addEventListener("focus", checkPassages);
  cleanup(() => {
    stopped = true;
    clearInterval(timer);
    window.removeEventListener("focus", checkPassages);
  });
});
const emptyFilters = () => ({ term: "", group: "", floor: "", condition: "" });
const filters = ref(emptyFilters());
watch(
  view,
  () => {
    filters.value = emptyFilters();
  },
  { flush: "sync" },
);
const targets = computed(() => passageMap(current.value));
const emergency = computed(() =>
  view.value === "live" &&
  restrictions.value &&
  restrictions.value.snapshotId === version.value?.snapshotId
    ? restrictions.value.closed
    : {},
);
const closedLifts = computed(() =>
  building.value === "shuangli"
    ? closedCars(map.value?.connections, restrictions.value?.closed, floor.value)
    : [],
);
const passageRows = computed(() =>
  (current.value?.passages || [])
    .filter((p) => p.floor === floor.value)
    .map((p) => {
      const key = edgeKey(p.floor, p.from, p.to);
      return {
        ...p,
        key,
        title: targets.value.get(key).name,
        emergency: emergency.value[key],
      };
    }),
);
const highlighted = computed(() =>
  carFromLink(focus.value?.item?.id)
    ? [carFromLink(focus.value.item.id)]
    : focus.value?.nodes.filter((n) => n.floor === floor.value).map((n) => n.nodeId) ||
      [],
);
function locate(key, detail) {
  const source = {
    floor: floor.value,
    term: term.value,
    view: view.value,
    labels: labels.value,
  };
  const target = targets.value.get(key);
  if (!target) {
    changeView(source.view);
    changeFloor(source.floor);
    term.value = source.term;
    notify("当前地图中已无此地点", true);
    return;
  }
  labels.value = false;
  navigate(0);
  const preferred = filters.value.floor || source.floor;
  changeFloor(target.floors.includes(preferred) ? preferred : target.floors[0]);
  focus.value = { ...target, source, key, reason: detail || target.reason };
  nextTick(() => document.querySelector(".board")?.scrollIntoView({ block: "nearest" }));
}
function returnToPassages() {
  const { source } = focus.value;
  filters.value.returnKey = focus.value.key;
  labels.value = source.labels;
  navigate(3);
  changeView(source.view);
  changeFloor(source.floor);
  term.value = source.term;
}
const find = (s) => s.toLowerCase().includes(term.value.trim().toLowerCase());
const survey = ref("");
const shown = computed(() =>
  rooms.value.filter((r) => {
    if (
      section.value === 1 &&
      ((survey.value === "visit" && r.verified) ||
        (survey.value === "purpose" && !r.purposeUncertain))
    )
      return false;
    return find(
      [
        r.code,
        r.plateCode && r.code[0] + r.plateCode,
        r.name,
        r.purpose,
        r.zoneName,
        ...r.tags,
      ].join(" "),
    );
  }),
);
function surveyStatus(r) {
  return [r.verified ? "已核对" : "待核对", r.purposeUncertain ? "用途待确认" : ""]
    .filter(Boolean)
    .join(" · ");
}
function editInDraft(room) {
  if (working.value) return;
  if (!draft.value) return open("create", room);
  const filter = term.value;
  const originalFloor = floor.value;
  changeView("draft");
  if (floor.value !== originalFloor)
    return notify("这层楼已从草稿中移除，请核对楼层。", true);
  term.value = filter;
  openDraftRoom(room.id);
}
function openDraftRoom(id) {
  const item = rooms.value.find((r) => r.id === id);
  if (item && section.value === 0) drawRoom(item.id);
  else if (item) open("room", item);
  else notify("草稿里已找不到这个房间，请核对房间目录。", true);
}
const version = computed(() => map.value?.manifest.building);
const status = computed(() =>
  view.value === "draft" ? "草稿" : view.value === "past" ? "历史版本" : "已发布",
);
let timeout,
  epoch = 0;
function notify(message, isWarning = false) {
  notice.value = message;
  noticeWarning.value = isWarning;
  clearTimeout(timeout);
  timeout = setTimeout(() => (notice.value = ""), 3300);
}
function navigate(i) {
  panel.value = {};
  survey.value = "";
  focus.value = null;
  section.value = i;
  term.value = "";
  selected.value = "";
  if (i === 5) loadMembers();
}
function changeFloor(n) {
  if (!focus.value?.floors.includes(n)) focus.value = null;
  if (section.value === 0) panel.value = {};
  floor.value = n;
  selected.value = "";
  term.value = "";
}
function changeView(which) {
  focus.value = null;
  view.value = which;
  if (!level.value) changeFloor(levels.value[0]?.floor ?? 1);
  else changeFloor(floor.value);
}
function choose(id) {
  focus.value = null;
  selected.value = id;
  term.value = "";
  nextTick(() => {
    if (window.matchMedia("(max-width: 850px)").matches)
      document.querySelector(".board")?.scrollIntoView({ block: "nearest" });
    else rail.value?.querySelector(".current")?.scrollIntoView({ block: "nearest" });
  });
}
function open(type, item) {
  if (!busy.value || ["logout", "profile", "password"].includes(type))
    modal.value = { type, item };
}
function at(n) {
  return map.value.floors.find((f) => f.building.floor === n);
}
function failed(e) {
  warning.value = e.message || "加载失败，请刷新后再试。";
}
async function loadMembers() {
  if (!isAdmin.value || loadingMembers.value) return;
  const owner = user.value;
  loadingMembers.value = true;
  members.value = [];
  accountWarning.value = "";
  try {
    const users = await accounts();
    if (user.value === owner) members.value = users;
  } catch (e) {
    if (user.value === owner) accountWarning.value = "账号列表加载失败。" + e.message;
  } finally {
    if (user.value === owner) loadingMembers.value = false;
  }
}
function clearMap() {
  live.value = draft.value = historic.value = history.value = null;
  restrictions.value = null;
  focus.value = null;
  page.value = 1;
}
function currentPosition() {
  return {
    tab: tabs[section.value][0],
    building: building.value,
    floor: floor.value,
    view: view.value,
    snapshot: version.value?.snapshotId,
    page: page.value,
    selected: selected.value,
    term: term.value,
    labels: labels.value,
    survey: survey.value,
    filters: filters.value,
    panel: panel.value,
    focus: focus.value && { key: focus.value.key, ...focus.value.source },
  };
}
watchPostEffect(() => {
  if (user.value && !working.value && (map.value || [5, 7, 8].includes(section.value)))
    saveWorkspace(user.value, currentPosition());
});

function resume(u) {
  const position = readWorkspace(u);
  const tab = tabs.findIndex(([key]) => key === position?.tab);
  const allowed = tab >= 0 && visibleTab(tab);
  navigate(allowed ? tab : hrOnly.value ? 8 : 0);
  if (allowed) {
    panel.value = position.panel;
    term.value = position.term;
    if (!hrOnly.value) {
      building.value = position.building;
      floor.value = position.floor;
      page.value = position.page;
      labels.value = position.labels;
      survey.value = position.survey;
    }
  }
  if (!hrOnly.value) load(allowed ? position.view : "live", allowed ? position : null);
}
function restoreMapPosition(position) {
  const f = position.filters;
  filters.value = {
    term: f.term,
    floor: levels.value.some((l) => l.floor === f.floor) ? f.floor : "",
    group: f.group === "floor" && view.value !== "live" ? "" : f.group,
    condition: f.condition === "emergency" && view.value !== "live" ? "" : f.condition,
  };
  if (position.floor !== floor.value || position.tab !== tabs[section.value][0]) return;
  term.value = position.term;
  selected.value = rooms.value.some((r) => r.id === position.selected)
    ? position.selected
    : "";
  panel.value = position.panel;
  const key = position.focus?.key;
  const target = targets.value.get(key);
  if (target?.floors.includes(floor.value)) {
    const source = position.focus;
    focus.value = {
      ...target,
      key,
      reason: emergency.value[key] || target.reason,
      source: {
        floor: levels.value.some((l) => l.floor === source.floor)
          ? source.floor
          : floor.value,
        term: "",
        view: view.value,
        labels: source.labels,
      },
    };
  }
  if (selected.value && !editable.value)
    nextTick(() =>
      rail.value?.querySelector(".current")?.scrollIntoView({ block: "nearest" }),
    );
}
async function load(prefer = view.value, position = null) {
  const ticket = ++epoch;
  working.value = true;
  warning.value = "";
  let directoryLoaded = false;
  try {
    const { items, limited } = await buildingDirectory();
    if (ticket !== epoch) return;
    directoryLoaded = true;
    directoryWarning.value = limited
      ? "楼栋管理暂不可用，仅显示已公开楼栋。请稍后重新加载。"
      : "";
    list.value = items;
    const b = building.value
      ? items.find((b) => b.id === building.value)
      : items.find((b) => b.id === defaultBuilding && b.listed && b.snapshotId) ||
        items[0];
    if (!b) {
      clearMap();
      if (building.value && !limited) notify("这栋楼已不在列表中，请重新选择。", true);
      if (!limited) building.value = "";
      if (!accountsPage.value && !personnelPage.value) navigate(7);
      return;
    }
    building.value = b.id;
    const service = api.value;
    // Draft and history must agree before editing. A published map can still be
    // viewed through the authenticated version endpoint if these reads fail.
    const historyPage = async () => {
      if (!b.snapshotId) return { items: [], total: 0, page: 1 };
      const n = position?.page ?? page.value;
      const rows = await service.versions(n);
      const valid = lastPage(rows, n);
      return valid === n ? rows : service.versions(valid);
    };
    const revisions = Promise.all([service.draft(), historyPage()]).catch((e) => {
      if (!b.snapshotId || e.status === 401) throw e;
      return [null, null];
    });
    const previous = position?.view === "past" ? position.snapshot : "";
    const [pub, [d, h], passages, oldVersion] = await Promise.all([
      b.snapshotId ? service.version(b.snapshotId) : null,
      revisions,
      b.snapshotId && b.listed
        ? request("/public/buildings/" + encodeURIComponent(b.id) + "/passages").catch(
            () => null,
          )
        : null,
      previous && b.snapshotId && previous !== b.snapshotId
        ? service.version(previous).catch((e) => {
            if (e.status === 401) throw e;
            return null;
          })
        : null,
    ]);
    if (ticket !== epoch) return;
    if (
      (!pub && !d) ||
      (d && d.draft.baseId !== (b.snapshotId || d.draft.snapshotId)) ||
      (h &&
        b.snapshotId &&
        h.page === 1 &&
        !h.items.some((r) => r.active && r.snapshotId === b.snapshotId))
    )
      throw Error("地图刚刚更新，请重新加载。");
    restrictions.value = passages;
    mapLoad.value++;
    live.value = pub;
    draft.value = d;
    history.value = h;
    page.value = h?.page ?? 1;
    const past =
      oldVersion?.map?.manifest?.building?.snapshotId === previous ? oldVersion : null;
    historic.value = past;
    if (!h) warning.value = "草稿或版本记录加载失败，当前仅显示已发布地图。";
    changeView(d && (!pub || prefer === "draft") ? "draft" : past ? "past" : "live");
    if (position && position.view === view.value) restoreMapPosition(position);
    else if (position) notify("原先查看的版本已不可用，已切换到当前地图。", true);
  } catch (e) {
    if (ticket !== epoch) return;
    clearMap();
    if (directoryLoaded) warning.value = "地图加载失败。" + e.message;
    else {
      list.value = [];
      directoryWarning.value = "楼栋列表加载失败。" + e.message;
    }
  } finally {
    if (ticket === epoch) working.value = false;
  }
}
function refresh() {
  if (map.value) return load(view.value, currentPosition());
  // A failed initial request cleared the map. Retry the same view while the
  // operator is still on the same building and tab.
  const saved = readWorkspace(user.value);
  if (saved?.tab === tabs[section.value][0] && saved.building === building.value)
    return load(saved.view, saved);
  return load();
}
async function switchBuilding(id, prefer = "live", tab = 0) {
  filters.value = emptyFilters();
  building.value = id;
  clearMap();
  changeFloor(1);
  navigate(tab);
  await load(prefer);
}
async function versions(n) {
  if (working.value) return;
  const ticket = ++epoch;
  working.value = true;
  try {
    const result = await api.value.versions(n);
    if (ticket !== epoch) return;
    warning.value = "";
    history.value = result;
    page.value = n;
  } catch (e) {
    if (ticket === epoch) failed(e);
  } finally {
    if (ticket === epoch) working.value = false;
  }
}
async function inspect(row) {
  if (working.value) return;
  const ticket = ++epoch;
  working.value = true;
  try {
    const result = await api.value.version(row.snapshotId);
    if (ticket !== epoch) return;
    warning.value = "";
    historic.value = result;
    changeView(row.active ? "live" : "past");
    navigate(0);
  } catch (e) {
    if (ticket === epoch) failed(e);
  } finally {
    if (ticket === epoch) working.value = false;
  }
}
async function saved({ message, prefer }) {
  if (!modal.value) return;
  const { type, item } = modal.value;
  const filter = term.value;
  const tab = section.value,
    site = building.value,
    levelBefore = floor.value;
  modal.value = null;
  notify(message);
  if (!user.value) return;
  if (accountsPage.value) return loadMembers();
  const selection = selected.value;
  page.value = 1;
  await load(prefer === "keep" ? view.value : prefer);
  if (tab !== section.value || site !== building.value || levelBefore !== floor.value)
    return;
  if (rooms.value.some((r) => r.id === selection)) selected.value = selection;
  if (tab === 1 && ["room", "deleteRoom", "create"].includes(type)) term.value = filter;
  if (!editable.value) return;
  if (type === "create" && item) openDraftRoom(item.id);
  if (
    tab === 1 &&
    type === "room" &&
    survey.value &&
    !shown.value.some((a) => a.id === item.id)
  ) {
    term.value = "";
    notify(
      shown.value.length
        ? "已保存到草稿，当前筛选还剩 " + shown.value.length + " 间"
        : "已保存到草稿，本层没有其他符合筛选的房间",
    );
  }
  if (type === "model" && at(item.floor)) {
    changeFloor(item.floor);
    drawRoom();
  }
}
const assistantOpen = ref(false),
  assistantTrigger = ref(null),
  committing = ref(false);
const narrow = window.matchMedia("(max-width: 1240px)");
const overlay = ref(narrow.matches);
const resizeAssistant = () => {
  overlay.value = narrow.matches;
};
narrow.addEventListener("change", resizeAssistant);
onBeforeUnmount(() => narrow.removeEventListener("change", resizeAssistant));
const assistantBlocked = computed(
  () => committing.value || (assistantOpen.value && overlay.value),
);
const assistantContext = computed(() => ({
  tab: tabs[section.value][0],
  page: tabs[section.value][1],
  tabs: tabs.filter((_, i) => visibleTab(i)),
  role: user.value?.role,
  building: building.value,
  name: version.value?.name || buildingInfo.value?.name,
  floor:
    section.value === 9
      ? roamManager.value?.previewFloor || panel.value.floor || 1
      : floor.value,
  activeStair: section.value === 9 ? roamManager.value?.activeStair : undefined,
  stairReferences: section.value === 9 ? roamManager.value?.stairReferences : undefined,
  selected:
    section.value === 9
      ? panel.value.selected
      : section.value === 0
        ? (panel.value.selected ?? selected.value)
        : "",
  live: live.value,
  draft: draft.value,
  current: section.value === 9 ? live.value : current.value,
  view: section.value === 9 ? "live" : view.value,
  status:
    section.value === 9
      ? roamManager.value?.settingsVersion || "漫游管理"
      : status.value + " · 第 " + version.value?.revision + " 版",
  online: online.value,
  restrictions: restrictions.value,
  blocked:
    busy.value ||
    !!modal.value ||
    studio.value?.dirty ||
    roamManager.value?.dirty ||
    roamManager.value?.busy,
}));
function closeAssistant() {
  assistantOpen.value = false;
  nextTick(() => assistantTrigger.value?.focus({ preventScroll: true }));
}
const toolVisit = ref(0);
async function visit(target, previous) {
  if (assistantContext.value.blocked || committing.value)
    throw Error("请先保存当前编辑，等页面加载完成后再操作。");
  const i = tabs.findIndex(([id]) => id === target.tab);
  if (i < 0 || !visibleTab(i) || (!map.value && ![5, 7, 8].includes(i)))
    throw Error("当前账号无法打开此页面。");
  if (
    !hrOnly.value &&
    target.floor &&
    !levels.value.some((l) => l.floor === target.floor)
  )
    throw Error("当前地图没有这一层。");
  if (
    previous &&
    (target.building !== building.value ||
      (target.view !== view.value &&
        !(target.view === "draft"
          ? draft.value
          : target.view === "past"
            ? historic.value
            : live.value)))
  )
    throw Error("原来的地图已不可用。");
  const before = JSON.parse(JSON.stringify(currentPosition()));
  navigate(i);
  if (target.view && target.view !== view.value) changeView(target.view);
  if (previous) {
    if (!hrOnly.value) changeFloor(target.floor);
    labels.value = target.labels;
    term.value = target.term;
    survey.value = target.survey;
    panel.value = target.panel;
    if (map.value) restoreMapPosition(target);
  } else if (i === 9) {
    panel.value = { floor: target.floor || 1, selected: target.selected || "" };
  } else {
    if (target.floor) changeFloor(target.floor);
    if (target.selected && rooms.value.some((r) => r.id === target.selected))
      choose(target.selected);
    survey.value = target.survey || "";
  }
  toolVisit.value++;
  if (i === 0) mapLoad.value++;
  if (i === 4 && previous && target.page !== page.value) await versions(target.page);
  await nextTick();
  const button = document.querySelector("nav .on");
  if (
    target.highlight &&
    button &&
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches
  )
    button.animate(
      [
        { boxShadow: "inset 0 0 0 2px #b54829" },
        { boxShadow: "inset 0 0 0 2px transparent" },
      ],
      { duration: 1050, iterations: 2 },
    );
  return before;
}
async function afterAssistantChange(kind, landing) {
  if (!kind) await roamManager.value?.load();
  if (kind?.startsWith("ROAM")) {
    await roamManager.value?.load();
    if (landing) roamManager.value?.showLanding(landing);
    return;
  }
  const position = currentPosition();
  if (kind === "DRAFT") position.view = view.value === "draft" ? "live" : "draft";
  await load(position.view, position);
}
watch(
  user,
  (u, _, cleanup) => {
    if (u) {
      watchSession(u, cleanup, auth);
      if (!user.value) return;
      resume(u);
      return;
    }
    epoch++;
    assistantOpen.value = committing.value = false;
    working.value = false;
    modal.value = null;
    clearMap();
    loadingMembers.value = false;
    accountWarning.value = directoryWarning.value = "";
    members.value = [];
    list.value = [];
    building.value = "";
    filters.value = emptyFilters();
    labels.value = false;
    notice.value = "";
    warning.value = "";
    changeFloor(1);
    navigate(0);
  },
  { immediate: true },
);
</script>
<template>
  <Login v-if="!user" />
  <div v-else class="workspace" :class="{ 'xz-open': assistantOpen }">
    <aside :inert="assistantBlocked || undefined">
      <div class="wordmark"><img :src="mark" alt="" />知楼</div>
      <label v-if="!hrOnly" class="building"
        ><Icon name="report" /><select
          aria-label="选择楼宇"
          :title="list.find((b) => b.id === building)?.name"
          :value="buildingInfo?.id || ''"
          @change="chooseBuilding"
          :disabled="working || !list.length"
        >
          <option v-if="!buildingInfo" value="" disabled>
            {{
              working
                ? "加载中…"
                : list.length
                  ? "请选择楼栋"
                  : directoryWarning
                    ? "楼栋不可用"
                    : "暂无楼栋"
            }}
          </option>
          <option v-for="b in list" :key="b.id" :value="b.id">
            {{
              (b.snapshotId ? b.name : b.draftName || b.name) +
              (!b.snapshotId ? "（未发布）" : !b.listed ? "（已停用）" : "")
            }}
          </option>
        </select></label
      >
      <nav :class="{ personnelOnly: hrOnly, allTabs: isAdmin }">
        <template v-for="([icon, name], i) in tabs" :key="name">
          <button
            v-if="visibleTab(i)"
            :disabled="!map && ![5, 7, 8].includes(i)"
            :aria-current="section === i ? 'page' : undefined"
            :class="{ on: section === i }"
            @click="i !== section && leaveDrawing(() => navigate(i))"
          >
            <Icon :name="icon" />{{ name }}
          </button></template
        >
      </nav>
      <div class="account">
        <button
          @click="leaveDrawing(() => open('profile'))"
          title="我的账号"
          aria-label="我的账号"
        >
          <span class="avatar">{{ user.username.slice(0, 1).toUpperCase() }}</span
          ><span :title="user.username"
            >{{ user.username }}<small>{{ roles[user.role] }}</small></span
          ><Icon name="settings" /></button
        ><button @click="leaveDrawing(() => open('logout'))">
          <Icon name="logout" />退出登录
        </button>
      </div>
    </aside>
    <main class="work" :inert="assistantBlocked || undefined">
      <SessionWarning />
      <header>
        <h1>{{ tabs[section][1] }}</h1>
        <template v-if="personnelPage">
          <span class="grow"></span>
          <button class="primary" @click="personnel?.openImport()">
            <Icon name="plus" />批量导入
          </button>
        </template>
        <template v-if="map && section < 5">
          <span class="status" :class="view"
            >{{ status }} · 第 {{ version.revision }} 版</span
          >
          <span class="blocked" v-if="live && !online">已停用</span>
          <span class="grow"></span>
          <button
            title="刷新数据"
            aria-label="刷新数据"
            @click="leaveDrawing(refresh)"
            :disabled="working"
          >
            <Icon name="reset" />
          </button>
          <div
            class="header-actions"
            v-if="
              (live && view !== 'live') ||
              (view !== 'draft' && (draft || canEdit)) ||
              (view === 'draft' && isAdmin)
            "
          >
            <button
              v-if="live && view !== 'live'"
              @click="leaveDrawing(() => changeView('live'))"
            >
              查看发布版
            </button>
            <button
              v-if="view === 'draft' && isAdmin"
              @click="leaveDrawing(() => open('discard'))"
              :disabled="working"
            >
              {{ live ? "放弃草稿" : "重置草稿" }}
            </button>
            <button
              v-if="view !== 'draft' && draft"
              class="primary"
              @click="changeView('draft')"
            >
              <Icon name="edit" />{{ canEdit ? "编辑草稿" : "查看草稿" }}
            </button>
            <button
              v-else-if="view === 'live' && !draft && canEdit"
              class="primary"
              @click="open('create')"
              :disabled="working"
            >
              <Icon name="plus" />新建草稿
            </button>
            <button
              v-else-if="view === 'draft' && isAdmin"
              class="primary"
              @click="leaveDrawing(() => open('publish'))"
              :disabled="working"
            >
              <Icon name="go" />发布地图
            </button>
          </div>
        </template>
        <template v-if="accountsPage"
          ><span class="grow"></span>
          <div v-if="!accountWarning && !loadingMembers" class="header-actions">
            <button @click="open('newAdmin')"><Icon name="shield" />添加管理员</button>
            <button class="primary" @click="open('newAccount')">
              <Icon name="plus" />添加账号
            </button>
          </div></template
        >
        <button
          ref="assistantTrigger"
          class="xz-launch"
          aria-label="问问小筑"
          :aria-expanded="assistantOpen"
          @click="assistantOpen = !assistantOpen"
        >
          <ZhuMark :size="23" /><span>问问小筑</span>
        </button>
      </header>
      <div v-if="banner && !personnelPage" role="alert" class="banner">
        <span>{{ banner }}</span
        ><button
          :disabled="busy"
          @click="leaveDrawing(() => (accountsPage ? loadMembers() : refresh()))"
        >
          重新加载
        </button>
      </div>
      <div v-if="busy && !personnelPage" class="progress"></div>
      <Personnel
        v-if="personnelPage"
        :key="toolVisit"
        ref="personnel"
        v-model:position="panel"
        @notice="notify"
      />
      <RoamManager
        v-else-if="section === 9 && map"
        :key="toolVisit"
        ref="roamManager"
        v-model:position="panel"
        :catalog="live?.map"
        :restrictions="restrictions"
        :online="online"
        :building="building"
        :write="canMaintain"
        @notice="notify"
      />
      <BuildingList
        v-else-if="section === 7"
        v-model:term="term"
        :list="list"
        :current="building"
        :write="isAdmin && !directoryWarning"
        :working="working"
        @notice="notify"
        @refresh="refresh"
        @select="switchBuilding"
      />
      <template v-else-if="map || accountsPage">
        <RoomStudio
          v-if="section === 0 && editable && model && !focus"
          ref="studio"
          v-model:position="panel"
          :key="mapLoad + ':' + draft.draft.snapshotId + ':' + floor"
          :floor="model"
          :closed-lifts="closedLifts"
          :draft="draft.draft"
          :api="api"
          :levels="levels"
          :closures="passageRows.filter((p) => p.reason)"
          :connections="map.connections"
          :zones="current.zones.filter((z) => z.floor === floor)"
          :initial="selected"
          :start-drawing="startDrawing"
          @started="startDrawing = false"
          @floor="(n) => leaveDrawing(() => changeFloor(n))"
          @saved="floorSaved"
          @notice="notify"
        />
        <div v-else-if="section === 0" class="atlas">
          <section
            class="board dots"
            :class="{ hasRoom: active, numbered: labels && model }"
          >
            <div class="board-heading">
              <strong>{{ version.name }} · {{ level.label }}</strong
              ><span
                >{{ model ? rooms.length + " 个地点" : "未导入地图"
                }}{{ model && !level.navigable ? " · 暂停导航" : "" }}</span
              >
              <button
                v-if="model"
                class="number-toggle"
                :aria-pressed="labels"
                @click="labels = !labels"
              >
                <Icon :name="labels ? 'check' : 'grid'" :size="16" />全部房间号
              </button>
            </div>
            <div class="floorbar">
              <button
                v-for="l in levels"
                :key="l.floor"
                :class="{ on: l.floor === floor, dim: !l.navigable }"
                @click="changeFloor(l.floor)"
              >
                {{ l.floor }}F
              </button>
            </div>
            <Plan
              v-if="model"
              :floor="model"
              :closed-lifts="closedLifts"
              :selected="selected"
              :closures="passageRows.filter((p) => p.reason || p.emergency)"
              :show-codes="labels"
              :highlighted="highlighted"
              :highlight-floor="!!focus && !focus.nodes.length"
              @select="choose"
            />
            <div v-else class="empty">
              <Icon name="layers" :size="36" /><strong>本层暂无地图</strong
              ><button v-if="editable" @click="open('model', level)">导入楼层地图</button
              ><span v-else>{{
                canEdit
                  ? "请打开地图草稿，导入本层地图"
                  : "请联系地图维护人员添加本层地图"
              }}</span>
            </div>
            <div v-if="model" class="legend">
              <span v-for="z in model.building.zones" :key="z.id"
                ><i :class="z.id" />{{ z.name }}</span
              ><span><i class="wc" />卫生间</span>
            </div>
          </section>
          <section class="directory">
            <div v-if="focus" class="passage-focus">
              <button class="link" @click="returnToPassages">
                <Icon name="back" :size="15" />返回通道管理
              </button>
              <strong>{{ focus.name }}</strong>
              <p v-if="focus.reason">封闭原因 · {{ focus.reason }}</p>
              <div v-if="focus.floors.length > 1" class="stops">
                <button
                  v-for="n in focus.floors"
                  :key="n"
                  :aria-pressed="floor === n"
                  :aria-label="'定位到' + n + '楼'"
                  @click="changeFloor(n)"
                >
                  {{ n }}F
                </button>
              </div>
            </div>
            <p v-if="emergency['floor:' + floor]" class="error">
              本层紧急封闭 · {{ emergency["floor:" + floor] }}
            </p>
            <div class="section-title">
              <h2>本层房间</h2>
              <span class="count">{{ shown.length }}</span
              ><span class="grow"></span
              ><button v-if="editable && model" class="link" @click="drawRoom()">
                <Icon name="plus" />画房间
              </button>
            </div>
            <label class="search"
              ><Icon name="search" /><input
                type="search"
                aria-label="搜索本层房间"
                v-model="term"
                placeholder="搜索房间号、名称或用途"
            /></label>
            <div v-if="active" class="picked">
              <div>
                <b>{{ active.code }}</b
                ><button aria-label="取消选择" @click="selected = ''">
                  <Icon name="close" :size="15" />
                </button>
              </div>
              <strong>{{ active.name }}</strong>
              <p v-if="active.purpose && active.purpose !== active.name">
                用途 · {{ active.purpose }}
              </p>
              <p>
                {{ active.zoneName }} · {{ active.area ? active.area + " m² · " : ""
                }}{{ surveyStatus(active) }}
              </p>
              <button v-if="view === 'live' && canEdit" @click="editInDraft(active)">
                在草稿中编辑
              </button>
              <button @click="editable ? drawRoom(active.id) : open('room', active)">
                {{ editable ? "在地图编辑" : "查看详情" }}
              </button>
            </div>
            <div ref="rail" class="roomlist">
              <button
                v-for="r in shown"
                :key="r.id"
                :class="{ current: selected === r.id }"
                @click="choose(r.id)"
              >
                <span class="room-code" :class="r.code.includes('厕') ? 'wc' : r.zone">{{
                  r.code
                }}</span
                ><span>{{ r.name }}</span
                ><Icon name="forward" :size="15" />
              </button>
              <div v-if="!shown.length" class="empty">
                {{ term ? "没有匹配的房间" : "本层暂无房间" }}
              </div>
            </div>
          </section>
        </div>
        <section class="body" :class="{ 'passage-body': section === 3 }" v-else>
          <div class="empty" v-if="accountsPage && loadingMembers">正在加载账号…</div>
          <div class="empty" v-else-if="accountsPage && accountWarning">
            账号列表暂不可用
          </div>
          <div class="empty" v-else-if="section === 6 && !online">
            {{ live ? "启用楼栋后可管理地点资料" : "发布地图后可管理地点资料" }}
          </div>
          <div class="empty" v-else-if="section === 4 && !live">暂无发布记录</div>
          <div class="empty" v-else-if="section === 4 && !history">版本记录暂不可用</div>
          <Operations
            @notice="notify"
            v-else-if="section === 6"
            v-model:term="term"
            :key="building"
            :building="building"
            :write="canMaintain"
          />
          <PassageList
            v-else-if="section === 3"
            :key="building + ':' + view"
            :building="building"
            :preview="current"
            :targets="targets"
            :live="online && view === 'live'"
            :maintain="canMaintain"
            :editable="editable"
            :working="working"
            v-model:filters="filters"
            @notice="notify"
            @refresh="refresh"
            @locate="locate"
            @edit="open"
            @status="restrictions = $event"
          />
          <template v-else>
            <div class="tools" v-if="section === 1 || (section === 2 && editable)">
              <select
                v-if="section === 1"
                aria-label="楼层"
                :value="floor"
                @change="changeFloor(Number($event.target.value))"
              >
                <option v-for="l in levels" :key="l.floor" :value="l.floor">
                  {{ l.label }}
                </option>
              </select>
              <select v-if="section === 1" v-model="survey" aria-label="现场核对情况">
                <option value="">全部房间</option>
                <option value="visit">待现场核对</option>
                <option value="purpose">用途待确认</option>
              </select>
              <label v-if="section !== 2" class="search"
                ><Icon name="search" /><input
                  v-model="term"
                  type="search"
                  aria-label="搜索房间"
                  placeholder="搜索房间号、名称或用途"
              /></label>
              <span class="grow"></span>
              <template v-if="editable">
                <button v-if="section === 1 && model" @click="drawRoom()">
                  <Icon name="plus" />新增房间
                </button>
                <button v-if="section === 2" @click="open('newFloor')">
                  <Icon name="plus" />新增楼层
                </button>
              </template>
            </div>
            <div class="tools" v-if="section === 5">
              <label class="search"
                ><Icon name="search" /><input
                  v-model="term"
                  type="search"
                  aria-label="按账号或角色搜索"
                  placeholder="搜索账号或角色"
              /></label>
              <p class="account-count">
                {{ members.length }} 个账号 ·
                {{ members.filter((u) => u.enabled && u.role === "ADMIN").length }}
                名在用管理员
              </p>
              <span class="grow"></span
              ><button
                class="icon-button"
                aria-label="刷新账号"
                title="刷新账号"
                :disabled="loadingMembers"
                @click="loadMembers()"
              >
                <Icon name="reset" />
              </button>
            </div>
            <BatchBar
              v-if="accountsPage && members.length > 1"
              v-model="accountSelection"
              :keys="otherMembers.map((u) => u.username)"
              :disabled="loadingMembers"
              v-slot="{ disabled }"
            >
              <button
                :disabled="disabled || !selectedAccounts.some((u) => !u.enabled)"
                @click="reviewAccounts(true)"
              >
                批量启用
              </button>
              <button
                class="danger"
                :disabled="disabled || !selectedAccounts.some((u) => u.enabled)"
                @click="reviewAccounts(false)"
              >
                批量停用
              </button>
            </BatchBar>
            <BatchDialog
              v-if="accountsPage && accountBatch"
              :title="
                '批量' +
                accountBatch.label +
                ' · ' +
                accountBatch.items.length +
                ' 个账号'
              "
              :items="accountBatch.items.map((u) => u.username + ' · ' + roles[u.role])"
              :danger="!accountBatch.enabled"
              :confirm="'确认' + accountBatch.label"
              :submit="changeAccounts"
              @close="accountBatch = null"
              @saved="finishAccounts"
              @refresh="finishAccounts()"
            >
              <p>
                {{
                  accountBatch.enabled
                    ? "这些账号将按原有角色恢复登录。"
                    : "这些账号将立即退出管理端，停用期间无法登录。"
                }}
              </p>
              <p v-if="accountSelection.size > accountBatch.items.length">
                另外
                {{ accountSelection.size - accountBatch.items.length }}
                个账号已处于目标状态，本次跳过。
              </p>
            </BatchDialog>
            <div class="table-wrap">
              <table v-if="section === 1">
                <thead>
                  <tr>
                    <th>房间号</th>
                    <th>名称</th>
                    <th>分区</th>
                    <th>面积（m²）</th>
                    <th>现场核对</th>
                    <th class="actions">操作</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="r in shown" :key="r.id">
                    <td data-label="房间号">
                      <b>{{ r.code }}</b>
                    </td>
                    <td data-label="名称">
                      <div>
                        {{ r.name }}
                        <p v-if="r.purpose && r.purpose !== r.name" class="purpose-note">
                          用途 · {{ r.purpose }}
                        </p>
                      </div>
                    </td>
                    <td data-label="分区">{{ r.zoneName }}</td>
                    <td data-label="面积（m²）">{{ r.area ?? "—" }}</td>
                    <td data-label="现场核对">
                      {{ surveyStatus(r) }}
                    </td>
                    <td data-label="操作">
                      <button v-if="view === 'live' && canEdit" @click="editInDraft(r)">
                        在草稿中编辑
                      </button>
                      <button v-if="editable" @click="drawRoom(r.id)">在地图编辑</button>
                      <button @click="open('room', r)">
                        {{ editable ? "编辑" : "详情" }}</button
                      ><button
                        v-if="editable"
                        class="danger"
                        @click="open('deleteRoom', r)"
                      >
                        删除
                      </button>
                    </td>
                  </tr>
                </tbody>
              </table>
              <table v-else-if="section === 2">
                <thead>
                  <tr>
                    <th>楼层</th>
                    <th>显示名称</th>
                    <th>地点数</th>
                    <th>导航状态</th>
                    <th class="actions">操作</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="l in levels" :key="l.floor">
                    <td data-label="楼层">
                      <b>{{ l.floor }}F</b>
                    </td>
                    <td data-label="显示名称">{{ l.label }}</td>
                    <td data-label="地点数">{{ at(l.floor)?.rooms.length ?? "—" }}</td>
                    <td data-label="导航状态">
                      <span :class="{ status: l.navigable }">{{
                        l.navigable ? "已开放" : at(l.floor) ? "暂停导航" : "未导入地图"
                      }}</span>
                    </td>
                    <td data-label="操作">
                      <button
                        v-if="at(l.floor)"
                        @click="
                          changeFloor(l.floor);
                          navigate(0);
                        "
                      >
                        查看地图
                      </button>
                      <template v-if="editable"
                        ><button @click="open('floor', l)">编辑</button>
                        <button
                          v-if="at(l.floor) && !at(l.floor).rooms.length"
                          @click="
                            changeFloor(l.floor);
                            drawRoom();
                          "
                        >
                          添加房间
                        </button>
                        <button v-if="!at(l.floor)" @click="open('model', l)">
                          导入地图
                        </button>
                        <button
                          v-if="l.floor > 1 && !at(l.floor) && l.floor === levels.length"
                          class="danger"
                          @click="open('deleteFloor', l)"
                        >
                          删除
                        </button></template
                      ><span v-if="!editable && !at(l.floor)">—</span>
                    </td>
                  </tr>
                </tbody>
              </table>
              <table v-else-if="section === 4">
                <thead>
                  <tr>
                    <th>版本</th>
                    <th>发布时间</th>
                    <th>操作人</th>
                    <th>修改说明</th>
                    <th class="actions">操作</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="r in history.items" :key="r.snapshotId">
                    <td data-label="版本">
                      <div class="revision">
                        <b>第 {{ r.revision }} 版</b>
                        <span v-if="r.active" class="status">正在使用</span
                        ><small v-if="r.restoredFrom">从旧版恢复</small>
                      </div>
                    </td>
                    <td data-label="发布时间">
                      {{ localTime(r.releasedAt) }}
                    </td>
                    <td data-label="操作人">{{ operatorName(r.actor) }}</td>
                    <td data-label="修改说明">{{ releaseNote(r) }}</td>
                    <td data-label="操作">
                      <button @click="inspect(r)">查看地图</button
                      ><button
                        v-if="isAdmin && !r.active"
                        @click="open('rollback', r)"
                        :disabled="!!draft"
                      >
                        恢复此版
                      </button>
                    </td>
                  </tr>
                </tbody>
              </table>
              <table v-else>
                <thead>
                  <tr>
                    <th>账号</th>
                    <th>角色</th>
                    <th>状态</th>
                    <th class="actions">操作</th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="u in shownMembers"
                    :key="u.username"
                    :class="{ 'batch-checked': accountSelection.has(u.username) }"
                  >
                    <td data-label="账号">
                      <label v-if="u.username !== user.username" class="batch-item">
                        <input
                          type="checkbox"
                          v-model="accountSelection"
                          :value="u.username"
                          :aria-label="'选择 ' + u.username"
                        />
                        <b>{{ u.username }}</b>
                      </label>
                      <b v-else>{{ u.username }}</b>
                    </td>
                    <td data-label="角色">{{ roles[u.role] }}</td>
                    <td data-label="状态">
                      <span :class="u.enabled ? 'status' : 'blocked'">{{
                        u.enabled ? "正常" : "已停用"
                      }}</span>
                    </td>
                    <td data-label="操作">
                      <button
                        v-if="u.username !== user.username"
                        @click="open('account', u)"
                      >
                        修改权限</button
                      ><button v-else @click="open('profile')">我的账号</button>
                    </td>
                  </tr>
                </tbody>
              </table>
              <div
                v-if="
                  (section === 5 && !shownMembers.length) ||
                  (section === 1 && !shown.length)
                "
                class="empty"
              >
                <template v-if="section === 1 && !model"
                  >本层还没有地图。
                  <button v-if="editable && level" @click="open('model', level)">
                    导入地图
                  </button>
                </template>
                <template v-else-if="section === 1 && survey"
                  >没有符合条件的房间
                  <button
                    @click="
                      survey = '';
                      term = '';
                    "
                  >
                    查看全部房间
                  </button>
                </template>
                <template v-else>{{
                  term ? "没有匹配的结果" : section === 1 ? "本层还没有房间" : "暂无数据"
                }}</template>
              </div>
            </div>
            <footer v-if="section === 4">
              <span
                >{{ draft && isAdmin ? "恢复旧版前，请先发布或放弃草稿。" : "" }}共
                {{ history.total }} 个版本</span
              ><span class="grow"></span
              ><button :disabled="page <= 1" @click="versions(page - 1)">上一页</button
              >{{ page
              }}<button
                :disabled="page * history.size >= history.total"
                @click="versions(page + 1)"
              >
                下一页
              </button>
            </footer>
          </template>
        </section>
      </template>
      <div class="empty" v-else-if="working">正在加载楼宇数据…</div>
    </main>
    <div
      v-if="notice"
      class="toast"
      :class="{ caution: noticeWarning }"
      :role="noticeWarning ? 'alert' : 'status'"
    >
      <Icon :name="noticeWarning ? 'info' : 'check'" />{{ notice }}
    </div>
    <Transition name="xz-slide">
      <Xiaozhu
        v-if="assistantOpen"
        :context="assistantContext"
        :overlay="overlay"
        :visit="visit"
        :refresh="afterAssistantChange"
        @close="closeAssistant"
        @lock="committing = $event"
      />
    </Transition>
    <Editor
      v-if="modal"
      :key="modal.type"
      @password="open('password')"
      :action="modal"
      :api="api"
      :current="current"
      :live="live"
      :floor="floor"
      :editable="editable"
      @close="modal = null"
      @saved="saved"
      @refresh="
        modal = null;
        refresh();
      "
    />
  </div>
</template>
