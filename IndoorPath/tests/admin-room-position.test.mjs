import test from "node:test";
import assert from "node:assert/strict";
import { box, rectangle, snapCorner, doorOnWall } from "../admin/roomPosition.js";

const room = { x: -54, z: -13.7, width: 4, depth: 8 };
test("可从任意对角开始画房间，手指点在墙边时贴齐原图", () => {
  const walls = [box(room)];
  const top = snapCorner({ x: -55.9, z: -17.6 }, walls, 0.3);
  const bottom = snapCorner({ x: -52.15, z: -9.8 }, walls, 0.3);
  assert.deepEqual(rectangle(bottom, top), room);
  assert.deepEqual(rectangle(top, bottom), room);
  assert.deepEqual(snapCorner({ x: -52.1, z: 12 }, walls, 0.3), { x: -52.1, z: 12 });
});
test("门落在最近的墙边，远离墙和房间的误点无效", () => {
  for (const [x, z, doorSide, doorX, doorZ] of [
    [-55.52, -9.75, "south", -55.52, -9.7],
    [-53, -17.8, "north", -53, -17.7],
    [-56.1, -14, "west", -56, -14],
    [-51.9, -13, "east", -52, -13],
  ])
    assert.deepEqual(doorOnWall(room, { x, z }, 0.2), { doorSide, doorX, doorZ });
  assert.equal(doorOnWall(room, room, 0.2), null);
  assert.equal(doorOnWall(room, { x: -56, z: 0 }, 0.2), null);
});
