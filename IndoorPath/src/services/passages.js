import { edgeKey } from "./passageKey.js";
export { edgeKey };
import { computed, shallowRef, ref } from "vue";
import {
  buildingId,
  currentSnapshotId,
  scopedKey,
  supersededSurvey,
} from "../data/catalogSnapshot.js";
import { apiRoot, get, nextCatalogReady, refreshCatalog } from "./catalogSync.js";

const key = scopedKey("indoorpath-passages-v1");
function valid(s) {
  return (
    s?.buildingId === buildingId &&
    typeof s.snapshotId === "string" &&
    !supersededSurvey(s.snapshotId) &&
    Number.isSafeInteger(s.passageRevision) &&
    s.passageRevision >= 0 &&
    (!s.aliases ||
      Object.values(s.aliases).every(
        (values) => Array.isArray(values) && values.every((v) => typeof v === "string"),
      )) &&
    [s.closed, s.targets].every(
      (o) =>
        o &&
        typeof o === "object" &&
        !Array.isArray(o) &&
        Object.values(o).every((v) => typeof v === "string"),
    )
  );
}
function cached() {
  try {
    const s = uni.getStorageSync(key);
    if (valid(s)) return s;
  } catch {}
  return null;
}
export const status = shallowRef(cached());
export function mapOutdated() {
  return (
    nextCatalogReady.value ||
    (!!status.value && status.value.snapshotId !== currentSnapshotId)
  );
}
export function canStartNavigation() {
  if (!mapOutdated()) return true;
  uni.showToast({ title: "地图已更新，请重新打开后再导航", icon: "none" });
  return false;
}
const online = ref(false);
const cacheFailed = ref(false);
let active,
  syncId = 0;
export const passagesVerified = computed(
  () => online.value && !!status.value && !mapOutdated(),
);
export function markPassagesOffline() {
  syncId++;
  active = null;
  online.value = false;
}
export const statusHint = computed(() => passageHint());
export function passageHint(route) {
  const s = status.value;
  if (mapOutdated()) return "地图已更新，请重新打开后再导航。";
  if (!s) return "通行情况待确认，请留意现场提示。";
  if (!online.value)
    return Number.isFinite(s.checkedAt)
      ? "通行情况上次核对于 " + new Date(s.checkedAt).toLocaleString()
      : "通行情况待确认，请留意现场提示。";
  const closed = Object.keys(s.closed);
  const cacheHint = cacheFailed.value ? "通行情况未能保存，离线时请留意现场提示。" : "";
  if (!closed.length) return cacheHint;
  const name = closed.length === 1 && s.targets[closed[0]];
  const notice = (name || closed.length + " 处") + "临时封闭";
  const currentRoute =
    route?.snapshotId === s.snapshotId && route.passageRevision === s.passageRevision;
  return notice + (currentRoute ? "，路线已避开。" : "。") + cacheHint;
}
export function versionInfo() {
  return {
    buildingId,
    snapshotId: currentSnapshotId,
    passageRevision: status.value?.passageRevision ?? 0,
  };
}
export function syncPassages(root = apiRoot(), request = get) {
  if (active) return active;
  if (!root) {
    markPassagesOffline();
    return Promise.resolve(false);
  }
  const id = ++syncId;
  active = (async () => {
    try {
      const s = await request(root + "/passages");
      if (id !== syncId) return false;
      if (!valid(s) || s.passageRevision < (status.value?.passageRevision || 0))
        throw Error();
      const next = { ...s, checkedAt: Date.now() };
      status.value = next;
      online.value = true;
      try {
        uni.setStorageSync(key, next);
        cacheFailed.value = false;
      } catch {
        cacheFailed.value = true;
      }
      if (s.snapshotId !== currentSnapshotId) void refreshCatalog();
      return true;
    } catch {
      if (id === syncId) online.value = false;
      return false;
    }
  })().finally(() => {
    if (id === syncId) active = null;
  });
  return active;
}
export function canUse(k, s) {
  if (
    s &&
    buildingId === "shuangli" &&
    /^connector:central-lift-[ab]$/.test(k) &&
    Object.prototype.hasOwnProperty.call(s.closed, "connector:central-lifts")
  )
    return false;
  return (
    !s ||
    (!Object.prototype.hasOwnProperty.call(s.closed, k) &&
      (s.snapshotId === currentSnapshotId ||
        Object.prototype.hasOwnProperty.call(s.targets, k)))
  );
}
// Synthetic room door segments have no independent on/off switch.
export function remainingBlocked(route, step, s) {
  if (!route || !step) return true;
  const first = step.segmentIndex;
  return route.segments.slice(first).some((seg, i) => {
    if (!canUse("floor:" + seg.floor, s)) return true;
    const link = route.transitions[first + i];
    if (link && !canUse("connector:" + link.id, s)) return true;
    const start = i ? 0 : step.kind === "transfer" ? seg.points.length : step.from;
    for (let j = start; j < seg.points.length - 1; j++) {
      const a = seg.points[j],
        b = seg.points[j + 1];
      if (a.roomId || (!link && j === seg.points.length - 2)) continue;
      if (!canUse(edgeKey(seg.floor, a.id, b.id), s)) return true;
    }
    return false;
  });
}
export function restrictGraph(floors, connections, s = status.value) {
  if (!s) return { floors, connections };
  const usable = (k) => canUse(k, s);
  return {
    floors: floors
      .filter((f) => usable("floor:" + f.building.floor))
      .map((f) => ({
        ...f,
        edges: f.edges.filter(([a, b]) => usable(edgeKey(f.building.floor, a, b))),
      })),
    connections: connections
      .filter((c) => !c.locked && usable("connector:" + c.id))
      .map((c) => ({
        ...c,
        stops: c.stops.filter((p) => usable("floor:" + p.floor)),
      }))
      .filter((c) => c.stops.length >= 2),
  };
}
