import test from "node:test";
import assert from "node:assert/strict";
import { floors, getFloor } from "../src/data/building.js";
import { floorConnections } from "../src/data/floorConnections.js";
import { closedCars, separateLifts } from "../src/data/liftCars.js";
import { routeBetweenFloors } from "../src/services/routing.js";
import {
  effectiveRoam,
  destinations,
  roamFloor,
  doorway,
} from "../src/services/roamFloors.js";
import { journey } from "../src/scene/verticalPassage.js";
import { remainingBlocked, versionInfo } from "../src/services/passages.js";
import { passageMap, passageRows } from "../admin/passageMap.js";
const catalog = { floors, connections: floorConnections };
const targets = passageMap({ map: catalog, passages: [] });
const passage = (...ids) => ({
  ...versionInfo(),
  targets: Object.fromEntries([...targets].map(([key, t]) => [key, t.name])),
  closed: Object.fromEntries(ids.map((id) => ["connector:central-lift-" + id, "检修"])),
});
const route = (state, from = 1, to = 8) =>
  routeBetweenFloors(
    from,
    "lift-start",
    to,
    getFloor(to).defaultRoomId,
    "lift",
    floors,
    floorConnections,
    state,
  );
for (const [shut, open] of [
  ["b", "a"],
  ["a", "b"],
])
  test(
    shut.toUpperCase() + " 梯封闭后，地图、导航、自动试走和手动进梯使用同一部开放的电梯",
    () => {
      const state = passage(shut);
      const config = effectiveRoam({}, catalog, state.closed);
      const rows = passageRows(targets, state).filter((r) => r.kind === "lift");
      assert.equal(rows.length, 2);
      assert.equal(rows.find((r) => r.blocked).key, "connector:central-lift-" + shut);
      const current = route(passage(open));
      assert(remainingBlocked(current, { segmentIndex: 0, from: 0 }, state));
      for (const f of floors) {
        const n = f.building.floor;
        const { facilities } = roamFloor(n, config);
        const [a, b] = ["lift-a", "lift-b"].map((id) =>
          facilities.find((f) => f.id === id),
        );
        assert(a.z < b.z);
        assert.equal(a.liftClosed, shut === "a");
        assert.equal(b.liftClosed, shut === "b");
        assert.deepEqual(closedCars(catalog.connections, state.closed, n), [
          "lift-" + shut,
        ]);
        const dest = destinations("lift-" + open, n, config);
        assert.equal(dest.length, 7);
        assert.deepEqual(destinations("lift-" + shut, n, config), []);
        for (const to of dest) {
          const trip = route(state, n, to);
          assert.equal(trip.transitions[0].id, "central-lift-" + open);
          assert.equal(trip.segments[0].connector, trip.transitions[0].id);
          assert(trip.steps.join("").includes("中央电梯 " + open.toUpperCase()));
          assert(!remainingBlocked(trip, { segmentIndex: 0, from: 0 }, state));
          assert.equal(journey("lift-" + shut, n, to, config), null);
          for (const door of [a, b]) {
            const { side } = doorway(
              n,
              { x: n === 1 ? -8.8 : -1.2, z: door.z },
              Math.PI / 2,
              1,
            );
            const ride = journey("lift", n, to, config, side);
            if (door.liftClosed) assert.equal(ride, null);
            else {
              assert.equal(ride.car, door.id);
              assert.equal(Math.sign(ride.arrival.z), side);
            }
          }
        }
      }
    },
  );
test("双梯分别关闭和旧版整组封闭都不允许乘梯，恢复任意一部即可直达", () => {
  const state = passage("a", "b");
  for (const s of [state, { ...state, closed: { "connector:central-lifts": "维护" } }]) {
    assert.equal(route(s), null);
    const c = effectiveRoam({}, catalog, s.closed);
    assert.deepEqual(destinations("lift", 1, c), []);
    assert.deepEqual(closedCars(floorConnections, s.closed), ["lift-a", "lift-b"]);
  }
  const legacy = [
    {
      ...floorConnections.find((c) => c.kind === "lift"),
      id: "central-lifts",
      locked: true,
    },
  ];
  assert.deepEqual(
    separateLifts(legacy).map((c) => [c.id, c.locked]),
    [
      ["central-lift-a", true],
      ["central-lift-b", true],
    ],
  );
  assert.equal(route(passage()).transitions[0].id, "central-lift-a");
});
test("中途楼层停靠不同不可拼接两部电梯的站点", () => {
  const connections = floorConnections.map((c) =>
    c.kind !== "lift"
      ? c
      : { ...c, stops: c.stops.filter((s) => s.floor !== (c.id.endsWith("a") ? 1 : 8)) },
  );
  const c = effectiveRoam({}, { floors, connections });
  assert(!destinations("lift", 1, c).includes(8));
  assert(destinations("lift-a", 2, c).includes(8));
  assert(!destinations("lift-b", 2, c).includes(8));
});
