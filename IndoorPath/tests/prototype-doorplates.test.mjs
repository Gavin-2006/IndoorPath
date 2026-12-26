import test from "node:test";
import assert from "node:assert/strict";
import { Model } from "../docs/prototype-v2/model.js";
import { floors } from "../src/data/building.js";

// Exercise the real camera and roof projections without a browser. The
// approximate width below is used for the pre-existing floor badges only.
function render(w, h, wing = "", cam = {}) {
  const g = new Proxy(
    {
      getTransform: () => ({ a: 2 }),
      measureText: (s) => ({ width: s.length * 10 }),
    },
    { get: (obj, key) => obj[key] ?? (() => {}) },
  );
  const model = Object.assign(Object.create(Model.prototype), {
    w,
    h,
    g,
    spec: { mode: "split", wing },
    items: [],
    plates(items) {
      this.items = items;
      Model.prototype.plates.call(this, items);
    },
  });
  model.cam = { ...model.fit(model.spec), ...cam };
  model.draw();
  return model;
}

function verify({ items, hits, w, h }) {
  for (const p of items) {
    assert.ok(p.x >= 0 && p.y >= 0 && p.x + p.w <= w && p.y + p.h <= h, p.action);
    assert.ok(p.py > p.y + p.h && p.px >= p.x && p.px <= p.x + p.w, p.action);
    assert.ok(p.font >= 13);
    const hit = hits.findLast(
      (b) =>
        b.x <= p.x + p.w / 2 &&
        b.x + b.w >= p.x + p.w / 2 &&
        b.y <= p.y + p.h / 2 &&
        b.y + b.h >= p.y + p.h / 2,
    );
    assert.equal(hit?.action, p.action);
    for (const q of items) {
      if (p === q) continue;
      assert.ok(
        p.x + p.w <= q.x || q.x + q.w <= p.x || p.y + p.h <= q.y || q.y + q.h <= p.y,
        p.action + " overlaps " + q.action,
      );
      assert.ok(
        p.px <= q.x || p.px >= q.x + q.w || p.py <= q.y || p.y + p.h >= q.y + q.h,
        p.action + " stem hidden by " + q.action,
      );
    }
  }
}
test("分层全景直接标出两层门牌，区分东西区同号房间", () => {
  for (const [w, h] of [
    [320, 210],
    [320, 252],
    [375, 353],
    [390, 431],
    [430, 555],
  ]) {
    const model = render(w, h);
    verify(model);
    const shown = new Set(model.items.map((p) => p.n));
    assert.ok(shown.has(1) && shown.has(2));
    assert.ok(
      model.items.every((p) => floors[p.n - 1].rooms.some((r) => r.code === p.text)),
    );
    assert.ok(model.items.every((p) => /^[东西]\d{4}$/.test(p.text)));
    for (const code of ["西6102", "东6102"])
      assert.ok(model.items.some((p) => p.text === code));
  }
});
test("分区初始视角覆盖一二层全部有门牌的房间，每条引线都可追到房间内", () => {
  for (const [w, h] of [
    [320, 421],
    [320, 463],
    [360, 535],
    [375, 562],
    [375, 707],
    [390, 674],
    [390, 739],
    [414, 791],
    [430, 827],
  ]) {
    for (const wing of ["west", "east"]) {
      const model = render(w, h, wing);
      verify(model);
      const expected = floors
        .slice(0, 2)
        .flatMap((f) =>
          f.rooms
            .filter((r) => r.zone === wing && !r.id.startsWith("wc"))
            .map((r) => "room:" + r.floor + ":" + r.id),
        );
      assert.deepEqual(model.items.map((p) => p.action).sort(), expected.sort());
      for (let p of model.items) {
        const { pp } = model.hits.find((b) => b.action === p.action && b.pp);
        const signs = pp.map(([x, y], i) => {
          const [u, v] = pp[(i + 1) % pp.length];
          return Math.sign((p.px - x) * (v - y) - (p.py - y) * (u - x));
        });
        assert.equal(new Set(signs).size, 1, p.action);
      }
    }
  }
});
test("旋转、平移与放大后避开其他门牌及其引线", () => {
  for (const wing of ["", "east", "west"]) {
    for (const angle of [-1.35, -0.68, -0.21, 0.34, 1.08, 1.84, 2.81]) {
      for (const zoom of [0.8, 1, 1.6, 2.55, 3.6]) {
        verify(
          render(390, wing ? 674 : 431, wing, { angle, zoom, panX: zoom > 1 ? -80 : 0 }),
        );
      }
    }
  }
});
