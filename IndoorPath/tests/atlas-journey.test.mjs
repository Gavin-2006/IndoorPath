import "./fixtures/member-storage.mjs";
import { searchOrigins } from "../src/services/navigationOrigin.js";
import test from "node:test";
import assert from "node:assert/strict";
import { describeTrip, reviewTrip } from "../src/services/tripRecovery.js";
import {
  saveCurrentPosition,
  readSession,
  saveSession,
} from "../src/services/session.js";
import { nearbyToilets, nearbyAnswer } from "./fixtures/legacy/assistantKnowledge.js";
import { createAssistantHistory } from "../src/services/assistantHistory.js";
import {
  journeyRoute,
  readManualProgress,
  saveManualProgress,
  journeyKey,
} from "../src/services/navigationJourney.js";
import { placeChanges } from "../src/data/placeChanges.js";

const saved = {
  startFloor: 1,
  startId: "main-entry",
  floor: 2,
  roomId: "6207",
  destinationConfirmed: true,
  travelMode: "lift",
  position: { floor: 1, id: "main-entry" },
};
const trip = { ...saved, snapshot: describeTrip(saved) };
test("room releases distinguish renames, relocation, deletion, missing data, and rerouting", () => {
  assert.equal(reviewTrip(trip), null);
  assert.equal(
    reviewTrip({ ...trip, snapshot: { ...trip.snapshot, name: "旧名称" } }).kind,
    "updated",
  );
  assert.equal(
    reviewTrip({ ...trip, snapshot: { ...trip.snapshot, door: "old" } }).kind,
    "route",
  );
  assert.equal(
    reviewTrip({ ...trip, snapshot: { ...trip.snapshot, path: "different" } }).kind,
    "route",
  );
  assert.equal(reviewTrip({ ...trip, startId: "unlisted" }).kind, "origin");
  const old = { ...trip, roomId: "previous" };
  assert.equal(reviewTrip(old).kind, "check");
  const changes = [
    {
      revision: 1,
      from: "2:previous",
      kind: "updated",
      to: "2:second",
      note: "调整门牌",
    },
    { revision: 2, from: "2:second", kind: "moved", to: "2:6207", note: "报告厅迁址" },
  ];
  const moved = reviewTrip(old, changes);
  assert.equal(moved.kind, "moved");
  assert.equal(moved.room.id, "6207");
  assert.deepEqual(moved.notes, ["调整门牌", "报告厅迁址"]);
  assert.equal(
    reviewTrip(old, [...changes, { revision: 3, from: "2:6207", kind: "deleted" }]).kind,
    "deleted",
  );
  assert.equal(reviewTrip(trip), null);
});

test("a missing destination never silently navigates to the default room or clears a valid position", (t) => {
  const old = globalThis.uni;
  const storage = new Map();
  globalThis.uni = {
    getStorageSync: (key) => storage.get(key),
    setStorageSync: (key, val) => storage.set(key, val),
  };
  const key = "indoorpath-shuangli-session-v2";
  t.after(() => {
    globalThis.uni = old;
    placeChanges.pop();
  });
  storage.set(key, { ...trip, roomId: "old" });
  const pending = readSession();
  assert.equal(pending.recovery.kind, "check");
  assert.equal(pending.destinationConfirmed, false);
  assert.equal(journeyRoute(pending), null);
  assert.equal(pending.roomId, "old");
  assert.deepEqual(pending.position, saved.position);
  saveCurrentPosition(1, "hall-center");
  assert.equal(readSession().recovery.kind, "check");
  assert.equal(readSession().position.id, "hall-center");
  placeChanges.push({
    revision: 1,
    kind: "updated",
    from: "2:old",
    to: "2:6207",
    note: "门牌更新",
  });
  assert.equal(readSession().recovery.kind, "route");
  // With the original starting point and path, the same update keeps the step.
  storage.set(key, { ...trip, roomId: "old" });
  assert.equal(readSession().recovery.kind, "updated");
  const updated = readSession();
  saveManualProgress(updated, 2);
  const accepted = saveSession({
    floor: 2,
    roomId: "6207",
    destinationConfirmed: true,
    startFloor: 1,
    startId: updated.startId,
  });
  assert.equal(readManualProgress(accepted, journeyKey(updated)), 2);
  assert.equal(readSession().recovery, undefined);
  assert.equal(journeyRoute(readSession()).room.code, "东6207");
  assert.equal(storage.get(key).snapshot.revision, 1);
});

test("nearby results use the requested door before the current location and list its floor first", () => {
  const other = { position: { floor: 2, id: "hall-center" } };
  const answer = nearbyAnswer("离西 6102 最近的厕所", other);
  assert.match(answer.reply, /西6102门口/);
  assert.deepEqual(
    answer.rooms.slice(0, 4).map((r) => r.floor),
    [1, 1, 1, 1],
  );
  assert.deepEqual(
    Array.from(
      { length: 8 },
      (_, i) => answer.rooms.filter((r) => r.floor === i + 1).length,
    ),
    [4, 4, 4, 4, 4, 2, 2, 2],
  );
  assert.equal(answer.rooms[0].zone, "west");
  assert.equal(nearbyToilets("卫生间", other).rooms[0].floor, 2);
  assert.ok(nearbyToilets("离6102最近的厕所", other).needsOrigin);
  assert.ok(nearbyToilets("卫生间").needsOrigin);
  assert.equal(nearbyAnswer("报告厅在哪？", other), null);
});

test("clear assistant transcripts only, including the active thread", () => {
  const data = new Map([["keep", "unchanged"]]);
  const history = createAssistantHistory({
    setStorageSync: (k, v) => data.set(k, v),
    getStorageSync: (k) => data.get(k),
    removeStorageSync: (k) => data.delete(k),
  });
  history.save("a", [{ id: 1, question: "测试", rooms: [], candidateRooms: [] }], {
    activate: true,
  });
  assert.ok(history.read("a"));
  assert.ok(history.clear());
  assert.equal(history.resumeId(), null);
  assert.equal(history.read("a"), null);
  assert.deepEqual([...data], [["keep", "unchanged"]]);
});

test("origin lookup recognises floor names, doorways and toilets without changing the chosen floor", () => {
  const points = [
    { floor: 1, id: "room:西6102", label: "西6102门口" },
    { floor: 1, id: "main-entry", label: "主入口" },
    { floor: 1, id: "room:wc1", label: "西男厕门口", hint: "男卫生间" },
    { floor: 2, id: "room:wc2", label: "东女厕门口", hint: "女卫生间" },
  ];
  assert.deepEqual(searchOrigins(points, "我在二楼洗手间"), [points[3]]);
  assert.deepEqual(searchOrigins(points, "1F 西 6102 门口"), [points[0]]);
  assert.deepEqual(searchOrigins(points, "1楼厕所", 2), []);
  assert.deepEqual(searchOrigins(points, "八层"), []);
  assert.equal(searchOrigins(points, "")[0].id, "main-entry");
  assert.equal(points[0].id, "room:西6102");
});

test("回退后重新出现的房间可以确认，恢复行程不再提示已删除", () => {
  const changes = [
    { revision: 2, from: "2:6207", kind: "deleted", note: "已移除" },
    { revision: 3, from: "2:6207", to: "2:6207", kind: "updated", note: "报告厅已恢复" },
  ];
  const review = reviewTrip(trip, changes);
  assert.equal(review.kind, "updated");
  assert.equal(review.room.id, "6207");
  assert.deepEqual(review.notes, ["报告厅已恢复"]);
});
