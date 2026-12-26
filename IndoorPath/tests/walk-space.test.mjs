import test from "node:test";
import assert from "node:assert/strict";
import { getFloor } from "../src/data/building.js";
import { getOrigin } from "../src/services/navigationOrigin.js";
import { routeBetweenFloors } from "../src/services/routing.js";
import {
  createWalkSpace,
  groundHeight,
  routeTrace,
  stepTop,
} from "../src/services/walkSpace.js";
import {
  buildRouteMotion,
  canWalkRoute,
  walkRoutePose,
  walkthroughLength,
  walkStartPose,
} from "../src/services/mapMotion.js";

const first = getFloor(1);
const between = (from, to) => routeBetweenFloors(1, from, 1, to);

test("the joystick stops at the college display, slides alongside walls and can reach the east wing", () => {
  const space = createWalkSpace(first);
  const p = walkStartPose(first, getOrigin(first, "main-entry"));
  space.move(p, 0, 0, 1, 32);
  assert.ok(p.z > 14 && p.z < 14.7);
  assert.equal(groundHeight(p.z), 0);
  space.move(p, 0, 1, 0, 3);
  space.move(p, 0, 0, 1, p.z - 7.5);
  assert.equal(groundHeight(p.z), stepTop);
  space.move(p, Math.PI / 2, 0, 1, 15);
  assert.ok(p.x > 4 && Math.abs(p.z - 7.5) < 0.001);
  space.move(p, 0, 1, 1, 7);
  assert.ok(p.x > 9 && p.z > 5.8 && p.z < 6.3);
  assert.ok(space.canStand(p.x, p.z));
  assert.equal(space.canStand(-19.3, 18.75), false);
  assert.equal(space.canStand(-20.48, 23.8), false);
});

test("both ways around the display follow the same entrance opening without doubling back at the east turn", () => {
  const forward = between("main-entry", "6108").segments[0];
  const reverse = between("room:6108", "@main-entry").segments[0];
  const trace = routeTrace(forward.points);
  const back = routeTrace(reverse.points);
  assert.deepEqual(
    trace.points.map((p) => [p.x, p.z]),
    back.points
      .slice(0, -1)
      .reverse()
      .map((p) => [p.x, p.z]),
  );
  const motion = buildRouteMotion(forward.points);
  assert.equal(motion.distances.length, forward.points.length);
  assert.ok(motion.segments.every((s) => s.dx >= 0));
  assert.ok(trace.points[trace.indices[2]].x > -11);
  assert.equal(forward.points[2].x, -13);
  assert.equal(canWalkRoute(between("main-entry", "@main-entry")), false);
  assert.equal(canWalkRoute(between("room:6108", "6108")), false);
  assert.equal(canWalkRoute(between("main-entry", "6108")), true);
});

test("manual starts and automatic routes to and from every 1F room stay in walkable space", () => {
  for (const floor of [first, getFloor(2)]) {
    const space = createWalkSpace(floor);
    for (const start of [
      ...floor.startPoints,
      ...floor.rooms.map((room) => getOrigin(floor, "room:" + room.id)),
    ]) {
      const p = walkStartPose(floor, start);
      assert.ok(space.canStand(p.x, p.z), start.id);
    }
  }
  const space = createWalkSpace(first);
  for (const room of first.rooms) {
    for (const route of [
      between("main-entry", room.id),
      between("room:" + room.id, "@main-entry"),
    ]) {
      const motion = buildRouteMotion(route.segments[0].points);
      const steps = Math.ceil(walkthroughLength(motion) * 5);
      for (let i = 0; i <= steps; i++) {
        const p = walkRoutePose(motion, i / steps);
        assert.ok(space.canStand(p.x, p.z), room.id + " at sample " + i);
      }
    }
  }
});
