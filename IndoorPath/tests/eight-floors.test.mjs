import assert from "node:assert/strict";
import test from "node:test";
import { versionInfo } from "../src/services/passages.js";
import { floors, getFloor } from "../src/data/building.js";
import { floorConnections } from "../src/data/floorConnections.js";
import { studyFloors } from "../src/data/atlasLevels.js";
import { allowedStop } from "../src/data/navigationRestrictions.js";
import { routeBetweenFloors as route, findPath } from "../src/services/routing.js";
import { createWalkSpace } from "../src/services/walkSpace.js";
import { buildRouteMotion } from "../src/services/mapMotion.js";
import { manualSteps, overviewDirections } from "../src/services/navigationJourney.js";
import {
  destinations,
  doorway,
  levels,
  roamFloor,
  stops,
  arrival,
} from "../src/services/roamFloors.js";
import { canConnect } from "../admin/mapForms.js";

test("八层实拍楼图都进入目录，路网和每扇门的最后一段都能走到", () => {
  assert.deepEqual(studyFloors, []);
  assert.deepEqual(
    floors.map((f) => f.rooms.length),
    [33, 28, 22, 25, 22, 12, 10, 10],
  );
  for (const f of floors) {
    const n = f.building.floor,
      space = createWalkSpace(roamFloor(n));
    const nodes = new Map(f.nodes.map((v) => [v.id, v]));
    for (const p of f.nodes) assert.ok(space.canStand(p.x, p.z), n + ":" + p.id);
    for (const [a, b] of f.edges) {
      const path = buildRouteMotion([nodes.get(a), nodes.get(b)]);
      for (const v of path.segments)
        for (let i = 0; i <= v.size; i += 0.1)
          assert.ok(
            space.canStand(v.x + i * v.dx, v.z + i * v.dz),
            n + ":" + a + "→" + b,
          );
    }
    for (const r of f.rooms)
      for (const door of [r, ...(r.otherDoors || [])]) {
        const path = findPath(f.defaultStartId, door.anchor, f.nodes, f.edges);
        assert.ok(path, door.id);
        const p = path.at(-1),
          dx = p.x - door.doorX,
          dz = p.z - door.doorZ;
        for (let i = 0.05; i <= 1; i += 0.05) {
          if (i * Math.hypot(dx, dz) > 0.4)
            assert.ok(space.canStand(door.doorX + dx * i, door.doorZ + dz * i), door.id);
        }
      }
  }
});

test("各楼层往返时电梯直达，楼梯逐层走，每次换层都与实景对应", () => {
  const names = {
    "central-lift-a": "lift-a",
    "central-lift-b": "lift-b",
    "central-stairs": "central",
    "west-stairs": "west",
    "hall-stairs": "hall",
  };
  for (const a of levels)
    for (const b of levels)
      if (a !== b)
        for (const kind of ["stairs", "lift"]) {
          const trip = route(a, "hall-center", b, getFloor(b).defaultRoomId, kind);
          const count = kind === "lift" ? 1 : Math.abs(b - a);
          assert.equal(trip.transitions.length, count);
          assert.equal(trip.segments.length, count + 1);
          for (const [i, t] of trip.transitions.entries()) {
            assert.equal(t.fromFloor, trip.segments[i].floor);
            assert.equal(t.toFloor, trip.segments[i + 1].floor);
            assert.ok(destinations(names[t.id], t.fromFloor).includes(t.toFloor));
            assert.equal(t.kind, kind);
            if (kind === "stairs")
              assert.equal(t.toFloor - t.fromFloor, Math.sign(b - a));
          }
        }
  const path = route(1, "main-entry", 8, "6819");
  assert.deepEqual(
    path.transitions.map((t) => t.id),
    ["hall-stairs", ...Array(6).fill("central-stairs")],
  );
  const overview = overviewDirections(manualSteps(path));
  assert.match(overview, /弧形楼梯上到2楼.*中部楼梯上到8楼/);
  assert.equal(overview.match(/中部楼梯/g).length, 1);
});

test("五楼西梯到顶，六楼不能通过重命名或混接中部楼梯延长西梯", () => {
  const a = { floor: 5, nodeId: "west-stair-start" },
    b = { floor: 6, nodeId: "central-stair-start" };
  const mixed = { kind: "stairs", id: "other", stops: [a, b], weight: 1 };
  assert.ok(!canConnect({ connections: [] }, "stairs", a, b));
  assert.ok(!allowedStop(mixed, a));
  assert.ok(!allowedStop({ id: "west-stairs" }, b));
  assert.ok(!allowedStop({ id: "other" }, { ...a, floor: 6 }));
  assert.equal(route(5, a.nodeId, 6, "西6624", "stairs", floors, [mixed]), null);
  assert.deepEqual(
    route(5, a.nodeId, 6, "西6624").transitions.map((t) => t.id),
    ["central-stairs"],
  );
  assert.equal(route(4, a.nodeId, 5, "西6501").transitions[0].id, "west-stairs");
  assert.equal(doorway(5, { x: -60, z: -11.74 }, -Math.PI / 2, 1), null);
  assert.equal(doorway(5, { x: -60, z: -14.26 }, -Math.PI / 2, 1).to, 4);
});

test("封闭中间楼层后，楼梯不能跳层，其他楼层的电梯和楼梯继续通行", () => {
  const passage = { ...versionInfo(), closed: { "floor:5": "检修" }, targets: {} };
  const go = (a, b, mode) =>
    route(
      a,
      "lift-start",
      b,
      getFloor(b).defaultRoomId,
      mode,
      floors,
      floorConnections,
      passage,
    );
  assert.equal(go(4, 6, "stairs"), null);
  assert.equal(go(4, 6, "lift").transitions.length, 1);
  assert.equal(go(2, 4, "stairs").transitions.length, 2);
  assert.equal(go(8, 6, "stairs").transitions.length, 2);
  assert.equal(go(3, 5, "lift"), null);
});

test("推杆靠近楼梯和电梯可直接进入，横向经过和原地转身都不会触发", () => {
  for (const n of levels) {
    const space = createWalkSpace(roamFloor(n));
    for (const stop of stops(n)) {
      const options = destinations(stop.id, n);
      const approaches =
        stop.id === "lift" ? [-1, 1] : options.map((to) => Math.sign(to - n));
      for (const side of approaches) {
        const p = { ...arrival(n, stop.id, side) };
        if (["west", "central"].includes(stop.id))
          p.z = (stop.id === "west" ? -13 : 0) + side * 1.26;
        const yaw = stop.yaw + Math.PI;
        assert.ok(space.canStand(p.x, p.z));
        let entry = null;
        for (let i = 0; i < 24 && !entry; i++) {
          space.move(p, yaw, 0, 1, 0.12);
          entry = doorway(n, p, yaw, 1);
        }
        assert.equal(entry?.id, stop.id, n + "F " + stop.id);
        if (stop.id === "lift") assert.equal(entry.side, side);
        else assert.equal(entry.to, n + side);
        assert.equal(doorway(n, p, yaw, 0), null);
        assert.equal(doorway(n, p, yaw + Math.PI / 2, 1), null);
      }
    }
  }
});

test("八楼按实拍选择较近的有牌出入口，副门不新增房间，移除消防图误标", () => {
  const far = route(8, "east-end", 8, "6819");
  const near = route(8, "lift-start", 8, "6819");
  assert.equal(far.room.entranceId, "6819-2");
  assert.equal(far.room.id, near.room.id);
  assert.equal(far.room.doorX, 38.5);
  assert.equal(near.room.doorX, 28);
  assert.doesNotMatch(far.steps.at(-1), /无牌侧门/);
  for (const removed of ["6814", "6815"])
    assert.equal(route(8, "east-end", 8, removed), null);
  for (const [id, x] of [
    ["6818", 56],
    ["6821", 56],
    ["6816", 38.5],
    ["6817", 20.5],
  ]) {
    const end = route(8, "east-end", 8, id);
    assert.equal(end.room.doorX, x);
    assert.equal(end.room.code, "东" + id);
    assert.equal(end.room.entranceId, id + "-2");
  }
  assert.equal(getFloor(8).rooms.filter((r) => r.code === "东6819").length, 1);
});
