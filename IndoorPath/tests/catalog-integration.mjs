// Run manually against the local Spring + MySQL eight-floor survey, or through the H5 proxy.
import assert from "node:assert/strict";
import { floors } from "../src/data/building.js";
import { decodeSnapshot } from "../src/data/catalogSnapshot.js";
import { routeBetweenFloors } from "../src/services/routing.js";

const base =
  (process.argv[2] || "http://127.0.0.1:26122") + "/api/indoorpath/v1/public/buildings";
const get = async (path, status = 200) => {
  const response = await fetch(base + path, { signal: AbortSignal.timeout(8000) });
  const result = await response.json();
  assert.equal(response.status, status, path);
  assert.equal(result.requestId, response.headers.get("x-request-id"));
  return result.data;
};
const building = "/shuangli";
assert.ok((await get("")).some((b) => b.id === "shuangli"));
const info = await get(building + "/manifest");
// A publication with edited fixtures gets a new ID. Pin the comparison to
// the map we just read and still compare every route to the bundled survey.
const snapshotId = encodeURIComponent(info.building.snapshotId);
const data = decodeSnapshot(await get(building + "/snapshot?snapshotId=" + snapshotId));
assert.deepEqual(info, data.manifest);
await get(building + "/snapshot?snapshotId=unknown", 409);
const roomCodes = (await get(building + "/rooms?q=6102")).map((r) => r.code);
assert.deepEqual(roomCodes.sort(), ["东6102", "西6102"].sort());
for (const term of ["东6107", "107", "东107", "学术报告厅"]) {
  const result = await get(building + "/rooms?floor=1&q=" + encodeURIComponent(term));
  assert.deepEqual(
    result.map((r) => [r.id, r.plateCode, r.name]),
    [["6107", "107", "学术报告厅"]],
  );
}
assert.equal(
  (await get(building + "/floors/1/rooms/" + encodeURIComponent("西6102"))).name,
  "心理咨询室",
);
await get(building + "/floors/3/rooms/6207", 404);
assert.equal((await get(building + "/floors/8/rooms/6819")).code, "东6819");
assert.equal((await get(building + "/floors/7/rooms/6710")).code, "东6710");
assert.equal((await get(building + "/floors/7/rooms/6713")).name, "实验中心办公室");
await get(building + "/floors/7/rooms/6716", 404);
const seventh = data.floors.find((f) => f.building.floor === 7);
assert.deepEqual(
  seventh.rooms.find((r) => r.id === "6710").otherDoors.map((d) => [d.id, !!d.marked]),
  [
    ["6710-2", true],
    ["6710-3", false],
  ],
);
assert.equal(data.floors.length, 8);
const room = await get(
  building + "/rooms?floor=2&zone=east&q=" + encodeURIComponent("报告厅"),
);
assert.deepEqual(
  room.map((r) => r.code),
  ["东6207"],
);
// A matching graph alone can hide stale room names or a misidentified extra door.
for (const plan of floors) {
  const remote = data.floors.find((f) => f.building.floor === plan.building.floor);
  const inventory = (f) =>
    f.rooms.map((r) => [
      r.id,
      r.code,
      r.plateCode,
      r.name,
      r.verified,
      r.source,
      r.doorX,
      r.doorZ,
      r.anchor,
      r.otherDoors ?? [],
    ]);
  assert.deepEqual(inventory(remote), inventory(plan));
}
const archives = await get(building + "/rooms?floor=5&q=" + encodeURIComponent("档案室"));
assert.deepEqual(archives.map((r) => r.code).sort(), ["西6502", "西6504"]);
let archivesChecked = 0;
let count = 0;
for (const src of floors) {
  const starts = [
    ...src.startPoints.map((p) => p.id),
    ...src.rooms.map((p) => "room:" + p.id),
  ];
  for (const start of starts)
    for (const dest of floors)
      for (const room of dest.rooms)
        for (const mode of src === dest ? ["stairs"] : ["stairs", "lift"]) {
          const args = [src.building.floor, start, room.floor, room.id, mode];
          const offline = routeBetweenFloors(...args),
            online = routeBetweenFloors(...args, data.floors, data.connections);
          assert.deepEqual(online.steps, offline.steps);
          const ids = (r) => r.segments.map((s) => s.points.map((p) => p.id));
          assert.deepEqual(ids(online), ids(offline));
          if (room.id === "西6502" || room.id === "西6504") {
            const last = online.segments.at(-1).points.at(-1);
            assert.deepEqual(
              [last.x, last.z],
              [room.id === "西6502" ? -53 : -38.5, -9.7],
            );
            archivesChecked++;
          }
          count++;
        }
}
assert.ok(archivesChecked > 0);
console.log("楼宇、地点、版本和路线比对通过", count, "其中档案室路线", archivesChecked);
