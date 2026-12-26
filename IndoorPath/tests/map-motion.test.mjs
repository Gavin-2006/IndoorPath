import test from "node:test";
import assert from "node:assert/strict";
import {
  buildRouteMotion,
  routeArrowPositions,
  previewFrame,
  mixView,
} from "../src/services/mapMotion.js";
import { rooms } from "../src/data/building.js";

test("room focus has exactly two seconds each for zooming, details and return", () => {
  assert.deepEqual(previewFrame(0), { phase: "zoom-in", amount: 0 });
  assert.deepEqual(previewFrame(1000), { phase: "zoom-in", amount: 0.5 });
  assert.deepEqual(previewFrame(2000), { phase: "details", amount: 1 });
  assert.equal(previewFrame(3999).phase, "details");
  assert.deepEqual(previewFrame(4000), { phase: "zoom-out", amount: 1 });
  assert.deepEqual(previewFrame(5000), { phase: "zoom-out", amount: 0.5 });
  assert.deepEqual(previewFrame(6000), { phase: "done", amount: 0 });
  const start = { scale: 2, x: 19, y: -35 },
    end = { scale: 20, x: -200, y: 140 };
  assert.deepEqual(mixView(start, end, previewFrame(6000).amount), start);
  const room = rooms.find((r) => r.id === "6107");
  assert.equal(room.area, 38.76);
  assert.equal(room.name, "学术报告厅");
});
test("three arrows keep arc-length spacing, turn at corners and respawn without changing their count", () => {
  const motion = buildRouteMotion([
    { x: 0, z: 0 },
    { x: 0, z: 0 },
    { x: 48, z: 0 },
    { x: 48, z: 24 },
  ]);
  assert.equal(motion.length, 72);
  assert.equal(motion.count, 3);
  const first = routeArrowPositions(motion, 0);
  assert.deepEqual(
    first.map((p) => [p.x, p.z]),
    [
      [0, 0],
      [24, 0],
      [48, 0],
    ],
  );
  const moved = routeArrowPositions(motion, 1000);
  assert.deepEqual(
    moved.map((p) => [p.x, p.z]),
    [
      [8, 0],
      [32, 0],
      [48, 8],
    ],
  );
  assert.deepEqual([moved[2].dx, moved[2].dz], [0, 1]);
  for (let ms = 0; ms < 20000; ms += 125) {
    const points = routeArrowPositions(motion, ms);
    assert.equal(points.length, 3);
    assert.equal(new Set(points.map((p) => p.distance)).size, 3);
    assert.ok(points.every((p) => p.distance >= 0 && p.distance < motion.length));
  }
  assert.deepEqual(routeArrowPositions(motion, 9000), first);
  assert.equal(
    buildRouteMotion([
      { x: 0, z: 0 },
      { x: 500, z: 0 },
    ]).count,
    8,
  );
  assert.equal(
    buildRouteMotion([
      { x: 0, z: 0 },
      { x: 4, z: 0 },
    ]).count,
    1,
  );
  assert.deepEqual(routeArrowPositions(buildRouteMotion([]), 1000), []);
});
