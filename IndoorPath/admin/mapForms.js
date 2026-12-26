import { allowedStop, sameStairwell } from "../src/data/navigationRestrictions.js";

// Stable ids stay in API calls. People identify a place by its name and floor.
export const newId = (kind) =>
  kind + "-" + crypto.getRandomValues(new Uint32Array(3)).join("-");

export function readFloorFile(text) {
  let map;
  try {
    map = JSON.parse(text.trim());
  } catch {
    throw Error(
      "读不出这份地图。请向制图人员索取楼层地图文件，照片和普通平面图不能直接导入。",
    );
  }
  if (
    !map?.modelId ||
    !map.bounds ||
    !["zones", "nodes", "corridors", "edges"].every(
      (k) =>
        Array.isArray(map[k]) &&
        map[k].length &&
        map[k].every((item) => item && typeof item === "object"),
    )
  )
    throw Error("地图缺少区域或通道信息。请让制图人员补全后再导入。");
  const { minX, maxX, minZ, maxZ } = map.bounds;
  if (![minX, maxX, minZ, maxZ].every(Number.isFinite) || minX >= maxX || minZ >= maxZ)
    throw Error("地图范围有误，请让制图人员检查这份文件。");
  if (!map.nodes.some((a) => a.start && !a.disabled))
    throw Error("地图里没有可用的导航起点，请让制图人员补上入口或楼梯口。");
  return map;
}

export function floorProblem(map) {
  for (const level of map.manifest.levels) {
    if (!level.navigable && level.floor !== 1) continue;
    const f = map.floors.find((f) => f.building.floor === level.floor);
    const prefix = level.label + " 还没有";
    if (!f) return prefix + "地图，请先在楼层管理中导入。";
    if (!f.rooms.length) return prefix + "房间，请先在楼层地图上画出房间。";
    if (
      !level.navigable ||
      !f.startIds.includes(f.defaultStartId) ||
      !f.rooms.some((r) => r.id === f.defaultRoomId)
    )
      return "请先在楼层管理中编辑 " + level.label + "，选好起点和目的地并开放导航。";
  }
  return "";
}

export function entrances(map, kind) {
  return map.floors
    .flatMap((f) =>
      f.nodes
        .filter(
          (a) =>
            a.kind === kind &&
            f.startIds.includes(a.id) &&
            !a.navigationDisabled &&
            allowedStop({ kind }, { floor: f.building.floor, nodeId: a.id }),
        )
        .map((a) => ({
          floor: f.building.floor,
          nodeId: a.id,
          name: a.name,
          label: f.building.floorLabel + " · " + a.name,
        })),
    )
    .sort((a, b) => a.floor - b.floor);
}

export function canConnect(map, kind, from, to) {
  if (!allowedStop({ kind }, from) || !allowedStop({ kind }, to)) return false;
  if (kind === "stairs" && !sameStairwell(from.nodeId, to.nodeId)) return false;
  if (to.floor <= from.floor || (kind === "stairs" && to.floor !== from.floor + 1))
    return false;
  const matches = (stop) => (s) => s.floor === stop.floor && s.nodeId === stop.nodeId;
  return !map.connections.some(
    (c) => c.stops.some(matches(from)) && c.stops.some(matches(to)),
  );
}
