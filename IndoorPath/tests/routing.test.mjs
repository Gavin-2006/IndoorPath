import test from "node:test";
import assert from "node:assert/strict";
import { findPath, routeToRoom, searchRooms } from "../src/services/routing.js";
import { passageSlabs } from "../src/services/walkSpace.js";
import { normalizeBssid, matchAccessPoint } from "../src/services/wifi.js";
import {
  building,
  facilities,
  nodes,
  edges,
  rooms,
  startPoints,
  numberedRooms,
} from "../src/data/building.js";

test("every modeled room is reachable from both entrances, ending at its door", () => {
  for (const { id: start } of startPoints) {
    for (const room of rooms) {
      const route = routeToRoom(start, room.id);
      assert.ok(route);
      assert.equal(route.points[0].id, start);
      assert.equal(route.points.at(-1).x, room.doorX);
      assert.equal(route.points.at(-1).z, room.doorZ);
      for (let i = 1; i < route.points.length - 1; i++) {
        const a = route.points[i - 1].id,
          b = route.points[i].id;
        assert.ok(
          edges.some(([x, y]) => (x === a && y === b) || (x === b && y === a)),
          `Invalid hop ${a} → ${b}`,
        );
      }
    }
  }
});
test("cross-zone routes pass through the central hall, and closing the hall disconnects the two wings", () => {
  const cross = routeToRoom("east-entry", "西6102");
  assert.equal(cross.crossZone, true);
  assert.ok(cross.points.some((p) => p.id === "hall-center"));
  assert.equal(routeToRoom("west-entry", "西6102").crossZone, false);
  assert.equal(
    findPath("east-entry", "西6102-approach", nodes, edges, [
      ["hall-center", "hall-west"],
    ]),
    null,
  );
});
test("the reconstructed plan has 29 original room numbers, four toilets, and routes stay inside modeled passages", () => {
  assert.equal(numberedRooms.length, 29);
  assert.equal(rooms.length, 33);
  assert.equal(new Set(nodes.map((n) => n.id)).size, nodes.length);
  assert.equal(new Set(rooms.map((r) => r.id)).size, rooms.length);
  const slabs = passageSlabs({ building, facilities, rooms });
  assert.equal(slabs.length - building.corridors.length, 9);
  for (const threshold of slabs.slice(building.corridors.length)) {
    assert.equal(threshold.width, 1);
    assert.ok(Math.abs(threshold.depth - 0.2) < 1e-6);
    assert.ok(Math.abs(threshold.z + 6.4) < 1e-6);
  }
  const inPassage = (x, z) =>
    slabs.some(
      (c) =>
        Math.abs(x - c.x) <= c.width / 2 + 0.01 &&
        Math.abs(z - c.z) <= c.depth / 2 + 0.01,
    );
  for (const { id: start } of startPoints)
    for (const room of rooms) {
      const route = routeToRoom(start, room.id);
      for (let i = 1; i < route.points.length; i++) {
        const a = route.points[i - 1],
          b = route.points[i];
        for (let t = 0; t <= 1; t += 0.05) {
          const x = a.x + (b.x - a.x) * t,
            z = a.z + (b.z - a.z) * t;
          assert.ok(
            inPassage(x, z),
            `${start} → ${room.code} leaves the passage at ${x},${z}`,
          );
          for (const r of rooms)
            assert.ok(
              !(
                Math.abs(x - r.x) < r.width / 2 - 0.02 &&
                Math.abs(z - r.z) < r.depth / 2 - 0.02
              ),
              `Route cuts through ${r.code}`,
            );
        }
      }
    }
});
test("east toilets sit beyond East 6113, with the men’s room nearer, and have routes to their own doors", () => {
  const room = rooms.find((r) => r.id === "6113");
  const men = rooms.find((r) => r.id === "wc-east-men");
  const women = rooms.find((r) => r.id === "wc-east-women");
  assert.ok(Math.abs(men.x - men.width / 2 - (room.x + room.width / 2)) < 0.001);
  assert.equal(women.x - women.width / 2, men.x + men.width / 2);
  assert.equal(men.z, room.z);
  assert.equal(women.z, room.z);
  assert.equal(searchRooms("卫生间", "east").length, 2);
  for (const toilet of [men, women]) {
    const route = routeToRoom("main-entry", toilet.id);
    assert.equal(route.points.at(-1).z, toilet.doorZ);
    assert.ok(route.steps.some((s) => s.includes("东6113")));
    assert.ok(route.steps.every((s) => !s.includes("西端楼梯")));
  }
});
test("shortest-path search chooses a shorter multi-edge path instead of an expensive detour", () => {
  const vertices = [
    { id: "a", x: 0, z: 0 },
    { id: "b", x: 1, z: 0 },
    { id: "c", x: 2, z: 0 },
    { id: "d", x: 1, z: 10 },
  ];
  assert.deepEqual(
    findPath("a", "c", vertices, [
      ["a", "d"],
      ["d", "c"],
      ["a", "b"],
      ["b", "c"],
    ]).map((p) => p.id),
    ["a", "b", "c"],
  );
});
test("invalid locations and isolated nodes never produce an invented route", () => {
  assert.equal(routeToRoom("missing", "西6101"), null);
  assert.equal(routeToRoom("east-entry", "missing"), null);
  assert.deepEqual(
    findPath("hall-center", "hall-center").map((p) => p.id),
    ["hall-center"],
  );
  assert.equal(findPath("east-entry", "west-entry", nodes, []), null);
});
test("room search accepts case-insensitive codes, Chinese names and zone filters", () => {
  assert.equal(searchRooms(" 西6102 ")[0].id, "西6102");
  assert.equal(searchRooms("元宇宙")[0].id, "6108");
  assert.equal(searchRooms("学生算法中心").length, 0);
  assert.equal(searchRooms("西6102", "east").length, 0);
  assert.equal(searchRooms("不存在的房间").length, 0);
  assert.equal(searchRooms("东6108")[0].code, "东6108");
  assert.equal(routeToRoom("main-entry", "东6108").room.id, "6108");
  assert.ok(
    numberedRooms.every((r) => r.code.startsWith(r.zone === "east" ? "东" : "西")),
  );
});
test("BSSID mapping normalizes identifiers but refuses malformed and unknown APs", () => {
  assert.equal(normalizeBssid("A:B:0C:0D:EF:01"), "0a:0b:0c:0d:ef:01");
  assert.equal(normalizeBssid("not-a-bssid"), "");
  assert.equal(matchAccessPoint("aa:bb:cc:dd:ee:ff"), null);
  const ap = { label: "test fixture", bssids: ["0a:0b:0c:0d:ef:01"] };
  assert.equal(matchAccessPoint("A:B:C:D:EF:1", [ap]), ap);
  assert.equal(matchAccessPoint("", [ap]), null);
});
