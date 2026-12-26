import "./fixtures/member-storage.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { getFloor, floors, allRooms } from "../src/data/building.js";
import { routeBetweenFloors, routeToRoom, searchRooms } from "../src/services/routing.js";
import { readSession, saveSession } from "../src/services/session.js";
import { containsRoom } from "../src/services/floorGeometry.js";

test("房间用途独立于名称，可按已确认的用途查找", () => {
  const room = { ...getFloor(2).rooms[0], name: "第一会议室", purpose: "学生答辩" };
  const data = { rooms: [room] };
  assert.deepEqual(searchRooms("学生答辩", "all", data), [room]);
  assert.deepEqual(searchRooms("第一会议室", "all", data), [room]);
  room.purposeUncertain = true;
  assert.deepEqual(searchRooms("答辩", "all", data), []);
});

test("2F records the confirmed East 6214, report hall and side-facing reception entrance", () => {
  const data = getFloor(2);
  assert.equal(data.numberedRooms.length, 24);
  assert.equal(data.rooms.length, 28);
  assert.equal(allRooms.length, 162);
  assert.equal(data.rooms.find((r) => r.code === "东6214").area, 58.14);
  assert.equal(data.rooms.find((r) => r.code === "东6207").area, 158.4);
  assert.equal(data.rooms.find((r) => r.code === "东6209").doorSide, "west");
  assert.equal(searchRooms("东6214", "east", data).length, 1);
  assert.equal(searchRooms("报告厅", "all", data)[0].code, "东6207");
  assert.equal(routeToRoom("main-entry", "东6214", data), null);
  assert.equal(routeToRoom("central-stair-start", "东6214", getFloor(1)), null);
});
test("the hall staircase transfers at the marked platform edge in both directions", () => {
  const up = routeBetweenFloors(1, "main-entry", 2, "6214", "stairs");
  const down = routeBetweenFloors(2, "hall-east", 1, "6108", "stairs");
  assert.equal(up.transitions[0].id, "hall-stairs");
  assert.equal(down.transitions[0].id, "hall-stairs");
  const [approach, lower] = up.segments[0].points.slice(-2);
  const upper = up.segments[1].points[0];
  assert.equal(approach.id, "hall-stair-approach");
  assert.equal(lower.id, "hall-stair-start");
  assert.equal(upper.id, "hall-stair-start");
  assert.deepEqual([upper.x, upper.z], [-11, 7.5]);
  assert.deepEqual(down.segments[0].points.at(-1), upper);
  assert.deepEqual(down.segments[1].points[0], lower);
  const floor2 = getFloor(2);
  const platform = floor2.building.corridors.find((c) => c.id === "central-platform");
  const opening = floor2.facilities.find((facility) => facility.id === "hall-stair");
  assert.ok(containsRoom(platform, upper.x, upper.z));
  assert.ok(!containsRoom(opening, upper.x, upper.z));
});
test("every 2F room is reachable from each 2F landmark without crossing rooms or the central stair opening", () => {
  const data = getFloor(2);
  assert.equal(new Set(data.nodes.map((n) => n.id)).size, data.nodes.length);
  assert.equal(new Set(data.rooms.map((r) => r.id)).size, data.rooms.length);
  const inPassage = (x, z) =>
    data.building.corridors.some(
      (c) =>
        Math.abs(x - c.x) <= c.width / 2 + 0.01 &&
        Math.abs(z - c.z) <= c.depth / 2 + 0.01,
    );
  for (const start of data.startPoints)
    for (const room of data.rooms) {
      const route = routeToRoom(start.id, room.id, data);
      assert.ok(route, `${start.id} -> ${room.id} must be reachable`);
      assert.equal(
        route.points.at(-1).x,
        room.otherDoors?.find((d) => d.id === route.room.entranceId)?.doorX ?? room.doorX,
      );
      assert.equal(route.points.at(-1).z, room.doorZ);
      for (let i = 1; i < route.points.length; i++) {
        const a = route.points[i - 1],
          b = route.points[i];
        for (let t = 0; t <= 1; t += 0.05) {
          const x = a.x + (b.x - a.x) * t,
            z = a.z + (b.z - a.z) * t;
          assert.ok(
            inPassage(x, z),
            `${start.id} -> ${room.id} leaves a passage at ${x},${z}`,
          );
          for (const r of data.rooms)
            assert.ok(
              !containsRoom(r, x, z, 0.02),
              `Cuts through ${r.code} at ${x},${z}`,
            );
          for (const furniture of data.building.furniture)
            assert.ok(
              !containsRoom(furniture, x, z, 0.05),
              "Must avoid tables and water dispenser",
            );
          assert.ok(x < 64, "Must stay outside the locked east stair door");
          assert.ok(
            !(x > -21 && x < -8 && z > 9 && z < (x < -17.36 ? 14.65 : 13.45)),
            "Must walk around the central stair opening",
          );
        }
      }
    }
});
test("2F platform is walkable beside three tables, and the inset toilets remain separate before the locked stair door", () => {
  const data = getFloor(2),
    men = data.rooms.find((r) => r.id === "wc-east-men"),
    women = data.rooms.find((r) => r.id === "wc-east-women");
  const platform = data.building.corridors.find((c) => c.id === "central-platform");
  assert.ok(platform);
  const tables = data.building.furniture.filter((f) => f.kind === "table");
  assert.equal(tables.length, 3);
  assert.equal(new Set(tables.map((t) => t.z)).size, 1, "Tables line up east–west");
  assert.equal(new Set(tables.map((t) => t.x)).size, 3);
  for (const table of tables) {
    assert.ok(table.depth > table.width, "Each tabletop rotates by 90 degrees");
    assert.ok(
      Math.abs(table.x - platform.x) + table.width / 2 <= platform.width / 2 &&
        Math.abs(table.z - platform.z) + table.depth / 2 <= platform.depth / 2,
    );
  }
  const dispenser = data.building.furniture.find((f) => f.kind === "water-dispenser"),
    room6216 = data.rooms.find((r) => r.id === "西6216");
  assert.equal(dispenser.width, 2);
  assert.equal(dispenser.depth, 1);
  assert.ok(
    Math.abs(dispenser.z - dispenser.depth / 2 - (room6216.z + room6216.depth / 2)) <
      0.001,
    "Long back edge touches West 6216 wall",
  );
  assert.ok(
    dispenser.x - dispenser.width / 2 > room6216.doorX + 1.33 / 2,
    "Dispenser stays clear of the entire office door frame",
  );
  const outerEdge = room6216.x + room6216.width / 2;
  const bin = data.building.furniture.find((f) => f.kind === "bin");
  assert.ok(Math.abs(dispenser.x + dispenser.width / 2 - (bin.x - bin.width / 2)) < 1e-6);
  assert.equal(bin.x + bin.width / 2, outerEdge, "Bin meets the straight hall edge");
  for (const corridor of data.building.corridors.filter(
    (c) => Math.abs(c.z - dispenser.z) <= c.depth / 2 && c.x + c.width / 2 >= -2,
  )) {
    assert.equal(
      corridor.x + corridor.width / 2,
      outerEdge,
      "West corridor and hall must not protrude beside the dispenser",
    );
  }
  const gallery = data.building.corridors.find((c) => c.id === "gallery-east");
  assert.equal(gallery.width, 3.8);
  assert.ok(
    Math.abs(
      gallery.x + gallery.width / 2 - data.rooms.find((r) => r.id === "6209").doorX,
    ) < 0.001,
  );
  assert.equal(platform.depth, 4.2);
  assert.equal(data.rooms.find((r) => r.id === "6207").doorZ, 16.75);
  assert.ok(routeToRoom("central-platform-start", "6214", data));
  assert.ok(containsRoom(men, 58, 11));
  assert.ok(containsRoom(men, 62, 15));
  assert.ok(!containsRoom(men, women.x, women.z));
  assert.ok(containsRoom(women, women.x, women.z));
  assert.equal(men.doorZ, 9.2);
  assert.equal(women.doorZ, 9.2);
  assert.ok(men.x > 56 && women.x > 56);
  assert.equal(data.building.blockedDoors[0].locked, true);
  assert.equal(data.nodes.find((n) => n.id === "east-stair-start").kind, "junction");
});
test("switching floors invalidates an old start rather than moving it to an identically named landmark", () => {
  let saved = { roomId: "6107", startId: "lift-start" };
  globalThis.uni = {
    getStorageSync: () => saved,
    setStorageSync: (_, state) => {
      saved = state;
    },
  };
  try {
    assert.equal(readSession().floor, 1);
    assert.equal(saveSession({ floor: 2 }).startId, "");
    assert.equal(saved.roomId, "西6202");
    assert.equal(saveSession({ startId: "lift-start", roomId: "6214" }).floor, 2);
    assert.equal(readSession().roomId, "6214");
    assert.equal(saveSession({ floor: 1 }).startId, "");
    assert.equal(saved.roomId, "西6102");
    assert.equal(floors.length, 8);
  } finally {
    delete globalThis.uni;
  }
});
