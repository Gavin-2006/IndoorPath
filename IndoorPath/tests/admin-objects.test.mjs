import assert from "node:assert/strict";
import test from "node:test";
import { floors } from "../src/data/building.js";
import { drawFurniture } from "../src/scene/furniture.js";
import { bearings, stairStep, transportNode } from "../src/services/mapObjects.js";
import {
  floorChanges,
  newObject,
  objectItems,
  palette,
  rotateObject,
  splitObjects,
} from "../admin/floorObjects.js";
import { moveRoom, resizeRoom } from "../admin/roomPosition.js";

const original = floors[1];
const floor = { ...original, startIds: original.startPoints.map((n) => n.id) };
const bounds = floor.building.bounds;
const objects = objectItems(floor);
const elements = [...floor.rooms, ...objects];

test("旧地图的房间、设备和无编号走廊可一起打开，只有实际改动才进入草稿", () => {
  const previous = structuredClone(floor);
  assert.equal(floorChanges(floor, elements).count, 0);
  const edited = elements
    .filter((o) => o.objectId !== "lift-b")
    .map((o) => {
      if (o.objectId === "slab-0") return { ...o, name: "西区通道" };
      if (o.id === floor.rooms[0].id) return { ...o, name: "新名称" };
      return o;
    });
  const bin = newObject(floor, "bin", { x: 5, z: 3 });
  edited.push(bin);
  const { count, batch, errors } = floorChanges(floor, edited);
  assert.equal(count, 4);
  assert.deepEqual(errors, []);
  assert.deepEqual(batch.update, [{ id: floor.rooms[0].id, patch: { name: "新名称" } }]);
  assert.deepEqual(batch.objects.remove, [{ kind: "lift", id: "lift-b" }]);
  assert.deepEqual(
    batch.objects.put.map((o) => o.key),
    [
      { kind: "corridor", id: "slab-0" },
      { kind: "bin", id: bin.objectId },
    ],
  );
  const preview = splitObjects(floor, edited);
  assert.equal(preview.building.furniture.at(-1).id, bin.objectId);
  assert.equal(preview.facilities.length, floor.facilities.length - 1);
  assert.equal(preview.building.corridors[0].name, "西区通道");
  assert.deepEqual(floor, previous);
});

test("设施靠近边界时可拖动和缩放，不会生成房门或溢出楼层", () => {
  for (const kind of Object.keys(palette)) {
    const object = newObject(floor, kind, { x: bounds.maxX, z: bounds.maxZ });
    assert.equal(object.x + object.width / 2, bounds.maxX, kind);
    assert.equal(object.z + object.depth / 2, bounds.maxZ, kind);
    const moved = moveRoom(object, -5, -5, bounds);
    const resized = resizeRoom(
      moved,
      "w",
      { x: moved.x - moved.width, z: moved.z },
      bounds,
      0.01,
    );
    assert.equal(resized.width, 1.5 * object.width);
    assert.equal(resized.depth, object.depth);
    assert.ok(!("doorX" in resized) && !("doorZ" in resized));
    if (resized.curve)
      for (const p of resized.curve) assert.ok(Number.isFinite(p.x + p.z));
  }
});

test("楼梯换向后踏步依次升高，弧形楼梯四次旋转后回到原轮廓", () => {
  const source = objects.find((o) => o.kind === "curved-stairs");
  let stair = source;
  for (const facing of ["east", "south", "west", "north"]) {
    stair = rotateObject(stair, facing, bounds);
    const straight = rotateObject(
      objects.find((o) => o.kind === "stairs"),
      facing,
      bounds,
    );
    const a = stairStep(straight, 0),
      b = stairStep(straight, 7);
    const delta = ["north", "south"].includes(facing) ? b.z - a.z : b.x - a.x;
    assert.equal(Math.sign(delta), ["north", "west"].includes(facing) ? -1 : 1);
    const horizontal = ["east", "west"].includes(facing);
    assert.equal(stair.width, horizontal ? source.depth : source.width);
    assert.equal(stair.depth, horizontal ? source.width : source.depth);
  }
  for (const [i, p] of stair.curve.entries())
    assert.ok(Math.hypot(p.x - source.curve[i].x, p.z - source.curve[i].z) < 1e-8);
  assert.equal(stair.landing, source.landing);
});

test("未绑定、类型不符、禁用或远离真实导航点的设施不能作为起点", () => {
  const lift = objects.find((f) => f.objectId === "lift-a");
  assert.equal(transportNode(floor, lift).id, "lift-start");
  for (const patch of [
    { navigationDisabled: true },
    { nodeId: "" },
    { nodeId: "west-stair-start" },
  ])
    assert.equal(transportNode(floor, { ...lift, ...patch }), null);
  assert.equal(
    transportNode(
      floor,
      objects.find((f) => f.objectId === "east-stair"),
    ),
    null,
  );
  const created = newObject(floor, "lift", { x: 60, z: -13 });
  assert.equal(transportNode(floor, created), null);
  const near = newObject(
    floor,
    "lift",
    floor.nodes.find((f) => f.id === "lift-start"),
  );
  assert.equal(near.nodeId, "lift-start");
});

test("饮水机四个朝向的出水口与选择方向一致", () => {
  for (const facing of bearings) {
    const pieces = [];
    const f = rotateObject(
      newObject(floor, "water-dispenser", { x: 0, z: 0 }),
      facing,
      bounds,
    );
    drawFurniture(f, 0, (...args) => pieces.push(args));
    const [x, , z] = pieces[1];
    assert.deepEqual(
      [Math.sign(x), Math.sign(z)],
      { north: [0, -1], east: [1, 0], south: [0, 1], west: [-1, 0] }[facing],
    );
  }
});

test("移动共用电梯点只提交一次坐标，移回原位不产生改动", () => {
  const lift = floor.nodes.find((n) => n.id === "lift-start");
  const nodes = floor.nodes.map((n) => (n === lift ? { ...n, x: n.x + 1 } : n));
  const { batch, count } = floorChanges(floor, elements, nodes);
  assert.equal(count, 1);
  assert.deepEqual(batch.objects, {
    put: [],
    remove: [],
    nodes: [{ id: lift.id, x: lift.x + 1, z: lift.z }],
  });
  assert.equal(floorChanges(floor, elements, structuredClone(floor.nodes)).count, 0);
});
