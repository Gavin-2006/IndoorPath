import test from "node:test";
import assert from "node:assert/strict";
import { createSheetMotion } from "../src/services/sheetMotion.js";
import { createPanInertia, revealedRoutePoints } from "../src/services/mapMotion.js";

function frames() {
  let time = 0,
    serial = 0;
  const pending = new Map();
  return {
    now: () => time,
    request: (callback) => {
      pending.set(++serial, callback);
      return serial;
    },
    cancel: (id) => pending.delete(id),
    get count() {
      return pending.size;
    },
    step(milliseconds) {
      time += milliseconds;
      const callbacks = [...pending.values()];
      pending.clear();
      callbacks.forEach((callback) => callback());
    },
  };
}

test("sheet follows drag height, settles to velocity-selected stops, and a new touch interrupts settling", () => {
  const clock = frames();
  let height = 80;
  const sheet = createSheetMotion({
    now: clock.now,
    request: clock.request,
    cancel: clock.cancel,
    readHeight: () => height,
    writeHeight: (value) => {
      height = value;
    },
  });
  sheet.configure([80, 190, 400]);
  sheet.start(500);
  clock.step(100);
  sheet.move(390);
  assert.equal(height, 190, "map space changes during the drag");
  clock.step(120);
  assert.equal(sheet.end(), 1, "a pause before release removes stale velocity");
  sheet.snap(2);
  clock.step(100);
  assert.ok(height > 190 && height < 400);
  const interrupted = height;
  sheet.start(400);
  assert.equal(clock.count, 0);
  clock.step(100);
  assert.equal(height, interrupted);
  sheet.move(460);
  assert.equal(height, interrupted - 60);
  sheet.cancel();
  sheet.snap(0, true);
  assert.equal(height, 80);
  assert.equal(clock.count, 0);
});

test("map inertia decays, ends promptly, and cannot move after a new touch or reduced-motion setting", () => {
  const clock = frames();
  const moves = [];
  let enabled = true;
  const inertia = createPanInertia({
    request: clock.request,
    cancel: clock.cancel,
    now: clock.now,
    enabled: () => enabled,
    transform: (value) => moves.push(value),
  });
  inertia.start();
  clock.step(16);
  inertia.record(10, 4);
  inertia.release();
  clock.step(16);
  assert.ok(moves[0].dx > 0 && moves[0].dy > 0);
  inertia.start();
  const count = moves.length;
  clock.step(100);
  assert.equal(moves.length, count);
  enabled = false;
  inertia.record(10, 4);
  inertia.release();
  assert.equal(clock.count, 0);
  enabled = true;
  inertia.start();
  clock.step(16);
  inertia.record(12, 0);
  inertia.release();
  for (let index = 0; index < 20; index++) clock.step(16);
  assert.equal(clock.count, 0);
});

test("route reveal follows passage length across corners and preserves the final route", () => {
  const points = [
    { x: 0, z: 0 },
    { x: 30, z: 0 },
    { x: 30, z: 10 },
  ];
  assert.deepEqual(revealedRoutePoints(points, 0.5), [
    { x: 0, z: 0 },
    { x: 20, z: 0 },
  ]);
  assert.deepEqual(revealedRoutePoints(points, 0.875), [
    { x: 0, z: 0 },
    { x: 30, z: 0 },
    { x: 30, z: 5 },
  ]);
  assert.equal(revealedRoutePoints(points, 1), points);
  assert.deepEqual(revealedRoutePoints([], 0), []);
});
