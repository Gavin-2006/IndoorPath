import { liftCars, carName, markLifts, separateLifts } from "../data/liftCars.js";
import { getFloor } from "../data/building.js";
import { buildingId } from "../data/catalogSnapshot.js";
import { getOrigin } from "./navigationOrigin.js";
import { createWalkSpace, isCollegeHall } from "./walkSpace.js";
import { transportNode } from "./mapObjects.js";
import { allowedStop, isNavigationDisabled } from "../data/navigationRestrictions.js";
export const connectors = [
  { id: "hall", name: "门厅弧形楼梯", first: 1, last: 2 },
  { id: "west", name: "西区楼梯", first: 1, last: 5 },
  { id: "central", name: "中部楼梯", first: 2, last: 8 },
  { id: "lift", name: "电梯", first: 1, last: 8 },
];
export const walkConnectors = [
  ...connectors.filter((c) => c.id !== "lift"),
  ...liftCars.map((id) => ({ id, name: carName(id), first: 1, last: 8 })),
];
export const levels = [1, 2, 3, 4, 5, 6, 7, 8];
export const atriumPier = {
  id: "atrium-pier",
  kind: "pier",
  x: -8.25,
  z: 3.04,
  width: 0.514,
  depth: 0.95,
};
export const isSurvey = buildingId === "shuangli";
const passageIds = {
  "west-stairs": "west",
  "central-stairs": "central",
  "hall-stairs": "hall",
  "central-lift-a": "lift-a",
  "central-lift-b": "lift-b",
};

function hasWalkModel(n, data) {
  if (data?.building?.id !== "shuangli-" + n + "f") return false;
  return n === 1
    ? isCollegeHall(data.building, data.facilities)
    : !data.building.customLayout;
}

// Merge restrictions for playback only. Saving these computed lists would
// make a temporary closure permanent when an editor updates a door.
export function effectiveRoam(settings, catalog, closed = {}) {
  const closedFloors = new Set(settings.closedFloors);
  const closedLinks = new Set(settings.closedLinks);
  for (const key of Object.keys(closed)) {
    const [kind, id] = key.split(":");
    if (key === "connector:central-lifts") closedLinks.add("lift");
    if (kind === "floor") closedFloors.add(Number(id));
    if (kind === "connector" && passageIds[id]) closedLinks.add(passageIds[id]);
  }
  if (closedLinks.has("lift")) liftCars.forEach((id) => closedLinks.add(id));
  const result = { ...settings };
  if (catalog) {
    const byFloor = new Map(catalog.floors.map((f) => [f.building.floor, f]));
    result.unmodelledFloors = levels.filter((n) => !hasWalkModel(n, byFloor.get(n)));
    const links = separateLifts(catalog.connections);
    result.stopFloors = {};
    for (const [key, id] of Object.entries(passageIds)) {
      const link = links.find((c) => c.id === key && !c.locked);
      const available =
        link?.stops
          .filter((stop) => {
            const floor = byFloor.get(stop.floor);
            const node = floor?.nodes.find((p) => p.id === stop.nodeId);
            if (id === "hall" && !result.unmodelledFloors.includes(stop.floor)) {
              const stair = floor?.facilities.find((f) => f.id === "hall-stair");
              if (!stair || transportNode(floor, stair)?.id !== stop.nodeId) return false;
            }
            return node && !isNavigationDisabled(node) && allowedStop(link, stop);
          })
          .map((stop) => stop.floor) || [];
      if (available.length < 2) closedLinks.add(id);
      result.stopFloors[id] = available;
    }
  }
  if (liftCars.every((id) => closedLinks.has(id))) closedLinks.add("lift");
  return { ...result, closedFloors: [...closedFloors], closedLinks: [...closedLinks] };
}

export function openFloor(n, config) {
  return (
    levels.includes(n) &&
    !config?.closedFloors?.includes(n) &&
    !config?.unmodelledFloors?.includes(n)
  );
}
export function destinations(id, n, config) {
  if (id === "lift")
    return [...new Set(liftCars.flatMap((car) => destinations(car, n, config)))].sort(
      (a, b) => a - b,
    );
  const lift = liftCars.includes(id);
  if (lift && config?.closedLinks?.includes("lift")) return [];
  const c = walkConnectors.find((v) => v.id === id);
  if (!c || !openFloor(n, config) || config?.closedLinks?.includes(id)) return [];
  const served = (f) =>
    f >= c.first &&
    f <= c.last &&
    (!config?.stopFloors ||
      (config.stopFloors[id] ?? (lift ? config.stopFloors.lift : null))?.includes(f));
  if (!served(n)) return [];
  return levels.filter(
    (f) =>
      served(f) && openFloor(f, config) && f !== n && (lift || Math.abs(n - f) === 1),
  );
}

// Only mention the model if the same trip would otherwise be allowed.
export function modelNotice(n, config, id, to) {
  const missing = config?.unmodelledFloors;
  if (!missing?.length || config.closedFloors?.includes(n)) return "";
  if (missing.includes(n)) return n + "F 实景模型待更新";
  if (!id) return "";
  const targets = destinations(id, n, { ...config, unmodelledFloors: [] }).filter(
    (f) => to == null || f === to,
  );
  if (!targets.length || !targets.every((f) => missing.includes(f))) return "";
  return targets.length === 1
    ? targets[0] + "F 实景模型待更新"
    : "目标楼层实景模型待更新";
}

export function stops(n) {
  const liftX = n === 1 ? -10 : -2;
  const sites = [
    { id: "lift", x: liftX, z: 0, yaw: -Math.PI / 2, radius: 4.1 },
    { id: "west", x: -59, z: -12.8, yaw: Math.PI / 2, radius: 3.65 },
    { id: "central", x: -6.25, z: 0, yaw: Math.PI / 2, radius: 3.55 },
    {
      id: "hall",
      x: n === 1 ? -19.3 : -11,
      z: n === 1 ? 21 : 7.5,
      yaw: n === 1 ? Math.PI : 0,
      radius: 2.8,
    },
  ];
  return sites.flatMap((s) => {
    const c = connectors.find((v) => v.id === s.id);
    return n >= c.first && n <= c.last ? [{ ...c, ...s }] : [];
  });
}
export function nearbyStop(n, pose) {
  let current,
    best = Infinity;
  for (const s of stops(n)) {
    const d = Math.hypot(s.x - pose.x, s.z - pose.z);
    if (d < s.radius && d < best) {
      current = s;
      best = d;
    }
  }
  return current;
}
export function arrival(n, id, side = 1) {
  const stop = stops(n).find((s) => s.id === id);
  if (!stop) return null;
  return {
    ...stop,
    id: "arrive-" + id,
    z: id === "lift" ? (side < 0 ? (n === 7 ? -1.6 : -1.9) : 2) : stop.z,
  };
}

// Offsets are relative to the surveyed landing, facing the stairs. Positive
// means stepping back into the corridor. The two flights use separate lanes.
export function stairLanding(n, id, from, cm = 0) {
  const pose = arrival(n, id);
  if (!pose || id === "lift") return null;
  if (id === "hall") {
    if (n === 2) pose.yaw = Math.PI / 2;
    pose.z += (n === 1 ? cm : -cm) / 100;
  } else {
    pose.x = (id === "west" ? -59.4 : -6.9) + cm / 100;
    pose.z = (id === "west" ? -13 : 0) + (from < n ? -1.26 : 1.26);
  }
  return pose;
}

export function landingClear(n, id, cm, space) {
  if (!Number.isInteger(cm) || cm < -50 || cm > 200 || !space) return false;
  const sources = destinations(id, n);
  if (!sources.length || id === "lift") return false;
  const count = Math.max(1, Math.ceil(Math.abs(cm) / 10));
  for (const from of sources) {
    for (let i = 0; i <= count; i++) {
      const p = stairLanding(n, id, from, (i * cm) / count);
      if (!space.canStand(p.x, p.z) || nearbyStop(n, p)?.id !== id) return false;
    }
  }
  return true;
}

// Recheck cached offsets after a map update, even when the walk settings
// revision has not changed. A blocked landing falls back to its surveyed pose.
export function landingOffset(n, id, config) {
  const cm = config?.landingOffsetsCm?.[n + "/" + id];
  if (!cm) return 0;
  const model = roamFloor(n, config);
  return model?.roamModel && landingClear(n, id, cm, createWalkSpace(model)) ? cm : 0;
}
export function surveyOrigin(n, zone) {
  if (typeof zone === "string" && zone.startsWith("room:")) {
    const origin = getOrigin(getFloor(n), zone);
    if (origin) return origin;
  }
  const x = n === 1 ? -13 : -4;
  const coords = {
    hall: n === 1 ? [-13, 22, 0] : [x, 0, Math.PI / 2],
    steps: n === 1 ? [-19.3, 21, 0] : [-5.8, 0, -Math.PI / 2],
    lift: [x, 0, Math.PI / 2],
    east: [2, 7.5, Math.PI / 2],
    central: [x, n >= 7 ? 0 : -3, Math.PI],
    ...(n <= 6 && { west: [-8.85, -8, -Math.PI / 2] }),
    middle: [28, 7.5, Math.PI / 2],
    end: [54, 7.5, -Math.PI / 2],
  };
  // Use the mid-corridor view for area-only observations, never as a navigation fix.
  if (zone === "corridor") zone = "middle";
  const [px, z, yaw] = Object.prototype.hasOwnProperty.call(coords, zone)
    ? coords[zone]
    : coords.lift;
  return { id: "survey-" + zone, x: px, z, yaw };
}

// An override changes only the walk model. Multiple openings can refer to one
// primary room without duplicating that room in the public catalog.
export function roamFloor(
  n,
  config = {},
  data = config.surveyFloors?.find((f) => f.building.floor === n) || getFloor(n),
) {
  if (!isSurvey || !levels.includes(n)) return data;
  if (!hasWalkModel(n, data)) return data;
  const changes = config.doors || {};
  const openings = data.rooms.flatMap((r) => [
    r,
    ...(r.otherDoors || []).map((d) => ({ ...r, ...d, primary: r.id })),
  ]);
  const rooms = openings.map((r) => {
    const key = n + "/" + r.id,
      edit = changes[key];
    const primary = edit?.mode === "link" ? edit.target : !edit ? r.primary : null;
    const source = openings.find((d) => d.id === primary);
    const linked = source && changes[n + "/" + primary];
    const unused = edit?.mode === "unused" || (!edit && r.name === "无用途");
    return {
      ...r,
      brass:
        r.zone === "east" && !edit && !linked && n >= 2 && n <= 5 && r.name === "教室",
      primary: source?.id,
      // A missing plate says nothing about whether the room is in use.
      unmarked:
        unused ||
        (!edit && !!r.purposeUncertain) ||
        (!!source && (!r.marked || !!edit || linked?.mode === "unused")),
      code: source?.code || (r.id.startsWith("wc-") ? r.name : r.code),
      plateCode: source ? source.plateCode : r.plateCode,
      name: unused ? "无用途" : linked?.name || source?.name || edit?.name || r.name,
    };
  });
  const building = { ...data.building };
  if (n === 2) building.furniture = [...(building.furniture || []), atriumPier];
  const closed = liftCars.filter((id) => !destinations(id, n, config).length);
  return markLifts(
    { ...data, building, rooms, roamModel: true, roamConfig: config },
    closed,
  );
}

// Detect a deliberate approach to the threshold before the collision radius
// stops the walker. Passing alongside a shaft must not start a transfer.
export function doorway(n, { x, z }, yaw, forward) {
  if (!(forward > 0.05)) return null;
  const dx = Math.sin(yaw),
    dz = -Math.cos(yaw);
  if (n === 1 && dz < -0.62 && Math.abs(x + 19.3) < 1.34 && z <= 21.1 && z >= 19.98)
    return { id: "hall", to: 2 };
  if (n === 2 && dz > 0.62 && Math.abs(x + 11) < 1.58 && z >= 7.9 && z < 9.1)
    return { id: "hall", to: 1 };
  if (dx > 0.62 && Math.abs(z) <= 3.1 && x >= (n === 1 ? -9.12 : -1.42))
    return { id: "lift", side: z < -0.03 ? -1 : 1 };
  if (dx > -0.62) return null;
  for (const s of stops(n)) {
    if (s.id !== "central" && s.id !== "west") continue;
    const wall = s.id === "central" ? -8 : -60.5;
    const side = z - (s.id === "central" ? 0 : -13);
    if (x < wall || x > wall + 1.17 || Math.abs(side) > 2.38) continue;
    const up = n === s.first || (n < s.last && side >= -0.04);
    // A grille or unserved flight at the end is not an open connection.
    if ((n === s.last && side > 0.36) || (n === s.first && n !== 1 && side < -0.36))
      continue;
    return { id: s.id, to: n + (up ? 1 : -1) };
  }
  return null;
}
