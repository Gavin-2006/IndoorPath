import { newId } from "./mapForms.js";
import { nearestNode, clamp } from "./roomPosition.js";
import { bearings, facingOf, transportNode } from "../src/services/mapObjects.js";
import { pointChanges } from "./navigationPoints.js";
import { roomChanges } from "./roomChanges.js";

export const palette = {
  lift: ["电梯", "elevator", 5, 4],
  stairs: ["楼梯", "stairs", 4, 8],
  exit: ["出口", "logout", 4, 2],
  "water-dispenser": ["饮水机", "water", 2, 1],
  bin: ["垃圾桶", "bin", 1.5, 1.5],
  table: ["桌子", "table", 3, 1.5],
  corridor: ["走廊", "passage", 12, 4],
  "curved-stairs": ["弧形楼梯", "curve", 6, 9],
  equipment: ["其他设备", "equipment", 2, 2],
};
export const transport = (kind) => ["lift", "stairs", "curved-stairs"].includes(kind);
export const isFacility = (kind) => kind === "exit" || transport(kind);
export const objectKey = (kind, id) => "@" + kind + ":" + id;
export const objectTitle = (o) => o.name || palette[o.kind]?.[0] || "设施";
export function objectItems(floor) {
  const items = [
    ...(floor.facilities || []),
    ...(floor.building.furniture || []),
    ...(floor.building.corridors || []).map((c, i) => ({
      ...c,
      id: c.id || "slab-" + i,
      kind: "corridor",
    })),
  ];
  return items.map((f) => ({
    ...f,
    id: objectKey(f.kind, f.id),
    objectId: f.id,
    name: objectTitle(f),
    facing: facingOf(f),
    ...(transport(f.kind) ? { nodeId: transportNode(floor, f)?.id || "" } : {}),
  }));
}
export function splitObjects(floor, items) {
  const rooms = [],
    facilities = [],
    corridors = [],
    furniture = [];
  for (const item of items) {
    if (!item.objectId) {
      rooms.push(item);
      continue;
    }
    const { objectId, ...o } = item;
    o.id = objectId;
    if (isFacility(o.kind)) facilities.push(o);
    else if (o.kind === "corridor") corridors.push(o);
    else furniture.push(o);
  }
  return {
    ...floor,
    rooms,
    facilities,
    building: { ...floor.building, corridors, furniture },
  };
}
export function availableStarts(floor, kind) {
  if (!transport(kind)) return [];
  const type = kind === "lift" ? "lift" : "stairs";
  return floor.nodes.filter(
    (n) => n.kind === type && !n.navigationDisabled && floor.startIds.includes(n.id),
  );
}
export function newObject(floor, kind, point, shape) {
  const [name, , w, d] = palette[kind],
    b = floor.building.bounds;
  const width = Math.min(w, b.maxX - b.minX),
    depth = Math.min(d, b.maxZ - b.minZ);
  const rect = shape || {
    width,
    depth,
    x: clamp(point.x, b.minX + width / 2, b.maxX - width / 2),
    z: clamp(point.z, b.minZ + depth / 2, b.maxZ - depth / 2),
  };
  const objectId = newId(kind);
  const result = {
    id: objectKey(kind, objectId),
    objectId,
    kind,
    name,
    ...rect,
    facing: facingOf({ kind }),
  };
  if (isFacility(kind)) {
    const close = nearestNode(floor, rect.x, rect.z);
    const start = nearestNode({ nodes: availableStarts(floor, kind) }, rect.x, rect.z);
    result.zone = close?.zone ?? floor.building.zones[0]?.id;
    result.nodeId =
      start &&
      Math.hypot(rect.x - start.x, rect.z - start.z) <= Math.max(rect.width, rect.depth)
        ? start.id
        : "";
  }
  if (kind === "curved-stairs") {
    result.curve = [
      [-0.26, 0.46],
      [-0.26, -0.16],
      [0.26, 0.16],
      [0.26, -0.46],
    ].map(([u, v]) => ({ x: rect.x + rect.width * u, z: rect.z + rect.depth * v }));
    result.landing = "lower";
    result.treadWidth = Math.min(rect.width, rect.depth) * 0.4;
  }
  if (kind === "water-dispenser") result.height = 1.6;
  return result;
}
export function rotateObject(item, facing, bounds) {
  const turns = (bearings.indexOf(facing) - bearings.indexOf(facingOf(item)) + 4) % 4;
  const swap = turns % 2;
  const width = swap ? item.depth : item.width,
    depth = swap ? item.width : item.depth;
  if (width > bounds.maxX - bounds.minX || depth > bounds.maxZ - bounds.minZ) return null;
  const x = clamp(item.x, bounds.minX + width / 2, bounds.maxX - width / 2),
    z = clamp(item.z, bounds.minZ + depth / 2, bounds.maxZ - depth / 2);
  const result = { ...item, x, z, width, depth, facing };
  if (item.curve)
    result.curve = item.curve.map((p) => {
      let u = p.x - item.x,
        v = p.z - item.z;
      for (let k = 0; k < turns; k++) [u, v] = [-v, u];
      return { x: x + u, z: z + v };
    });
  return result;
}
const keyOf = (o) => ({ kind: o.kind, id: o.objectId });
function objectBody(o) {
  const { x, z, width, depth, zone, facing, nodeId, curve, treadWidth, landing } = o;
  return {
    key: keyOf(o),
    name: o.name.trim(),
    x,
    z,
    width,
    depth,
    facing,
    ...(isFacility(o.kind) ? { zone, nodeId, curve, treadWidth, landing } : {}),
  };
}
export function floorChanges(floor, items, nodes = floor.nodes, edges) {
  const result = roomChanges(
    floor.rooms,
    items.filter((i) => !i.objectId),
  );
  const old = new Map(objectItems(floor).map((o) => [o.id, o]));
  const put = [];
  let corridors = 0;
  for (const o of items) {
    if (!o.objectId) continue;
    if (o.kind === "corridor") corridors++;
    const before = old.get(o.id);
    old.delete(o.id);
    const body = objectBody(o);
    if (before && JSON.stringify(body) === JSON.stringify(objectBody(before))) continue;
    if (!body.name)
      result.errors.push({ id: o.id, field: "objectName", message: "请填写名称。" });
    if (!Object.hasOwn(palette, o.kind))
      result.errors.push({
        id: o.id,
        field: "geometry",
        message: "这类设施暂不支持修改。",
      });
    put.push(body);
  }
  const remove = [...old.values()].map(keyOf);
  if (!corridors && floor.building.corridors.length)
    result.errors.push({
      id: "",
      field: "geometry",
      message: "请为本层保留至少一段走廊，或撤销删除。",
    });
  if (put.length || remove.length) result.batch.objects = { put, remove };
  result.count += put.length + remove.length;
  if (edges && (nodes !== floor.nodes || edges !== floor.edges)) {
    const delta = pointChanges(floor, nodes, edges);
    if (delta.count) {
      result.batch.objects ??= { put: [], remove: [] };
      result.batch.objects.graph = delta.graph;
      result.errors.push(...delta.errors);
      result.count += delta.count;
    }
  } else if (nodes !== floor.nodes) {
    const original = new Map(floor.nodes.map((n) => [n.id, n]));
    const moved = nodes
      .filter((n) => n.x !== original.get(n.id).x || n.z !== original.get(n.id).z)
      .map(({ id, x, z }) => ({ id, x, z }));
    if (moved.length) {
      result.batch.objects ??= { put: [], remove: [] };
      result.batch.objects.nodes = moved;
      result.count += moved.length;
    }
  }
  return result;
}
