import { serviceUrl } from "./indoorApi.js";
import { computed, shallowRef, ref } from "vue";
import {
  buildingId,
  cacheKey,
  currentSnapshotId,
  supersededSurvey,
  decodeSnapshot,
  activeCatalog,
  activateCatalog,
  readSnapshot,
} from "../data/catalogSnapshot.js";

const root = "/api/indoorpath/v1/public/buildings/" + encodeURIComponent(buildingId);
export const liveCatalog = shallowRef(activeCatalog);
export const nextCatalogReady = ref(false);
export const catalogNotice = ref("");
let refreshId = 0;
let staged;
const assets = shallowRef(activeCatalog?.manifest.assets || []);

export function apiRoot() {
  return serviceUrl(root);
}

export function get(url) {
  return new Promise((resolve, reject) =>
    uni.request({
      url,
      method: "GET",
      timeout: 5000,
      success: ({ statusCode, data }) =>
        statusCode === 200 && data?.data
          ? resolve(data.data)
          : reject(new Error("楼层资料暂时不可用")),
      fail: reject,
    }),
  );
}

// No visitor input, search terms or trip details are sent to the catalog service.
export async function refreshCatalog(base = apiRoot(), request = get, storage) {
  const id = ++refreshId;
  const updated = base && (await loadCatalog(base, request, storage));
  if (id === refreshId)
    catalogNotice.value = updated
      ? ""
      : base
        ? "地图暂时无法更新，当前显示本机地图。"
        : "当前使用本机地图，请以现场标识为准。";
  return !!updated;
}

async function loadCatalog(base, request, storage) {
  try {
    const info = await request(base + "/manifest");
    const id = info.building.snapshotId;
    if (info.building.id !== buildingId || !id) return false;
    if (supersededSurvey(id)) return false;
    if (info.building.revision < (activeCatalog?.manifest.building.revision ?? 0))
      return false;
    if (
      (!activeCatalog || activeCatalog.legacyExit || id !== currentSnapshotId) &&
      id !== staged?.manifest.building.snapshotId
    ) {
      const raw = await request(base + "/snapshot?snapshotId=" + encodeURIComponent(id));
      const next = decodeSnapshot(raw);
      if (
        next.manifest.building.snapshotId !== id ||
        next.manifest.building.revision !== info.building.revision
      )
        return false;
      // A second request can finish while this one is in flight. Rollbacks also
      // create a new publication revision, so an older reply can never win.
      const cached = readSnapshot(storage);
      const latest = Math.max(
        ...[activeCatalog, staged, cached].map((c) => c?.manifest.building.revision ?? 0),
      );
      if (info.building.revision < latest) return false;
      // The H5 compiler binds uni APIs by direct member access.
      if (storage) storage.setStorageSync(cacheKey, raw);
      else uni.setStorageSync(cacheKey, raw);
      if (id === currentSnapshotId && !repairsExit(next)) liveCatalog.value = next;
      else staged = next;
      nextCatalogReady.value = !!staged;
    }
    if (Array.isArray(info.assets)) assets.value = info.assets;
    return true;
  } catch {
    return false;
  }
}

function repairsExit(next) {
  return (
    activeCatalog?.legacyExit &&
    !next.legacyExit &&
    next.manifest.building.snapshotId === currentSnapshotId &&
    next.manifest.building.revision === activeCatalog.manifest.building.revision
  );
}

// Retained WeChat processes do not re-evaluate module initializers on show.
// A refresh during ordinary browsing only stages the map for the next entry.
let entry = 0;
export function leaveCatalog() {
  entry++;
}

function reopenPath(pages) {
  if (!pages.length) return "";
  if (pages.some((p) => p.route === "pages/navigation/navigation")) return null;
  const page = pages.at(-1);
  // No map is mounted on the sign-in page. Switch the indexes in place without
  // restarting the form, so a first-time guest sees the newly published floors.
  if (page.route === "pages/login/login") return "";
  if (
    ![
      "pages/index/index",
      "pages/search/search",
      "pages/profile/profile",
      "pages/building/building",
    ].includes(page.route)
  )
    return null;
  const query = Object.entries(page.options || page.$page?.options || {})
    .map(([k, v]) => encodeURIComponent(k) + "=" + encodeURIComponent(v))
    .join("&");
  return "/" + page.route + (query ? "?" + query : "");
}

// Keep platform globals in function bodies so the H5 compiler imports the adapters.
function currentPages() {
  return getCurrentPages();
}
function reopenPage(url) {
  uni.reLaunch({ url });
}

export async function resumeCatalog({
  base = apiRoot(),
  request = get,
  storage,
  pages = currentPages,
  reopen = reopenPage,
} = {}) {
  const ticket = ++entry;
  const apply = () => {
    if (ticket !== entry) return false;
    const url = reopenPath(pages());
    if (url === null) return false;
    const saved = readSnapshot(storage);
    const next =
      staged &&
      (!saved || staged.manifest.building.revision > saved.manifest.building.revision)
        ? staged
        : saved;
    if (!next) return false;
    const { snapshotId, revision } = next.manifest.building;
    const newer =
      snapshotId !== currentSnapshotId &&
      revision > (activeCatalog?.manifest.building.revision ?? 0);
    if (!newer && !repairsExit(next)) return false;
    activateCatalog(next);
    staged = undefined;
    assets.value = next.manifest.assets || [];
    nextCatalogReady.value = false;
    liveCatalog.value = next;
    if (url) reopen(url);
    return true;
  };
  // Take a finished download even offline. If the app closed before the write,
  // finish the launch sync and activate without requiring one more restart.
  const applied = apply();
  await refreshCatalog(base, request, storage);
  return apply() || applied;
}

export function useGuideImage(file) {
  const path = "/static/guide/" + file;
  const failed = ref(false);
  const guideSrc = computed(() => {
    const item = assets.value.find((a) => a?.path === path);
    if (
      !failed.value &&
      item &&
      /^[a-f0-9]{64}$/.test(item.sha256) &&
      item.url ===
        "https://studio-1.oss-cn-guangzhou.aliyuncs.com/indoorpath/guide/" +
          item.sha256 +
          "/" +
          file
    )
      return item.url;
    return path;
  });
  return {
    guideSrc,
    fallbackGuide: () => {
      failed.value = true;
    },
  };
}
