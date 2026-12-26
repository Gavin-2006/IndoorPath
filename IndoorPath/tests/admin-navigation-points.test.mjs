import test from "node:test";
import assert from "node:assert/strict";
import { makePoint, pointChanges, references } from "../admin/navigationPoints.js";

const hall = { id: "hall", name: "电梯厅", kind: "lift", x: 1, z: 1, zone: "middle" };
const door = { ...hall, id: "door", name: "门口", kind: "junction", z: 6 };
const floor = {
  building: { floor: 1 },
  nodes: [hall, door],
  edges: [[hall.id, door.id]],
  startIds: [hall.id],
  rooms: [],
  facilities: [],
};

test("导航点变更保留起点标记，反向的同一条连线无需重新保存", () => {
  const renamed = { ...hall, name: " 大厅 " };
  const { graph, count } = pointChanges(floor, [renamed, door], [[door.id, hall.id]]);
  assert.equal(count, 1);
  assert.deepEqual(graph.put, [{ ...renamed, name: "大厅", start: true, create: false }]);
});

test("新增电梯入口时跳过已禁用的点，未连线时提示修正", () => {
  const { node, closest } = makePoint(
    { ...floor, nodes: [hall, { ...door, navigationDisabled: true }] },
    { x: 1, z: 5 },
    { kind: "lift", objectId: "lift-b" },
  );
  assert.equal(closest.id, hall.id);
  assert.equal(node.kind, "lift");
  assert.match(node.name, /^B 梯入口/);
  const nodes = [hall, node];
  assert.match(pointChanges(floor, nodes, []).errors[0].message, /连接到已有路线/);
  const { graph, errors } = pointChanges(floor, nodes, [[node.id, hall.id]]);
  assert.deepEqual(errors, []);
  assert.deepEqual(graph.remove, [door.id]);
  assert.deepEqual(graph.disconnect, [{ from: hall.id, to: door.id }]);
  assert.deepEqual(graph.connect, [{ from: node.id, to: hall.id }]);
});

test("B 梯改绑后不再占用旧点，A 梯、默认起点、副门及封闭走廊仍各自保护引用", () => {
  const connections = [{ id: "central-lift-b", stops: [{ floor: 1, nodeId: hall.id }] }];
  const next = { ...hall, id: "new-b" };
  const draft = {
    ...floor,
    nodes: [...floor.nodes, next],
    startIds: [hall.id, next.id],
    facilities: [{ id: "lift-b", kind: "lift", nodeId: next.id }],
  };
  assert.deepEqual(references(draft, hall.id, connections, []), []);
  assert.deepEqual(references(draft, next.id, connections, []), ["B 梯"]);
  const shared = {
    ...draft,
    defaultStartId: hall.id,
    rooms: [{ code: "101", otherDoors: [{ anchor: hall.id }] }],
    facilities: [...draft.facilities, { id: "lift-a", kind: "lift", nodeId: hall.id }],
  };
  assert.deepEqual(
    references(shared, hall.id, connections, [{ from: hall.id, to: door.id }]),
    ["默认起点", "101", "A 梯", "封闭中的走廊"],
  );
});
