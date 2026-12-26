import assert from "node:assert/strict";
import test from "node:test";
import { floors, getFloor } from "../src/data/building.js";
import { manualSteps, overviewDirections } from "../src/services/navigationJourney.js";
import { routeBetweenFloors } from "../src/services/routing.js";
import { getOrigin } from "../src/services/navigationOrigin.js";
import { prepareAssistantRequest } from "./fixtures/legacy/assistantRequest.js";
import { paintAtlas } from "../src/scene/buildingAtlas.js";

const fromLobby = () => routeBetweenFloors(2, "hall-report", 2, "wc-east-men");

test("报告厅前厅到东男厕在东区走廊口右转，经过的房间按实际顺序出现", () => {
  const route = fromLobby();
  const steps = manualSteps(route);
  const [a, b] = steps;
  assert.deepEqual(
    steps.map((s) => s.kind),
    ["turn", "destination"],
  );
  assert.equal(a.to, b.from);
  assert.equal(a.position.id, "hall-east");
  assert.match(a.copy, /东6209接待室/);
  assert.match(b.title, /右转.*东区走廊/);
  assert.match(b.copy, /东6213学习指导室.*东6214.*男卫生间在右手边/);
  assert.match(overviewDirections(steps), /东6209.*东区走廊口右转.*东6214.*右手边/);
  assert.doesNotMatch(route.steps.join(""), /东端楼梯|女厕/);
  for (const prefix of ["报告厅前厅", "二楼报告厅前厅"]) {
    const { payload } = prepareAssistantRequest(
      { question: `从${prefix}去东男厕怎么走？` },
      [],
    );
    assert.deepEqual(payload.context.matches, ["2:wc-east-men"]);
    assert.match(payload.context.note, /东6209.*东区走廊口右转.*东6213.*东6214.*右手边/);
  }
});

test("方向随来路变化。走回报告厅时在同一路口左转，反方向走时终点换边", () => {
  const back = manualSteps(routeBetweenFloors(2, "room:wc-east-men", 2, "6207"));
  assert.equal(back[0].position.id, "hall-east");
  assert.equal(back[1].turn, "左");
  assert.match(back[1].copy, /东6209.*东6207/);
  const east = manualSteps(routeBetweenFloors(2, "room:6210", 2, "6213"));
  const west = manualSteps(routeBetweenFloors(2, "room:6214", 2, "6213"));
  assert.match(east.at(-1).copy, /右手边/);
  assert.match(west.at(-1).copy, /左手边/);
  assert.doesNotMatch(west.at(-1).copy, /东6210/);
});

test("跨区要在门厅两侧分别转弯。已在电梯厅时不重复确认电梯口", () => {
  const across = manualSteps(routeBetweenFloors(1, "room:西6104", 1, "6108"));
  assert.deepEqual(
    across.map((s) => s.position?.id),
    ["hall-west", "hall-east", undefined],
  );
  assert.deepEqual(
    across.map((s) => s.turn),
    ["左", "右", "左"],
  );
  assert.match(across[1].copy, /中央门厅/);
  const lift = manualSteps(routeBetweenFloors(1, "lift-start", 2, "6207", "lift"));
  assert.equal(lift[0].kind, "transfer");
  assert.deepEqual(lift[0].position, { floor: 2, id: "lift-start" });
  const same = manualSteps(routeBetweenFloors(2, "room:6213", 2, "6213"));
  assert.equal(same.length, 1);
  assert.match(same[0].title, /已在东6213/);
  assert.equal(same[0].from, same[0].to);
});

test("步行地图只标当前路段的两个端点，地标与全程的转弯提示不互相遮挡", () => {
  const route = fromLobby();
  const context = new Proxy({}, { get: () => () => {} });
  for (const width of [320, 375, 390, 430]) {
    const paint = (leg, kind) =>
      paintAtlas(context, width, 320, {
        mode: "route",
        route,
        selected: route.room,
        focusFloor: leg < 0 ? 0 : 2,
        focusStep: kind,
        focusLeg: leg,
        zoom: 1,
        rotation: 0,
        panX: 0,
        panY: 0,
        offset: 0,
      }).tags;
    const first = paint(0, "turn");
    const second = paint(1, "destination");
    const all = paint(-1, "");
    assert.deepEqual(
      first.filter((t) => t.large).map((t) => t.text),
      ["报告厅前厅", "东区走廊口 · 右转"],
    );
    assert.deepEqual(
      second.filter((t) => t.large).map((t) => t.text),
      ["东区走廊口", "2F · 东男厕"],
    );
    assert.ok(first.some((t) => t.text === "东6209"));
    assert.ok(second.some((t) => t.text === "东6214"));
    assert.ok(all.some((t) => t.text === "右转"));
    for (const tags of [all, first, second])
      for (const [i, t] of tags.entries()) {
        assert.ok(t.x >= t.width / 2 && t.x <= width - t.width / 2);
        for (const other of tags.slice(i + 1)) {
          assert.ok(
            Math.abs(t.x - other.x) >= (t.width + other.width) / 2 ||
              Math.abs(t.y - other.y) >= (t.height + other.height) / 2,
            t.text + " " + other.text,
          );
        }
      }
  }
});

test("一至八楼所有起点和门口的指引覆盖原路网，所有确认点都能保存为当前位置", () => {
  for (const source of floors) {
    const starts = [
      ...source.startPoints.map((p) => p.id),
      ...source.rooms.map((r) => "room:" + r.id),
    ];
    for (const from of starts)
      for (const dest of floors)
        for (const room of dest.rooms) {
          for (const mode of source === dest ? ["stairs"] : ["stairs", "lift"]) {
            const route = routeBetweenFloors(
              source.building.floor,
              from,
              room.floor,
              room.id,
              mode,
            );
            if (room.name === "无用途") {
              assert.equal(route, null);
              continue;
            }
            const steps = manualSteps(route);
            assert.equal(steps.at(-1).kind, "destination");
            assert.equal(new Set(steps.map((s) => s.id)).size, steps.length);
            assert.equal(
              steps.filter((s) => s.kind === "transfer").length,
              route.transitions.length,
            );
            assert.doesNotMatch(
              overviewDirections(steps),
              /undefined|null|NaN|[0-9]米|[0-9]分钟|东端楼梯/,
            );
            for (const seg of route.segments) {
              let cursor = 0;
              for (const s of seg.directions) {
                assert.ok(s.title && s.copy && s.action && s.summary);
                assert.equal(s.floor, seg.floor);
                if (s.kind !== "destination")
                  assert.ok(getOrigin(getFloor(s.position.floor), s.position.id));
                if (s.kind === "transfer") continue;
                assert.equal(s.from, cursor);
                assert.ok(s.to >= s.from && s.to < seg.points.length);
                if (s.kind === "turn") assert.equal(seg.points[s.to].id, s.position.id);
                for (const m of s.markers) {
                  assert.ok(m.index > s.from && m.index < s.to);
                  assert.ok(
                    getFloor(s.floor).rooms.some(
                      (r) => r.anchor === seg.points[m.index].id && r.code === m.text,
                    ),
                  );
                }
                cursor = s.to;
              }
              if (source !== dest || from !== "room:" + room.id)
                assert.equal(cursor, seg.points.length - 1);
            }
          }
        }
  }
});
