import test from "node:test";
import assert from "node:assert/strict";
import { floors, totalFloors } from "../src/data/building.js";
import { places, origins } from "../docs/prototype-v2/journey.js";
import { Model } from "../docs/prototype-v2/model.js";
import { displayFloors, stackLayout } from "../docs/prototype-v2/stack.js";

function viewer(w, h, wing = "") {
  const g = new Proxy(
    { getTransform: () => ({ a: 2 }), measureText: (s) => ({ width: s.length * 10 }) },
    { get: (obj, key) => obj[key] ?? (() => {}) },
  );
  const model = Object.assign(Object.create(Model.prototype), {
    g,
    w,
    h,
    poses: {},
    anchorFloor: 1,
    spec: { mode: "split", wing, levels: displayFloors },
  });
  model.cam = model.fit(model.spec);
  return model;
}

test("楼层数量只改变可滑动范围，同一视口内的层间距保持不变", () => {
  for (const [w, h] of [
    [320, 223],
    [390, 405],
    [430, 558],
    [390, 584],
  ]) {
    const { step, rows, limit } = stackLayout(w, h, "");
    assert.equal(step, stackLayout(w, h, "", 2).step);
    assert.equal(step, stackLayout(w, h, "", 20).step);
    assert.equal(limit + rows, totalFloors);
    const model = viewer(w, h);
    const seen = new Set();
    for (let offset = 0; offset <= limit; offset++) {
      model.cam.offset = offset;
      model.draw();
      const slabs = model.hits.filter(
        (item) => item.pp && item.action.startsWith("view:"),
      );
      for (let n = offset + 1; n <= offset + rows; n++) {
        const key = "view:" + n;
        const slab = slabs.find((item) => item.action === key);
        assert.ok(slab, key);
        assert.ok(
          model.hits.some((hit) => !hit.pp && hit.action === key),
          key + " badge",
        );
        seen.add(n);
        if (n > offset + 1) {
          const below = slabs.find((item) => item.action === "view:" + (n - 1));
          // The two surveyed outlines start at (-70,-18). The illustrative
          // outline starts at (-70,-19). Match the same point on the west edge.
          const { s, angle, pitch } = model.cam;
          const corner = n === 3 ? s * Math.cos(angle) * Math.sin(pitch) : 0;
          assert.ok(Math.abs(below.pp[0][1] - slab.pp[0][1] - corner - step) < 0.001);
        }
      }
    }
    assert.equal(seen.size, totalFloors);
  }
});

test("上下拖动只移动楼层，在首层和顶层停止，分区也可连续滑动", () => {
  for (const wing of ["", "west", "east"]) {
    const model = viewer(390, wing ? 645 : 405, wing);
    const { step, limit } = model.layout;
    const { angle, pitch, zoom } = model.cam;
    model.shift(step * 1.25);
    assert.equal(model.cam.offset, 1.25);
    model.shift(9999);
    assert.equal(model.cam.offset, limit);
    assert.ok(model.hits.some((h) => h.action === "view:8"));
    model.shift(-9999);
    assert.deepEqual(model.cam, { ...model.cam, offset: 0, angle, pitch, zoom });
  }
});

test("示意楼层只在模型中提供点选，沿用一、二层的地点和导航目录", () => {
  assert.equal(displayFloors.length, totalFloors);
  for (const level of floors)
    assert.equal(displayFloors[level.building.floor - 1], level);
  const model = viewer(390, 405);
  for (const { building, example } of displayFloors) {
    if (!example) continue;
    const floor = building.floor;
    assert.ok(!places.some((r) => r.floor === floor));
    assert.ok(!origins.some((r) => r.floor === floor));
    model.spec = { mode: "floor", floor, levels: displayFloors };
    model.cam = model.fit(model.spec);
    model.draw();
    assert.ok(model.hits.length);
    assert.ok(model.hits.every((h) => h.action.startsWith("sampleDoor:" + floor + ":")));
  }
});
