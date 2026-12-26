import { memberContext } from "./fixtures/member-storage.mjs";
import { roomLabel } from "../src/services/roomLabel.js";
import {
  destinationFor,
  zones,
  building as siteBuilding,
  buildingLabel,
} from "../src/data/building.js";
import { scopedKey } from "../src/data/catalogSnapshot.js";
import {
  canStartNavigation,
  mapOutdated,
  passageHint,
  remainingBlocked,
  syncPassages,
  statusHint,
  status as passageStatus,
} from "../src/services/passages.js";
import * as catalogSync from "../src/services/catalogSync.js";
import test from "node:test";
import * as interaction from "../src/services/interaction.js";
import * as mapMotion from "../src/services/mapMotion.js";
import { createSheetMotion } from "../src/services/sheetMotion.js";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parse } from "@vue/compiler-sfc";
import { ref, computed, reactive, watch, nextTick } from "vue";
import * as journey from "../src/services/navigationJourney.js";
import { allRooms, floorOptions, getFloor } from "../src/data/building.js";
import { getOrigin } from "../src/services/navigationOrigin.js";
import { confirmDestination } from "../src/services/navigationConfirmation.js";
import { searchRooms } from "../src/services/routing.js";
import {
  readSession,
  saveSession,
  saveCurrentPosition,
} from "../src/services/session.js";

function environment(saved = {}) {
  const storage = new Map([
    [
      "indoorpath-shuangli-session-v2",
      {
        floor: 2,
        roomId: "6207",
        startFloor: 1,
        startId: "main-entry",
        travelMode: "stairs",
        destinationConfirmed: true,
        ...saved,
      },
    ],
  ]);
  const navigation = [],
    toasts = [];
  globalThis.uni = {
    getStorageSync: (key) => storage.get(key),
    setStorageSync: (key, value) => storage.set(key, structuredClone(value)),
    showToast: (o) => toasts.push(o.title),
    navigateTo: (o) => navigation.push(o.url),
    redirectTo: (o) => navigation.push(o.url),
    reLaunch: (o) => navigation.push(o.url),
    navigateBack() {},
  };
  return { storage, navigation, toasts };
}
function mount(page, extra = {}) {
  const callbacks = { load: [], show: [], hide: [], unload: [] },
    stops = [];
  const context = {
    ...catalogSync,
    ...memberContext,
    useInteraction: interaction.useInteraction,
    interactionHaptic: interaction.interactionHaptic,
    saveInteractionPreferences: interaction.saveInteractionPreferences,
    ...mapMotion,
    createSheetMotion,
    ref,
    computed,
    nextTick,
    watch: (...args) => {
      const stop = watch(...args);
      stops.push(stop);
      return stop;
    },
    onLoad: (f) => callbacks.load.push(f),
    onShow: (f) => callbacks.show.push(f),
    onHide: (f) => callbacks.hide.push(f),
    onUnload: (f) => callbacks.unload.push(f),
    uni: globalThis.uni,
    destinationFor,
    zones,
    siteBuilding,
    buildingLabel,
    scopedKey,
    canStartNavigation,
    mapOutdated,
    syncPassages,
    passageHint,
    passageStatus,
    remainingBlocked,
    getFloor,
    getOrigin,
    readSession,
    saveSession,
    ...journey,
    ...extra,
  };
  const source = parse(
    readFileSync(new URL(`../src/pages/${page}/${page}.vue`, import.meta.url), "utf8"),
  ).descriptor.scriptSetup.content.replace(/import[\s\S]*?from\s+["'][^"']+["'];?/g, "");
  const names =
    page === "navigation"
      ? "state, route, navigationHint, guided, stepIndex, viewFloor, step, confirming, startGuidance, advance, previousStep, changeMode, confirmArrival, refreshRoute, reviewMode, blockedPreview, alternateTravelMode, displayPosition, tour, tourAvailable"
      : "record, room, reviewRoute, findNext, goHome";
  const script = new Function(...Object.keys(context), source + `\nreturn {${names}};`)(
    ...Object.values(context),
  );
  return {
    ...script,
    load(options = {}) {
      callbacks.load.forEach((f) => f(options));
    },
    show() {
      callbacks.show.forEach((f) => f());
    },
    hide() {
      callbacks.hide.forEach((f) => f());
    },
    dispose() {
      callbacks.unload.forEach((f) => f());
      stops.forEach((f) => f());
      delete globalThis.uni;
    },
  };
}

test("navigation history carries forward the last arrival and can review an older destination", () => {
  const { storage } = environment();
  const oldTime = Date.UTC(2026, 11, 1);
  const oldRoute = {
    ...readSession(),
    floor: 1,
    roomId: "6108",
    completedAt: new Date(oldTime).toISOString(),
  };
  storage.set("indoorpath-last-arrival-v1", oldRoute);
  assert.deepEqual(journey.readJourneyHistory(), [oldRoute]);
  journey.completeJourney(readSession(), oldTime + 1000);
  assert.deepEqual(
    journey.readJourneyHistory().map((record) => record.roomId),
    ["6207", "6108"],
  );
  const page = mount("navigation");
  try {
    page.load({ review: "1", history: String(oldTime) });
    assert.equal(page.route.value.room.id, "6108");
    assert.equal(page.displayPosition.value, null);
    assert.equal(readSession().roomId, "6207");
    assert.equal(journey.readCompletedJourney(oldTime - 1), null);
  } finally {
    page.dispose();
  }
});

test("manual steps cover both directions, lifts and same-floor routes without inventing live position", () => {
  environment();
  for (const mode of ["stairs", "lift"]) {
    const route = journey.journeyRoute({ ...readSession(), travelMode: mode });
    const steps = journey.manualSteps(route);
    assert.deepEqual(
      steps.map((s) => s.kind),
      ["walk", "transfer", "destination"],
    );
    if (mode === "stairs")
      assert.match(route.steps.at(-1), /东区走廊口右转，经过东6209接待室/);
    assert.equal(steps[0].floor, 1);
    assert.equal(steps[1].nextFloor, 2);
    assert.equal(steps[2].floor, 2);
    assert.match(steps[1].action, /我到2楼了/);
    assert.ok(!["central-stairs", "east-stairs"].includes(route.transitions[0].id));
  }
  const down = journey.manualSteps(
    journey.journeyRoute({
      ...readSession(),
      startFloor: 2,
      startId: "lift-start",
      floor: 1,
      roomId: "6108",
    }),
  );
  assert.match(down.find((s) => s.kind === "transfer").title, /下到1楼/);
  const local = journey.manualSteps(
    journey.journeyRoute({ ...readSession(), startFloor: 2, startId: "lift-start" }),
  );
  assert.equal(local.length, 1);
  assert.equal(local[0].kind, "destination");
  assert.deepEqual(journey.manualSteps(null), []);
  delete globalThis.uni;
});

test("only a confirmed active route can open the tour and guided visits continue on the selected leg", async () => {
  const { navigation } = environment({ floor: 1, roomId: "6108" });
  const page = mount("navigation");
  try {
    page.load();
    assert.ok(page.tourAvailable.value);
    await page.tour();
    assert.equal(navigation.at(-1), "/pages/index/index?roam=1&viewFloor=1&leg=0");
    await page.startGuidance();
    page.advance();
    await page.tour();
    assert.equal(navigation.at(-1), "/pages/index/index?roam=1&viewFloor=1&leg=1");
    page.reviewMode.value = true;
    await page.tour();
    page.reviewMode.value = false;
    page.state.value.destinationConfirmed = false;
    await page.tour();
    assert.equal(navigation.length, 2);
  } finally {
    page.dispose();
  }
});

test("navigation stays on origin floor, previews floors independently, and switches only after manual transfer", () => {
  environment();
  const page = mount("navigation");
  try {
    page.load();
    page.show();
    assert.equal(page.viewFloor.value, 1);
    page.startGuidance();
    page.viewFloor.value = 2;
    page.hide();
    page.show();
    assert.equal(page.viewFloor.value, 2, "return preserves manually previewed floor");
    assert.equal(page.stepIndex.value, 0);
    page.advance();
    assert.equal(page.step.value.kind, "transfer");
    assert.equal(page.viewFloor.value, 1);
    const transfer = page.route.value.transitions[0];
    assert.deepEqual(readSession().position, {
      floor: 1,
      id: transfer.stops.find((stop) => stop.floor === 1).nodeId,
    });
    page.advance();
    assert.equal(page.step.value.kind, "destination");
    assert.equal(page.viewFloor.value, 2);
    assert.deepEqual(readSession().position, {
      floor: 2,
      id: transfer.stops.find((stop) => stop.floor === 2).nodeId,
    });
    page.previousStep();
    assert.equal(page.viewFloor.value, 1);
    page.advance();
    assert.equal(page.step.value.kind, "destination");
    page.advance();
    assert.equal(page.confirming.value, true);
    page.confirming.value = false;
    assert.equal(readSession().destinationConfirmed, true);
  } finally {
    page.dispose();
  }
});

const openStatus = {
  buildingId: "shuangli",
  snapshotId: "shuangli-8f-v7",
  passageRevision: 0,
  targets: {},
  closed: {},
};
const liftClosed = {
  ...openStatus,
  passageRevision: 1,
  closed: { "connector:central-lifts": "检修" },
};

test("确认到二楼后电梯才关闭，重进页面仍可到达且只写一次历史", async () => {
  passageStatus.value = openStatus;
  const { navigation, toasts } = environment({ travelMode: "lift" });
  saveSession({ destinationConfirmed: true });
  const page = mount("navigation");
  try {
    page.load();
    await page.startGuidance();
    page.advance();
    page.advance();
    assert.equal(page.step.value.floor, 2);
    passageStatus.value = liftClosed;
    assert.equal(page.guided.value, true);
    assert.equal(page.step.value.kind, "destination");
    assert.equal(page.viewFloor.value, 2);
    assert.equal(readSession().destinationConfirmed, true);
    page.hide();
    page.show();
    page.advance();
    assert.ok(page.confirming.value);
    page.confirmArrival();
    assert.deepEqual(toasts, []);
    assert.equal(navigation.at(-1), "/pages/arrival/arrival");
    assert.equal(readSession().position.id, "room:6207");
    assert.equal(journey.readJourneyHistory().length, 1);
    assert.equal(journey.readCompletedJourney().roomId, "6207");
  } finally {
    page.dispose();
    passageStatus.value = null;
  }
});

test("行程写入失败时不前进、不切换交通方式，写入恢复后可继续", async () => {
  const { toasts, navigation } = environment({ travelMode: "lift" });
  const page = mount("navigation");
  try {
    page.load();
    await page.startGuidance();
    const write = uni.setStorageSync;
    uni.setStorageSync = () => {
      throw Error("quota");
    };
    page.advance();
    assert.match(toasts.at(-1), /没能保存/);
    assert.equal(page.stepIndex.value, 0);
    page.changeMode("stairs");
    assert.equal(page.state.value.travelMode, "lift");
    assert.equal(page.guided.value, true);
    assert.deepEqual(navigation, []);
    uni.setStorageSync = write;
    page.advance();
    assert.equal(page.stepIndex.value, 1);
  } finally {
    page.dispose();
  }
});

test("在一楼电梯口收到封闭通知，必须暂停，不能直接确认到达", async () => {
  passageStatus.value = openStatus;
  const { toasts } = environment({ travelMode: "lift" });
  const page = mount("navigation");
  try {
    page.load();
    await page.startGuidance();
    page.advance();
    passageStatus.value = liftClosed;
    assert.equal(page.guided.value, false);
    assert.equal(page.route.value, null);
    assert.match(toasts.at(-1), /暂停/);
    page.confirmArrival();
    assert.deepEqual(journey.readJourneyHistory(), []);
  } finally {
    page.dispose();
    passageStatus.value = null;
  }
});

test("中央电梯封闭后先提示封闭，改走楼梯算出新路线后才提示已避开", async () => {
  passageStatus.value = openStatus;
  environment({ travelMode: "lift" });
  const page = mount("navigation");
  try {
    page.load();
    await page.startGuidance();
    const original = page.route.value;
    await syncPassages("test", async () => ({
      ...liftClosed,
      targets: { "connector:central-lifts": "中央电梯" },
    }));
    assert.equal(page.guided.value, false);
    assert.equal(page.route.value, null);
    assert.equal(page.navigationHint.value, "中央电梯临时封闭。");
    assert.equal(passageHint(original), page.navigationHint.value);
    assert.equal(page.alternateTravelMode.value, "stairs");

    page.changeMode("stairs");
    assert.equal(page.route.value.transitions[0].kind, "stairs");
    assert.equal(page.navigationHint.value, "中央电梯临时封闭，路线已避开。");
    assert.equal(statusHint.value, "中央电梯临时封闭。");
    await syncPassages("test", async () => ({ ...openStatus, passageRevision: 2 }));
    assert.equal(page.navigationHint.value, "");
  } finally {
    page.dispose();
    passageStatus.value = null;
  }
});

test("预览后同步到新地图，开始导航必须拦截", async () => {
  passageStatus.value = openStatus;
  const { toasts } = environment();
  const page = mount("navigation", {
    apiRoot: () => "/test",
    syncPassages: async () => {
      passageStatus.value = { ...openStatus, snapshotId: "new" };
    },
  });
  try {
    page.load();
    assert.ok(page.route.value);
    await page.startGuidance();
    assert.equal(page.guided.value, false);
    assert.match(toasts.at(-1), /地图已更新/);
  } finally {
    page.dispose();
    passageStatus.value = null;
  }
});

test("manually updating position in guidance recalculates the route to the same destination", () => {
  environment();
  const page = mount("navigation");
  try {
    page.load({ view: "steps" });
    page.hide();
    saveCurrentPosition(2, "room:6214");
    page.show();
    assert.equal(page.route.value.room.id, "6207");
    assert.equal(page.route.value.crossFloor, false);
    assert.equal(page.guided.value, true);
    assert.equal(page.stepIndex.value, 0);
    assert.equal(page.viewFloor.value, 2);
    assert.equal(page.route.value.segments[0].points[0].name, "东6214门口");
  } finally {
    page.dispose();
  }
});

test("arrival confirmation ends the route, persists a snapshot, and history viewing never restarts navigation", () => {
  const env = environment();
  const page = mount("navigation");
  try {
    page.load();
    page.startGuidance();
    page.advance();
    page.advance();
    page.advance();
    page.confirmArrival();
    assert.equal(readSession().destinationConfirmed, false);
    assert.equal(readSession().startId, "main-entry");
    assert.deepEqual(readSession().position, { floor: 2, id: "room:6207" });
    assert.equal(journey.readCompletedJourney().roomId, "6207");
    assert.equal(journey.readManualProgress(journey.readCompletedJourney()), 0);
    assert.equal(env.navigation.at(-1), "/pages/arrival/arrival");
    const review = mount("navigation");
    review.load({ review: "1" });
    review.show();
    assert.ok(review.route.value);
    assert.equal(review.reviewMode.value, true);
    review.confirmArrival();
    assert.equal(readSession().destinationConfirmed, false);
    review.dispose();
  } finally {
    page.dispose();
  }
});

test("changing another route while arrival confirmation is open cannot complete that newer route", () => {
  const env = environment();
  const page = mount("navigation");
  try {
    page.load();
    page.confirming.value = true;
    saveSession({ roomId: "6214" });
    page.confirmArrival();
    assert.equal(journey.readCompletedJourney(), null);
    assert.equal(readSession().destinationConfirmed, true);
    assert.equal(readSession().roomId, "6214");
    assert.match(env.toasts.at(-1), /路线有变化/);
  } finally {
    page.dispose();
  }
});

test("progress survives page reload, resets on changed mode, and invalid progress is ignored", () => {
  const env = environment();
  const state = readSession();
  journey.saveManualProgress(state, 2);
  assert.equal(journey.readManualProgress(state), 2);
  const page = mount("navigation");
  try {
    page.load();
    assert.equal(page.stepIndex.value, 2);
    page.changeMode("lift");
    assert.equal(page.stepIndex.value, 0);
    assert.equal(page.viewFloor.value, 1);
    env.storage.set("indoorpath-manual-steps-v1", {
      key: journey.journeyKey(readSession()),
      index: 999,
    });
    assert.equal(journey.readManualProgress(readSession()), 0);
    assert.equal(journey.readManualProgress({ ...state, roomId: "6214" }), 0);
  } finally {
    page.dispose();
  }
});

test("missing origin or unavailable connections have a recovery state and cannot confirm arrival", () => {
  environment({ startId: "east-stair-start" });
  const page = mount("navigation");
  try {
    page.load();
    assert.equal(page.route.value, null);
    page.confirmArrival();
    assert.equal(journey.readCompletedJourney(), null);
  } finally {
    page.dispose();
  }
});

test("the unavailable route preview is read-only and restricted to development", () => {
  const { storage, navigation } = environment();
  const original = structuredClone(storage);
  const page = mount("navigation", { process: { env: { NODE_ENV: "development" } } });
  try {
    page.load({ demo: "blocked" });
    page.show();
    assert.equal(page.blockedPreview.value, true);
    assert.equal(page.route.value, null);
    assert.equal(page.alternateTravelMode.value, null);
    assert.equal(page.state.value.startId, "main-entry");
    assert.equal(page.state.value.roomId, "6207");
    page.changeMode("lift");
    page.startGuidance();
    page.advance();
    page.confirmArrival();
    assert.equal(page.guided.value, false);
    assert.equal(page.confirming.value, false);
    assert.equal(page.state.value.travelMode, "stairs");
    assert.deepEqual(storage, original);
    assert.deepEqual(navigation, []);
  } finally {
    page.dispose();
  }

  environment();
  const release = mount("navigation", { process: { env: { NODE_ENV: "production" } } });
  try {
    release.load({ demo: "blocked" });
    release.show();
    assert.equal(release.blockedPreview.value, false);
    assert.equal(release.route.value.room.id, "6207");
  } finally {
    release.dispose();
  }
});

test("homepage direct-entry requests open steps or arrival confirmation and never activate review actions", () => {
  environment();
  for (const view of ["steps", "arrival"]) {
    const page = mount("navigation");
    try {
      page.load({ view });
      page.show();
      assert.equal(page.guided.value, view === "steps");
      assert.equal(page.confirming.value, view === "arrival");
      assert.equal(page.viewFloor.value, 1);
    } finally {
      page.dispose();
      environment();
    }
  }
  delete globalThis.uni;
});

test("every search result opens the correct room and starts navigation with its original ID", () => {
  const env = environment();
  const callbacks = [];
  let dialog;
  globalThis.uni.showModal = (options) => {
    dialog = options;
  };
  const context = {
    ...catalogSync,
    ...memberContext,
    useInteraction: interaction.useInteraction,
    interactionHaptic: interaction.interactionHaptic,
    saveInteractionPreferences: interaction.saveInteractionPreferences,
    ...mapMotion,
    createSheetMotion,
    ref,
    computed,
    watch,
    nextTick,
    onLoad: (fn) => callbacks.push(fn),
    onReady() {},
    onUnload() {},
    roomLabel,
    guideVisible: ref(false),
    useGuidePlacement: () => ({
      placement: ref(null),
      measureGuide() {},
      clearGuide() {},
    }),
    onShow() {},
    onHide() {},
    reactive,
    getCurrentInstance: () => ({ proxy: {} }),
    destinationFor,
    zones,
    siteBuilding,
    buildingLabel,
    scopedKey,
    canStartNavigation,
    mapOutdated,
    syncPassages,
    statusHint,
    passageStatus,
    remainingBlocked,
    getFloor,
    floorOptions,
    searchRooms,
    confirmDestination,
    saveSession,
    uni: globalThis.uni,
  };
  function loadScript(name, bindings) {
    const source = parse(
      readFileSync(new URL(`../src/pages/${name}/${name}.vue`, import.meta.url), "utf8"),
    ).descriptor.scriptSetup.content.replace(
      /import[\s\S]*?from\s+["'][^"']+["'];?/g,
      "",
    );
    return new Function(...Object.keys(context), source + `\nreturn { ${bindings} };`)(
      ...Object.values(context),
    );
  }
  const directory = loadScript("search", "results, choose");
  callbacks.pop()({});
  const page = loadScript("room", "room, navigateToRoom");
  assert.equal(
    directory.results.value.length,
    allRooms.filter((r) => r.name !== "无用途").length,
  );
  assert.ok(directory.results.value.every((r) => r.name !== "无用途"));
  for (const room of directory.results.value) {
    directory.choose(room);
    const url = new URL(env.navigation.at(-1), "https://indoorpath.test");
    assert.equal(url.pathname, "/pages/room/room");
    const floor = url.searchParams.get("floor");
    // Model both routers: one forwards the encoded query, the other decodes it.
    const encoded = url.search.match(/[?&]id=([^&]*)/)[1];
    for (const id of [encoded, url.searchParams.get("id")]) {
      callbacks[0]({ floor, id });
      assert.equal(page.room.value, room, room.code);
      const previous = readSession();
      const navigationCount = env.navigation.length;
      page.navigateToRoom();
      assert.ok(dialog.content.includes(room.code));
      dialog.success({ cancel: true });
      assert.deepEqual(readSession(), previous);
      assert.equal(env.navigation.length, navigationCount);
      page.navigateToRoom();
      dialog.success({ confirm: true });
      assert.deepEqual(readSession().pendingDestination, {
        floor: room.floor,
        roomId: room.id,
      });
      assert.equal(env.navigation.at(-1), "/pages/index/index");
    }
  }
  callbacks[0]({ floor: "1", id: "%E8%" });
  assert.equal(page.room.value, null);
  callbacks[0]({ floor: "8", id: "6207" });
  assert.equal(
    page.room.value,
    null,
    "unmodeled floors must not fall back to a real room",
  );
  const count = env.navigation.length;
  page.navigateToRoom();
  assert.equal(env.navigation.length, count);
  delete globalThis.uni;
});

test("在走廊口确认后，原始路线不变，重新打开能继续走下一段", () => {
  environment({ startFloor: 2, startId: "hall-report", floor: 2, roomId: "wc-east-men" });
  const page = mount("navigation");
  try {
    page.load({ view: "steps" });
    const original = journey.journeyKey(readSession());
    assert.equal(page.step.value.kind, "turn");
    page.advance();
    assert.equal(journey.journeyKey(readSession()), original);
    assert.deepEqual(readSession().position, { floor: 2, id: "hall-east" });
    assert.equal(page.step.value.kind, "destination");
    assert.equal(page.confirming.value, false);
    assert.equal(journey.readManualProgress(readSession()), 1);
    page.previousStep();
    assert.equal(page.stepIndex.value, 0);
    assert.deepEqual(readSession().position, { floor: 2, id: "hall-east" });
    page.advance();
    page.advance();
    assert.ok(page.confirming.value);
    page.confirmArrival();
    assert.deepEqual(readSession().position, { floor: 2, id: "room:wc-east-men" });
    assert.equal(journey.readCompletedJourney().startId, "hall-report");
  } finally {
    page.dispose();
  }
});

test("旧版在电梯口、出电梯后保存的进度不被新增路口挤回上一段", () => {
  const { storage } = environment({
    startId: "room:西6102",
    roomId: "wc-east-men",
    travelMode: "lift",
  });
  try {
    const state = readSession();
    const steps = journey.manualSteps(journey.journeyRoute(state));
    assert.equal(steps[0].kind, "turn");
    const key = journey.journeyKey(state);
    for (const [index, kind, floor] of [
      [1, "transfer", 1],
      [2, "turn", 2],
    ]) {
      storage.set("indoorpath-manual-steps-v1", { key, index });
      const restored = steps[journey.readManualProgress(state)];
      assert.equal(restored.kind, kind);
      assert.equal(restored.floor, floor);
    }
  } finally {
    delete globalThis.uni;
  }
});
