import test from "node:test";
import assert from "node:assert/strict";
import {
  createMapGestures,
  createTrackpadGestures,
} from "../src/services/mapGestures.js";

test("one finger pans, two fingers pinch/twist, lifting a finger does not select a room", () => {
  const transforms = [],
    picks = [];
  const g = createMapGestures({
    transform: (t) => transforms.push(t),
    pick: (...p) => picks.push(p),
    toggleExpand() {},
  });
  g.start([{ x: 10, y: 20 }]);
  g.move([{ x: 30, y: 40 }]);
  g.end();
  assert.deepEqual(transforms[0], { dx: 20, dy: 20, scale: 1, rotation: 0 });
  g.start([
    { x: 0, y: 0 },
    { x: 100, y: 0 },
  ]);
  g.move([
    { x: 0, y: 0 },
    { x: 110, y: 20 },
  ]);
  assert.ok(transforms[1].scale > 1);
  assert.ok(transforms[1].rotation < 0);
  g.end([{ x: 110, y: 20 }]);
  g.end();
  assert.equal(picks.length, 0);
});
test("double tapping blank map toggles expansion; tapping rooms never does", () => {
  let time = 0,
    toggles = 0,
    room = null,
    picks = 0;
  const g = createMapGestures({
    now: () => time,
    transform() {},
    pick() {
      picks++;
      return room;
    },
    toggleExpand: () => toggles++,
  });
  const tap = () => {
    g.start([{ x: 40, y: 50 }]);
    g.end();
  };
  tap();
  time = 200;
  tap();
  assert.equal(toggles, 1);
  room = "6214";
  time = 400;
  tap();
  time = 600;
  tap();
  assert.equal(toggles, 1);
  room = null;
  time = 800;
  tap();
  time = 1400;
  tap();
  assert.equal(toggles, 1);
  g.cancel();
  time = 1500;
  tap();
  assert.equal(toggles, 1);
  assert.equal(picks, 7);
});

test("trackpad scroll pans, pinch zooms, native twist rotates, and duplicate wheel streams are ignored", () => {
  const transforms = [];
  let time = 1000;
  const gesture = createTrackpadGestures({
    transform: (v) => transforms.push(v),
    now: () => time,
  });
  gesture.wheel({ deltaX: 12, deltaY: 20 });
  assert.deepEqual(transforms[0], { dx: -12, dy: -20, scale: 1, rotation: 0 });
  gesture.wheel({ deltaY: -20, ctrlKey: true });
  assert.ok(transforms[1].scale > 1);
  gesture.start({ scale: 1, rotation: 0 });
  gesture.change({ scale: 1.5, rotation: 30 });
  gesture.wheel({ deltaY: -20, ctrlKey: true });
  assert.equal(transforms.length, 3);
  gesture.change({ scale: 1.8, rotation: 45 });
  assert.ok(Math.abs(transforms[3].scale - 1.2) < 1e-10);
  assert.ok(Math.abs(transforms[3].rotation + Math.PI / 12) < 1e-10);
  gesture.end();
  gesture.wheel({ deltaY: -20, ctrlKey: true });
  assert.equal(transforms.length, 4);
  time += 101;
  gesture.wheel({ deltaX: 5 });
  assert.equal(transforms.length, 5);
  gesture.start({ scale: 1, rotation: 0 });
  gesture.cancel();
  gesture.change({ scale: 2, rotation: 90 });
  assert.equal(transforms.length, 5);
});
