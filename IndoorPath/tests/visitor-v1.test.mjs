import "./fixtures/member-storage.mjs";
import test from "node:test";
import { searchRooms } from "../src/services/routing.js";
import assert from "node:assert/strict";
import { currentSnapshotId, buildingId } from "../src/data/catalogSnapshot.js";
import {
  status,
  statusHint,
  passagesVerified,
  markPassagesOffline,
  remainingBlocked,
  syncPassages,
  edgeKey,
} from "../src/services/passages.js";
import {
  manualSteps,
  journeyRoute,
  completeJourney,
  readCompletedJourney,
} from "../src/services/navigationJourney.js";
import { saveSession, readSession } from "../src/services/session.js";
import {
  routeCard,
  staleCard,
  prepareAssistantRequest,
} from "../src/services/guideRequest.js";
import { createAssistantHistory } from "../src/services/assistantHistory.js";
import { allRooms } from "../src/data/building.js";
const base = {
  buildingId,
  snapshotId: currentSnapshotId,
  passageRevision: 0,
  closed: {},
  targets: {},
};
const journey = {
  startFloor: 1,
  startId: "main-entry",
  floor: 2,
  roomId: "6207",
  destinationConfirmed: true,
  travelMode: "lift",
};
const turn = {
  meta: { ...base, route: { from: "1:@main-entry", to: "2:6207", mode: "lift" } },
};
const closure = {
  ...base,
  passageRevision: 1,
  closed: { "connector:central-lifts": "检修" },
};
const store = new Map();
test.beforeEach(() => {
  store.clear();
  status.value = base;
  globalThis.uni = {
    getStorageSync: (k) => store.get(k),
    setStorageSync: (k, v) => store.set(k, v),
  };
});
test.afterEach(() => {
  status.value = null;
  delete globalThis.uni;
});
test("问路卡、路线预览、分步导航共用往返路线，主入口可确认到达", () => {
  for (const [data, card] of [
    [journey, turn],
    [
      {
        ...journey,
        startFloor: 2,
        startId: "room:6207",
        floor: 1,
        roomId: "@main-entry",
      },
      { meta: { ...base, route: { from: "2:6207", to: "1:@main-entry", mode: "lift" } } },
    ],
  ]) {
    const saved = saveSession(data);
    const live = readSession();
    assert.equal(live.destinationConfirmed, true);
    assert.deepEqual(
      routeCard(card).steps,
      manualSteps(journeyRoute(live)).map((s) => s.summary),
    );
    assert.ok(completeJourney(saved));
    assert.equal(readCompletedJourney().roomId, data.roomId);
  }
  assert.equal(readSession().position.id, "main-entry");
});
test("封闭已走过的通道不中断，剩余路径封闭必须暂停", () => {
  const path = journeyRoute(journey);
  const steps = manualSteps(path);
  const crossing = steps.findIndex((s) => s.kind === "transfer");
  assert.ok(crossing >= 0);
  assert.equal(remainingBlocked(path, steps[crossing], closure), true);
  assert.equal(remainingBlocked(path, steps[crossing + 1], closure), false);
  const [a, b] = path.segments[0].points;
  assert.equal(
    remainingBlocked(path, steps[0], {
      ...base,
      closed: { [edgeKey(1, b.id, a.id)]: "检修" },
    }),
    true,
  );
  assert.equal(
    remainingBlocked(path, steps[0], { ...base, closed: { "floor:3": "检修" } }),
    false,
  );
  assert.equal(remainingBlocked(path, steps[0], { ...base, snapshotId: "other" }), true);
});
test("导航页面不在时已通过的电梯封闭，从已确认位置恢复且只完成原行程", () => {
  const saved = saveSession(journey);
  const steps = manualSteps(journeyRoute(saved));
  for (const step of steps.slice(0, 2)) saveSession({ position: step.position });
  status.value = closure;
  const active = readSession();
  assert.equal(active.destinationConfirmed, true);
  assert.equal(active.startFloor, 2);
  assert.equal(active.startId, "lift-start");
  assert.equal(journeyRoute(active).crossFloor, false);
  assert.equal(completeJourney({ ...saved, roomId: "6209" }), null);
  assert.ok(completeJourney(saved));
  assert.equal(completeJourney(saved), null);
});
test("离开导航页后前方的电梯关闭，不能自动完成", () => {
  const saved = saveSession(journey);
  saveSession({ position: manualSteps(journeyRoute(saved))[0].position });
  status.value = closure;
  assert.equal(readSession().recovery.kind, "route");
  assert.equal(completeJourney(saved), null);
});

test("断网立即取消可通行标记，旧请求迟到不能覆盖重连后的状态", async () => {
  await syncPassages("test", async () => base);
  let reject;
  const previous = syncPassages(
    "test",
    () =>
      new Promise((_, fail) => {
        reject = fail;
      }),
  );
  markPassagesOffline();
  assert.equal(passagesVerified.value, false);
  assert.match(statusHint.value, /上次核对/);
  assert.ok(await syncPassages("test", async () => closure));
  reject(Error("offline"));
  assert.equal(await previous, false);
  assert.equal(passagesVerified.value, true);
  assert.match(statusHint.value, /临时封闭/);
});

test("断网仍避开停用电梯，旧响应不覆盖限制，重连后恢复", async () => {
  await syncPassages("test", async () => closure);
  assert.equal(passagesVerified.value, true);
  assert.equal(journeyRoute(journey), null);
  assert.match(routeCard(turn).error, /电梯/);
  assert.equal(statusHint.value, "1 处临时封闭。");
  assert.ok(journeyRoute({ ...journey, travelMode: "stairs" }));
  assert.equal(
    await syncPassages("test", async () => {
      throw Error();
    }),
    false,
  );
  assert.match(statusHint.value, /上次核对/);
  assert.equal(passagesVerified.value, false);
  assert.equal(await syncPassages("test", async () => base), false);
  assert.equal(journeyRoute(journey), null);
  await syncPassages("test", async () => ({ ...base, passageRevision: 2 }));
  assert.equal(statusHint.value, "");
  assert.ok(journeyRoute(journey));
  assert.equal(journeyRoute(journey).passageRevision, 2);
});
test("未能缓存通行状态时仍使用线上封闭信息，写入恢复后撤掉提示", async () => {
  const save = uni.setStorageSync;
  uni.setStorageSync = () => {
    throw Error("quota");
  };
  assert.ok(await syncPassages("test", async () => closure));
  assert.equal(journeyRoute(journey), null);
  assert.match(statusHint.value, /临时封闭.*未能保存/);
  uni.setStorageSync = save;
  assert.ok(await syncPassages("test", async () => closure));
  assert.equal(statusHint.value, "1 处临时封闭。");
});
test("旧地图上的新卡片无法导航，冷启动后按楼层和地点 ID 核对", () => {
  const newer = {
    ...turn,
    meta: { ...turn.meta, snapshotId: "new" },
    id: 1,
    phase: "done",
    question: "去报告厅",
    rooms: [
      { floor: 2, id: "6207", name: "旧名称" },
      { floor: 2, id: "gone" },
    ],
    candidateRooms: [],
  };
  assert.equal(staleCard(newer), true);
  assert.equal(routeCard(newer), null);
  const history = createAssistantHistory(uni);
  history.save("abc", [newer]);
  const restored = history.read("abc").turns[0];
  assert.equal(staleCard(restored), true);
  assert.equal(restored.rooms.length, 1);
  assert.equal(
    restored.rooms[0].name,
    allRooms.find((r) => r.floor === 2 && r.id === "6207").name,
  );
});
test("只上传必要上下文，不上传设备定位和前端预设答案", () => {
  const req = prepareAssistantRequest({ question: "那西区呢", effort: "high" }, [], [], {
    position: { id: "main-entry" },
  });
  assert.equal(req.payload.snapshotId, currentSnapshotId);
  assert.equal(req.payload.buildingId, buildingId);
  assert.equal(req.payload.passageRevision, 0);
  assert.equal(req.payload.context.note, undefined);
  assert.ok(!JSON.stringify(req.payload).includes("main-entry"));
});

test("房间别名仅匹配当前楼宇的同版目录", () => {
  status.value = { ...base, aliases: { "2:6207": ["大讲堂"] } };
  assert.deepEqual(
    searchRooms("大讲堂", "all", { rooms: allRooms }).map((r) => r.code),
    ["东6207"],
  );
  status.value = { ...status.value, snapshotId: "older" };
  assert.deepEqual(searchRooms("大讲堂", "all", { rooms: allRooms }), []);
});
