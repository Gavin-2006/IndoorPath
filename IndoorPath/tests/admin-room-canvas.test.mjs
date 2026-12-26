import assert from "node:assert/strict";
import test from "node:test";
import { floors } from "../src/data/building.js";
import { makeRoom, roomChanges } from "../admin/roomChanges.js";
import { closePath, extendPath, moveWall } from "../admin/roomSketch.js";
import {
  crossedRoom,
  moveRoom,
  resizeRoom,
  withDoor,
  doorOnWall,
  overlap,
  box,
} from "../admin/roomPosition.js";

const floor = floors[1],
  bounds = floor.building.bounds;
const original = floor.rooms.find((r) => r.id === "wc-east-men");
const outline = original.outline;
const rect = { x: 3, z: 22, width: 4, depth: 4 };
const sample = { ...makeRoom(floor, rect), code: "东6299", name: "新教室" };

test("门外连线穿过房间时提示，沿墙走或经过凹口不误报", () => {
  const door = { doorX: 61, doorZ: 10 };
  assert.equal(crossedRoom(door, { x: 63, z: 13 }, [original]), undefined);
  assert.equal(crossedRoom(door, { x: 63, z: 16 }, [original]), original);
  assert.equal(
    crossedRoom({ doorX: 60, doorZ: 13.7 }, { x: 60, z: 10 }, [original]),
    undefined,
  );
  assert.equal(crossedRoom(original, { x: 58, z: 3 }, [original]), undefined);
  assert.equal(crossedRoom(original, { x: 58, z: 19 }, [original]), original);
});

test("顺时针、逆时针和自动补角都保留凹口，轮廓能拆成不重叠的立体部件", () => {
  for (const points of [outline, [...outline].reverse(), outline.slice(0, -1)]) {
    const drawn = closePath(points);
    assert.equal(drawn.outline.length, 6);
    assert.deepEqual(drawn.parts, original.parts);
    assert.ok(!overlap(...drawn.parts));
    assert.ok(
      !overlap(
        drawn,
        floor.rooms.find((r) => r.id === "wc-east-women"),
      ),
    );
    assert.equal(doorOnWall(drawn, { x: 62, z: 12 }).doorZ, 13.7);
  }
  const path = [
    [0, 0],
    [10, 1],
    [10, 8],
  ].reduce((arr, [x, z]) => extendPath(arr, { x, z }), []);
  assert.deepEqual(closePath(path), { x: 5, z: 4, width: 10, depth: 8 });
});

test("画布拒绝自交、折返和斜边，移动凹角时形状仍然闭合", () => {
  for (const path of [
    [
      [0, 0],
      [8, 0],
      [8, 8],
      [4, 8],
      [4, -2],
      [0, -2],
    ],
    [
      [0, 0],
      [8, 0],
      [3, 0],
      [3, 8],
      [0, 8],
    ],
    [
      [0, 0],
      [8, 1],
      [8, 8],
      [0, 8],
    ],
  ])
    assert.equal(closePath(path.map(([x, z]) => ({ x, z }))), null);
  assert.equal(moveWall(original, 1, { x: 55, z: 11 }), null);
  const moved = moveWall(original, 1, { x: 61, z: 11 });
  assert.equal(moved.parts[0].width, 5);
  assert.equal(moved.parts[1].width, 3);
  assert.equal(original.outline[1].x, 60);
});

test("移动和缩放凹形房间时同步门、外墙与立体部件，限制在楼层边界内", () => {
  const moved = moveRoom(original, 400, 400, bounds);
  assert.equal(moved.x + moved.width / 2, bounds.maxX);
  assert.equal(moved.z + moved.depth / 2, bounds.maxZ);
  assert.equal(moved.parts[0].x, moved.doorX);
  assert.equal(moved.outline[0].z, moved.doorZ);
  const resized = resizeRoom(original, "se", { x: 72, z: 25.2 }, bounds, 1);
  assert.equal(resized.width, 16);
  assert.equal(resized.doorX, 60);
  assert.equal(resized.parts[0].width, 8);
  assert.equal(resized.outline[2].x, 64);
  assert.equal(resized.labelX, 60);
});

test("相邻房间可共墙，轻微越界可吸附，同墙移动门时沿用现场连接点", () => {
  const room = floors[0].rooms[0];
  const door = withDoor(floors[0], room, { x: -54, z: -9.7 });
  assert.equal(door.anchor, room.anchor);
  assert.equal(door.doorSide, "south");
  const proposed = { ...sample, x: 7.1 };
  const snapped = moveRoom(proposed, -0.2, 0, bounds, [box(rect)], 0.3);
  assert.equal(snapped.x, 7);
  assert.equal(overlap(sample, snapped), false);
  assert.equal(overlap(sample, { ...snapped, x: 6.99 }), true);
});

test("批量差异只包含改动过的属性，增删抵消不创建空操作", () => {
  const result = roomChanges(
    [original, sample],
    [
      { ...original, name: "修改名称" },
      { ...sample, id: "new-room", code: "新房间" },
    ],
  );
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.batch.update, [
    { id: original.id, patch: { name: "修改名称" } },
  ]);
  assert.deepEqual(result.batch.remove, [sample.id]);
  assert.equal(result.batch.add[0].id, "new-room");
  assert.equal(result.count, 3);
  assert.equal(roomChanges([sample], [{ ...sample }]).count, 0);
  assert.deepEqual(
    roomChanges([sample], [{ ...sample, purposeUncertain: false, purpose: " 上课 " }])
      .batch.update[0].patch,
    { purposeUncertain: false, purpose: "上课" },
  );
});

test("无房号、重复房号、重叠或无效属性会定位对应错误", () => {
  const second = { ...sample, id: "second" };
  const issues = roomChanges([sample], [sample, second]).errors;
  assert.deepEqual(
    issues.map((e) => e.field),
    ["code", "geometry"],
  );
  const blank = {
    ...sample,
    code: "",
    purposeUncertain: false,
    source: "",
    area: -2,
    anchor: "",
  };
  assert.deepEqual(
    roomChanges([], [blank]).errors.map((e) => e.field),
    ["code", "purpose", "source", "area", "anchor"],
  );
  assert.equal(
    roomChanges([{ ...sample, area: 10 }], [{ ...sample, area: "" }]).errors[0].field,
    "area",
  );
});
