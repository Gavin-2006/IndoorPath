import { carLetter, carFromLink } from "../src/data/liftCars.js";
import { newId } from "./mapForms.js";
import { edgeKey } from "../src/services/passageKey.js";
import { nearestNode } from "./roomPosition.js";
import { transportNode } from "../src/services/mapObjects.js";

export const pointKinds = {
  junction: "路口",
  entry: "入口",
  lift: "电梯",
  stairs: "楼梯",
  corridor: "走廊",
};
export function makePoint(floor, p, facility) {
  const closest = nearestNode(floor, p.x, p.z);
  const kind = facility ? (facility.kind === "lift" ? "lift" : "stairs") : "junction";
  const car = carLetter(facility?.objectId);
  const label = car ? car + " 梯入口" : facility?.name || "导航点";
  let i = 1;
  while (floor.nodes.some((n) => n.name === label + i)) i++;
  const node = {
    id: newId("point"),
    name: label + i,
    ...p,
    kind,
    start: true,
    zone: facility?.zone || closest?.zone || floor.building.zones[0]?.id,
  };
  return { node, closest };
}
export function pointBindings(floor, id) {
  if (!id) return [];
  const bound = [];
  for (const r of floor.rooms) {
    const primary = r.anchor === id;
    if (primary || r.otherDoors?.some((d) => d.anchor === id))
      bound.push({
        id: r.id,
        name: r.code || "新房间",
        type: primary ? "room" : "secondary",
      });
  }
  for (const f of floor.facilities) {
    if (transportNode(floor, f)?.id !== id) continue;
    const letter = carLetter(f.id);
    bound.push({
      id: f.id,
      kind: f.kind,
      name: letter ? letter + " 梯" : f.name,
      type: "facility",
    });
  }
  return bound;
}

export function references(floor, id, connections, closures) {
  if (!id) return [];
  const refs = [];
  if (floor.defaultStartId === id) refs.push("默认起点");
  for (const item of pointBindings(floor, id)) refs.push(item.name);
  for (const c of connections) {
    // The lift's unsaved binding on the canvas supersedes its old stop.
    if (carFromLink(c.id)) continue;
    if (c.stops.some((s) => s.floor === floor.building.floor && s.nodeId === id))
      refs.push(c.name);
  }
  if (closures.some((c) => c.from === id || c.to === id)) refs.push("封闭中的走廊");
  return [...new Set(refs)];
}

export function pointChanges(floor, nodes, edges) {
  const original = new Map(floor.nodes.map((n) => [n.id, n]));
  const put = [],
    errors = [];
  const body = (n) => ({
    id: n.id,
    name: n.name.trim(),
    x: n.x,
    z: n.z,
    zone: n.zone,
    kind: n.kind || "junction",
    start: n.start ?? floor.startIds.includes(n.id),
  });
  for (const n of nodes) {
    const old = original.get(n.id);
    original.delete(n.id);
    if (n === old) continue;
    const data = body(n);
    if (old && JSON.stringify(data) === JSON.stringify(body(old))) continue;
    if (!data.name)
      errors.push({ id: n.id, field: "pointName", message: "请填写导航点名称。" });
    if (!data.zone)
      errors.push({ id: n.id, field: "pointZone", message: "请选择导航点所在区域。" });
    put.push({ ...data, create: !old });
  }
  const remove = [...original.keys()];
  const before = new Map(
    floor.edges.map(([from, to]) => [edgeKey(0, from, to), { from, to }]),
  );
  const connect = [];
  for (const [from, to] of edges)
    if (!before.delete(edgeKey(0, from, to))) connect.push({ from, to });
  const disconnect = [...before.values()];
  for (const p of put)
    if (p.create && !edges.some(([a, b]) => a === p.id || b === p.id))
      errors.push({
        id: p.id,
        field: "pointName",
        message: "请把「" + p.name + "」连接到已有路线。",
      });
  return {
    graph: { put, remove, connect, disconnect },
    errors,
    count: put.length + remove.length + connect.length + disconnect.length,
  };
}
