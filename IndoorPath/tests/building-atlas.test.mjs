import test from "node:test";
import assert from "node:assert/strict";
import { atlasLevels, floorStack } from "../src/data/atlasLevels.js";
import { floors, allRooms, totalFloors } from "../src/data/building.js";
import { routeBetweenFloors } from "../src/services/routing.js";
import { roomLabel } from "../src/services/roomLabel.js";
import {
  paintAtlas,
  hitAtlas,
  hitDisplayedAtlas,
  fitAtlas,
  interpolateAtlas,
} from "../src/scene/buildingAtlas.js";

// Exercise the same projection, geometry and labels as the phone. The
// browser tests verify the actual painted canvas and DOM hit regions.
const pen = new Proxy({}, { get: () => () => {} });
const paint = (w, h, options = {}) =>
  paintAtlas(pen, w, h, {
    mode: "split",
    floor: 1,
    anchor: 1,
    offset: 0,
    wing: "",
    rotation: 0,
    zoom: 1,
    panX: 0,
    panY: 0,
    ...options,
  });

test("同一电梯厅可以点选 A 梯，点击封闭的 B 梯只提示封闭", () => {
  const { tags, targets } = paint(390, 520, {
    mode: "floor",
    closedLifts: () => ["lift-b"],
  });
  assert.equal(tags.find((t) => t.text === "A 梯")?.action.point, "lift-start");
  const b = tags.find((t) => t.text === "B 梯 · 封闭");
  assert.equal(b.action.point, undefined);
  assert.equal(b.action.blocked, b.text);
  assert(targets.some((t) => t.action?.blocked === b.text));
});

test("双理楼一楼出口点按提示关闭，二楼同位置保留本层平台", () => {
  const { tags, targets } = paint(390, 520, { mode: "floor", numbers: true });
  const exit = tags.find((t) => t.text === "双理楼出口");
  assert.match(exit.action.blocked, /出口平时关闭/);
  assert.equal(exit.action.point, undefined);
  assert.ok(targets.some((t) => t.action?.blocked === exit.action.blocked));
  const upper = paint(390, 520, { mode: "floor", floor: 2, anchor: 2, numbers: true });
  assert.ok(!upper.tags.some((t) => t.text === "双理楼出口"));
  assert.ok(upper.targets.some((t) => t.action?.point === "central-stair-start"));
});

test("微信标题栏改变画布高度后，未标号的房间仍能点选", () => {
  const selected = allRooms.find((r) => r.code === "东6107");
  const { targets, tags } = paint(366, 496.90625, { mode: "detail", selected });
  const rect = { left: 0, top: 53, width: 366, height: 429.90625 };
  assert(!tags.some((t) => t.text === "东6102"));
  const roof = targets.find((t) => t.action.room === "6102").polygon;
  const center = (i) => roof.reduce((sum, p) => sum + p[i], 0) / roof.length;
  const tap = { x: center(0), y: rect.top + (center(1) * rect.height) / 496.90625 };
  assert.deepEqual(hitDisplayedAtlas(targets, tap, rect, 366, 496.90625), {
    floor: 1,
    room: "6102",
  });
  assert.equal(hitDisplayedAtlas(targets, tap, null, 366, 496.90625), undefined);
});

test("东6111 的同侧门牌和对面门牌都连续，转动地图不改变邻居", () => {
  const selected = allRooms.find((r) => r.code === "东6111");
  for (const rotation of [0, 0.7, Math.PI / 2, Math.PI]) {
    const { tags } = paint(390, 455, { mode: "detail", selected, rotation });
    assert.deepEqual(tags.map((t) => t.text).sort(), [
      "东6107",
      "东6108",
      "东6109",
      "东6110",
      "东6111",
      "东6113",
    ]);
  }
});

test("八层所有房间默认显示相邻至多五处，门牌不跳号、不重叠、不越界", () => {
  for (const selected of allRooms) {
    const { floor, zone, code } = selected;
    const wing = floors[floor - 1].rooms.filter((r) => r.zone === zone);
    for (const [w, h] of [
      [320, 217],
      [366, 430],
      [390, 488],
      [430, 590],
    ]) {
      const { tags } = paint(w, h, { mode: "detail", floor, selected });
      const ids = new Set(tags.map((t) => t.action.room));
      assert.equal(ids.size, Math.min(6, wing.length), code);
      assert.deepEqual(
        tags.filter((t) => t.large).map((t) => t.text),
        [code],
      );
      assert.ok(wing.filter((r) => ids.has(r.id)).length === Math.min(6, wing.length));
      for (const side of [false, true]) {
        const row = wing
          .filter((r) => r.z >= r.doorZ === side)
          .sort((a, b) => (a.labelX ?? a.x) - (b.labelX ?? b.x));
        const indices = row.map((r, i) => (ids.has(r.id) ? i : -1)).filter((i) => i >= 0);
        if (indices.length)
          assert.equal(indices.at(-1) - indices[0] + 1, indices.length, code);
        const current = row.findIndex((r) => r.id === selected.id);
        if (current >= 0)
          for (const r of [row[current - 1], row[current + 1]]) {
            if (r) assert.ok(ids.has(r.id), code + " 漏了 " + r.code);
          }
      }
      for (const [i, a] of tags.entries()) {
        assert.ok(a.x >= a.width / 2 && a.x <= w - a.width / 2, code);
        assert.ok(a.y >= a.height / 2 && a.y <= h - a.height / 2, code);
        for (const b of tags.slice(i + 1)) {
          assert.ok(
            Math.abs(a.x - b.x) >= (a.width + b.width) / 2 + 2 ||
              Math.abs(a.y - b.y) >= (a.height + b.height) / 2 + 4,
            code,
          );
        }
      }
    }
  }
});

test("放大时选中房间的标记留在原位，走廊尽头也不会移出画面", () => {
  for (const selected of allRooms) {
    const { floor, code } = selected;
    const pin = (zoom) =>
      paint(366, 430, { mode: "detail", floor, selected, zoom }).tags.find(
        (t) => t.large && t.text === code,
      )?.anchor;
    const initial = pin(1);
    for (const zoom of [1.22, 1.22 ** 2, 2, 3.2]) {
      const current = pin(zoom);
      assert.ok(
        current && Math.hypot(current[0] - initial[0], current[1] - initial[1]) < 0.01,
        code,
      );
    }
  }
});

test("地点简称保留用途和待确认提示，原始名称仍可搜索", () => {
  const hall = allRooms.find((r) => r.code === "东6107");
  assert.equal(roomLabel(hall), "学术报告厅");
  assert.equal(hall.plateCode, "107");
  assert.equal(roomLabel(allRooms.find((r) => r.code === "西6201")), "团委办公室");
  assert.equal(roomLabel({ name: "办公室（具体用途待核实）" }), "办公室（用途待确认）");
  assert.equal(roomLabel({ name: "教学楼（东）" }), "教学楼（东）");
});

test("eight floors keep the original vertical pitch and real navigation uses surveyed rooms only", () => {
  assert.equal(atlasLevels.length, totalFloors);
  assert.deepEqual(
    atlasLevels.filter((l) => !l.illustrative),
    floors,
  );
  const { step, count, limit } = floorStack(390, 404, "");
  assert.equal(count, 3);
  const initial = paint(390, 404),
    after = paint(390, 404, { offset: 1 });
  const second = (chart) => chart.tags.find((t) => t.text === "2F");
  assert.equal(second(after).y - second(initial).y, step);
  assert.deepEqual(
    paint(390, 404, { offset: limit })
      .tags.filter((t) => t.large)
      .map((t) => t.text),
    ["6F", "7F", "8F"],
  );
  assert.equal(hitAtlas(paint(390, 480, { mode: "whole" }).targets, -1, -1), undefined);
  for (const level of atlasLevels.filter((l) => l.illustrative)) {
    const n = level.building.floor;
    assert.ok(level.rooms.every((r) => !allRooms.includes(r)));
    assert.equal(routeBetweenFloors(1, "main-entry", n, level.rooms[0].id), null);
    const { plates } = paint(390, 396, { mode: "floor", floor: n, numbers: true });
    assert.deepEqual(plates.map((l) => l.id).sort(), level.rooms.map((r) => r.id).sort());
  }
});

test("both rows of each wing stay visible and distinct at every two-storey stop", () => {
  for (const [width, height] of [
    [320, 454],
    [390, 643],
    [490, 750],
  ]) {
    for (const wing of ["east", "west"]) {
      for (let offset = 0; offset < totalFloors - 1; offset++) {
        const { plates } = paint(width, height, { wing, offset });
        const expected = atlasLevels
          .slice(offset, offset + 2)
          .flatMap((l) => l.rooms.filter((r) => r.zone === wing));
        const visible = plates.filter((p) => p.y + p.top >= 0 && p.y + p.top < height);
        assert.deepEqual(
          visible.map((p) => [p.floor, p.id]).sort(),
          expected.map((r) => [r.floor, r.id]).sort(),
        );
        for (const [index, p] of visible.entries()) {
          const y = p.top + p.y;
          assert.ok(
            y - p.h / 2 >= 0 &&
              y + p.h / 2 <= height &&
              p.x - p.w / 2 >= 0 &&
              p.x + p.w / 2 <= width,
          );
          assert.ok(p.segments.every((s) => s.width === 1 || s.height === 1));
          for (const q of visible.slice(index + 1)) {
            assert.ok(
              Math.abs(p.x - q.x) >= (p.w + q.w) / 2 ||
                Math.abs(y - q.y - q.top) >= (p.h + q.h) / 2,
            );
          }
        }
      }
    }
  }
});

test("destination and transfer stay attached to their route in both directions", () => {
  for (const mode of ["stairs", "lift"]) {
    for (const route of [
      routeBetweenFloors(1, "room:西6102", 2, "6214", mode),
      routeBetweenFloors(2, "room:6214", 1, "西6102", mode),
    ]) {
      const { tags } = paint(390, 350, { mode: "route", route, selected: route.room });
      assert.ok(tags.some((t) => t.text.includes(route.room.code)));
      assert.ok(tags.some((t) => t.text === route.transitions[0].name));
      assert.ok(tags.every((t) => t.y >= t.height / 2 && t.y <= 350 - t.height / 2));
    }
  }
});

test("the entire building opens in place and can reverse mid-flight without changing levels", () => {
  const camera = (mode) =>
    fitAtlas(390, 400, {
      mode,
      wing: "",
      floor: 2,
      offset: 0,
      zoom: 1,
      rotation: 0,
      panX: 0,
      panY: 0,
    });
  const whole = camera("whole"),
    split = camera("split"),
    solo = camera("floor");
  const frames = Array.from({ length: 21 }, (_, i) =>
    interpolateAtlas(whole, split, i / 20),
  );
  for (let i = 1; i < frames.length; i++) {
    const f = frames[i];
    assert.ok(f.gap > frames[i - 1].gap && f.facade < frames[i - 1].facade);
    assert.equal(f.level8, 1);
    assert.ok(Object.values(f).every(Number.isFinite));
  }
  const mid = frames[6];
  assert.deepEqual(interpolateAtlas(mid, whole, 0), mid);
  assert.deepEqual(interpolateAtlas(mid, whole, 1), whole);
  assert.ok(mid.angle > whole.angle && mid.angle < split.angle);
  const half = interpolateAtlas(split, solo, 0.28);
  assert.equal(half.level2, 1);
  assert.ok(half.level1 > 0 && half.level1 < 1);
  assert.equal(solo.level1, 0);
  assert.equal(solo.bottom - solo.gap, 200);
  assert.ok(solo.tilt < 1 && solo.angle > 0.8);
  const wrap = interpolateAtlas(
    { ...whole, angle: Math.PI * 2 + split.angle - 0.1 },
    split,
    0.5,
  );
  assert.ok(Math.abs(wrap.angle - 2 * Math.PI - split.angle) < 0.1);
});

test("named landmarks and both rows of doorplates stay on an oblique floor", () => {
  for (const [w, h] of [
    [320, 300],
    [375, 332],
    [390, 390],
    [430, 518],
    [500, 560],
  ]) {
    for (const floor of [1, 2]) {
      const overview = paint(w, h, { mode: "floor", floor });
      assert.equal(overview.plates.length, 0);
      const points = overview.tags;
      assert.ok(points.some((t) => t.text === "电梯" && t.action.point === "lift-start"));
      if (floor === 1) {
        for (const label of ["主入口", "心理咨询室", "学术报告厅", "算力中心", "卫生间"])
          assert.ok(points.some((t) => t.text === label));
      }
      for (const [i, p] of points.entries()) {
        assert.ok(
          p.x >= p.width / 2 &&
            p.x <= w - p.width / 2 &&
            p.y >= p.height / 2 &&
            p.y <= h - p.height / 2,
        );
        for (const q of points.slice(i + 1))
          assert.ok(
            Math.abs(p.x - q.x) >= (p.width + q.width) / 2 ||
              Math.abs(p.y - q.y) >= (p.height + q.height) / 2,
          );
      }
      const numbered = paint(w, h, { mode: "floor", floor, numbers: true });
      assert.deepEqual(
        numbered.plates.map((l) => l.id).sort(),
        floors[floor - 1].rooms.map((r) => r.id).sort(),
      );
      assert.ok(
        numbered.plates.every((p) =>
          p.segments.every((s) => s.width === 1 || s.height === 1),
        ),
      );
      const close = paint(w, h, { mode: "floor", floor, zoom: 1.5 });
      assert.ok(
        close.plates.some((p) => p.x > w / 2) && close.plates.some((p) => p.x < w / 2),
      );
    }
  }
});

test("a focused segment shows the correct transfer point in each direction", () => {
  for (const route of [
    routeBetweenFloors(1, "main-entry", 2, "6207", "lift"),
    routeBetweenFloors(2, "room:6207", 1, "西6102", "stairs"),
  ]) {
    for (const segment of route.segments) {
      const chart = paint(390, 296, {
        mode: "route",
        focusFloor: segment.floor,
        route,
        selected: route.room,
      });
      assert.equal(chart.tags.length, 2);
      assert.ok(chart.tags.some((t) => t.text === route.transitions[0].name));
      assert.ok(
        chart.tags.every(
          (t) =>
            t.anchor[0] >= 0 &&
            t.anchor[0] <= 390 &&
            t.anchor[1] >= 0 &&
            t.anchor[1] <= 296,
        ),
      );
      assert.ok(chart.targets.every((t) => t.action.floor === segment.floor));
    }
  }
});

test("the window faces open the stack and moving frames don't expose stale pins", () => {
  const spec = {
    mode: "whole",
    floor: 1,
    anchor: 1,
    offset: 0,
    rotation: 0,
    zoom: 1,
    panX: 0,
    panY: 0,
  };
  const whole = fitAtlas(402, 449, spec);
  const split = { ...spec, mode: "split" };
  const aim = fitAtlas(402, 399, split);
  const faces = paintAtlas(pen, 402, 449, spec, whole).targets.filter(
    (t) => t.polygon.length === 4 && t.action.split,
  );
  assert.ok(faces.length >= 8);
  const face = faces[faces.length - 1].polygon;
  const center = [0, 1].map((k) => face.reduce((sum, p) => sum + p[k], 0) / 4);
  assert.equal(hitAtlas(faces, ...center).split, true);
  for (const t of [0.1, 0.2, 0.55, 0.9]) {
    const pose = interpolateAtlas(whole, aim, t);
    const chart = paintAtlas(pen, 402, 399, { ...split, moving: true }, pose);
    assert.deepEqual([chart.tags, chart.plates, chart.targets], [[], [], []]);
  }
});

test("when changing floors the camera centres on the transfer without advancing the route", () => {
  for (const route of [
    routeBetweenFloors(1, "main-entry", 2, "6207", "lift"),
    routeBetweenFloors(2, "room:6207", 1, "西6102", "stairs"),
  ]) {
    const start = route.segments[0];
    const options = {
      mode: "route",
      focusFloor: start.floor,
      focusStep: "transfer",
      route,
      selected: route.room,
    };
    const chart = paint(375, 312, options);
    assert.deepEqual(
      chart.tags.map((t) => t.text),
      [route.transitions[0].name],
    );
    const [x, y] = chart.tags[0].anchor;
    assert.ok(Math.abs(x - 187.5) < 1 && Math.abs(y - 156) < 20);
    const resumed = paint(375, 312, { ...options, focusStep: "walk" });
    assert.equal(resumed.tags.length, 2);
    assert.ok(resumed.tags.some((t) => t.text === start.points[0].name.split("（")[0]));
  }
});

test("三至八楼概览随门牌资料更新，标签点开同一个房间", () => {
  for (const [floor, id, label] of [
    [3, "6316", "多功能报告厅"],
    [4, "西6414", "设备库房"],
    [4, "6419", "通用机房"],
    [4, "西6409", "学术研讨室"],
    [5, "西6502", "档案室"],
    [6, "6610", "西6610 工作室"],
    [7, "6713", "实验中心办公室"],
    [8, "6813", "信息安全工作室"],
  ]) {
    const { tags } = paint(390, 480, { mode: "floor", floor, anchor: floor });
    const labelAtRoom = tags.find((t) => t.action?.room === id);
    assert.equal(labelAtRoom?.text, label, id);
    assert.equal(labelAtRoom.action.floor, floor);
    assert.ok(!tags.some((t) => /东6316 教室|党员培训室|督导室/.test(t.text)));
  }
});
