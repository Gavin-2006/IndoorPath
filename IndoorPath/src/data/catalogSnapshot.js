import { allowedStop, isNavigationDisabled } from "./navigationRestrictions.js";
import { separateLifts } from "./liftCars.js";
import { normalizeShuangliExit } from "./shuangliExit.js";

// The map, search indexes, saved places and route planner must all boot from one revision.
export const buildingId =
  import.meta.env?.VITE_INDOORPATH_BUILDING_ID?.trim() || "shuangli";
export const scopedKey = (key) =>
  buildingId === "shuangli" ? key : buildingId + ":" + key;
export const bundledSnapshotId = buildingId === "shuangli" ? "shuangli-8f-v7" : "";
export const cacheKey = "indoorpath-catalog-" + buildingId + "-v1";

export function supersededSurvey(id) {
  return (
    buildingId === "shuangli" &&
    [
      "shuangli-v1",
      "shuangli-8f-v2",
      "shuangli-8f-v3",
      "shuangli-8f-v4",
      "shuangli-8f-v5",
      // Before the first-floor lab signs and washroom entrances were reviewed.
      "shuangli-8f-v6",
      "3abb340d-3d51-4e14-afda-a0242e72d043",
      // Eight-floor survey before the signed rooms at the end of 8F were identified.
      "5b5d1f40-dc3a-4b3c-9324-ecbae754de4d",
      // Published before the two archive entrances were distinguished.
      "4d707328-b267-4389-9c0d-72b73248ec3c",
      // Earlier appliance footprint overlapped the door frame at 西6216.
      "8fb1a5e8-8057-4f8c-85fc-0be24bc6c903",
    ].includes(id)
  );
}

function check(ok) {
  if (!ok) throw new Error("楼层资料不完整");
}
function index(items) {
  check(Array.isArray(items));
  const result = new Map();
  for (const item of items) {
    check(typeof item.id === "string" && item.id && !result.has(item.id));
    result.set(item.id, item);
  }
  return result;
}

export function decodeSnapshot(raw) {
  const { manifest, floors, connections, changes } = raw;
  const { building, levels } = manifest;
  check(building.id === buildingId && typeof building.name === "string");
  check(
    Number.isSafeInteger(building.revision) &&
      building.revision > 0 &&
      typeof building.snapshotId === "string" &&
      building.snapshotId.length,
  );
  check(
    Array.isArray(levels) &&
      levels.length > 0 &&
      levels.length <= 200 &&
      levels.every((l, i) => l.floor === i + 1 && typeof l.navigable === "boolean"),
  );
  const active = levels.filter((l) => l.navigable);
  check(
    Array.isArray(floors) &&
      floors.length === active.length &&
      active.length >= 1 &&
      active[0].floor === 1,
  );
  const models = floors.map((f, i) => {
    const plan = f.building;
    check(
      plan.floor === active[i].floor &&
        plan.name === building.name &&
        plan.id &&
        !plan.isDemo,
    );
    check(
      plan.bounds &&
        Array.isArray(plan.zones) &&
        Array.isArray(plan.corridors) &&
        Array.isArray(plan.labels),
    );
    check(
      Array.isArray(f.facilities) && Array.isArray(f.edges) && Array.isArray(f.startIds),
    );
    const nodes = index(f.nodes),
      rooms = index(f.rooms);
    check(rooms.size === active[i].places && rooms.has(f.defaultRoomId));
    for (const n of nodes.values()) {
      check([n.x, n.z].every(Number.isFinite) && typeof n.name === "string");
    }
    for (const [a, b, w] of f.edges) {
      check(
        nodes.has(a) &&
          nodes.has(b) &&
          a !== b &&
          (w === undefined || (Number.isFinite(w) && w > 0)),
      );
    }
    for (const r of rooms.values()) {
      check(
        r.floor === plan.floor &&
          nodes.has(r.anchor) &&
          typeof r.code === "string" &&
          typeof r.name === "string" &&
          Array.isArray(r.tags),
      );
      check([r.x, r.z, r.width, r.depth, r.doorX, r.doorZ].every(Number.isFinite));
      if (r.otherDoors !== undefined) {
        for (const d of index(r.otherDoors).values())
          check(
            !rooms.has(d.id) &&
              nodes.has(d.anchor) &&
              [d.doorX, d.doorZ].every(Number.isFinite),
          );
      }
    }
    const startPoints = f.startIds.map((id) => nodes.get(id));
    check(
      f.startIds.includes(f.defaultStartId) &&
        startPoints.every((n) => n && !isNavigationDisabled(n)),
    );
    return {
      ...f,
      startPoints,
      numberedRooms: f.rooms.filter((r) => r.numbered),
      accessPoints: [],
    };
  });
  index(connections);
  for (const c of connections) {
    check(
      ["stairs", "lift"].includes(c.kind) &&
        Number.isFinite(c.weight) &&
        c.weight > 0 &&
        Array.isArray(c.stops) &&
        c.stops.length >= 2,
    );
    if (c.locked) continue;
    const served = new Set();
    for (const stop of c.stops) {
      check(
        !served.has(stop.floor) && (buildingId !== "shuangli" || allowedStop(c, stop)),
      );
      served.add(stop.floor);
      const f = models.find((f) => f.building.floor === stop.floor);
      check(
        f?.startPoints.some(
          (n) =>
            n.id === stop.nodeId &&
            n.kind === c.kind &&
            !(stop.floor === 1 && n.id === "central-stair-start"),
        ),
      );
    }
  }
  check(
    Array.isArray(changes) &&
      changes.every(
        (c) =>
          ["updated", "moved", "deleted"].includes(c.kind) &&
          typeof c.from === "string" &&
          c.revision <= building.revision,
      ),
  );
  const closedPassages = raw.closedPassages ?? [];
  check(
    Array.isArray(closedPassages) &&
      closedPassages.every(
        (c) =>
          active.some((l) => l.floor === c.floor) &&
          Number.isInteger(c.edge) &&
          [c.from, c.to, c.reason].every((v) => typeof v === "string"),
      ),
  );
  const model = {
    manifest,
    floors: models,
    connections: building.id === "shuangli" ? separateLifts(connections) : connections,
    changes,
    closedPassages,
  };
  // The original and corrected survey share a publication ID. Keep the
  // offline correction, but let the next online sync replace the old data.
  const normalized = normalizeShuangliExit(model);
  if (normalized !== model) normalized.legacyExit = true;
  return normalized;
}

export function readSnapshot(storage) {
  try {
    const saved = storage
      ? storage.getStorageSync(cacheKey)
      : uni.getStorageSync(cacheKey);
    if (supersededSurvey(saved?.manifest?.building?.snapshotId)) return null;
    return saved ? decodeSnapshot(saved) : null;
  } catch {
    return null;
  }
}
export let activeCatalog = readSnapshot();
export let currentSnapshotId =
  activeCatalog?.manifest.building.snapshotId || bundledSnapshotId;

// Each data module installs its derived indexes once, even when imported lazily.
// All callbacks finish synchronously before the foreground page is rebuilt.
const indexes = new Set();
export function bindCatalog(rebuild) {
  indexes.add(rebuild);
  rebuild(activeCatalog);
}

export function activateCatalog(next) {
  currentSnapshotId = next.manifest.building.snapshotId;
  activeCatalog = next;
  for (const rebuild of indexes) rebuild(next);
}
