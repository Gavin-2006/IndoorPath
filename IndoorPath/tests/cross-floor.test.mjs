import { memberContext } from "./fixtures/member-storage.mjs";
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
import { floors, getFloor, floorOptions } from "../src/data/building.js";
import { floorConnections } from "../src/data/floorConnections.js";
import { getOrigin } from "../src/services/navigationOrigin.js";
import { roomLabel } from "../src/services/roomLabel.js";
import { guideSteps } from "../src/services/newcomerGuide.js";
import {
  confirmDestination,
  confirmHistoryClear,
  confirmNavigationEnd,
} from "../src/services/navigationConfirmation.js";
import * as favorites from "../src/services/favoriteRooms.js";
import * as journey from "../src/services/navigationJourney.js";
import { MAP_PAGE, openMainPage } from "../src/services/mainPages.js";
import { routeBetweenFloors, searchRooms } from "../src/services/routing.js";
import {
  readSession,
  saveSession,
  saveDestination,
  saveCurrentPosition,
} from "../src/services/session.js";
import * as wifiSampling from "../src/services/wifiSampling.js";
import { estimateWifi, matchAccessPoint, usableBssid } from "../src/services/wifi.js";

test("both directions route every origin to every destination with the selected transfer type", () => {
  for (const source of floors) {
    const target = getFloor(source.building.floor === 1 ? 2 : 1);
    for (const kind of ["stairs", "lift"])
      for (const start of source.startPoints)
        for (const room of target.rooms) {
          const route = routeBetweenFloors(
            source.building.floor,
            start.id,
            target.building.floor,
            room.id,
            kind,
          );
          assert.ok(route, `${source.building.floor}:${start.id} -> ${room.code}`);
          const hops =
            kind === "lift" ? 1 : Math.abs(source.building.floor - target.building.floor);
          assert.equal(route.segments.length, hops + 1);
          assert.equal(route.transitions.length, hops);
          for (const link of route.transitions) {
            assert.equal(link.kind, kind);
            assert.ok(
              [
                "west-stairs",
                "hall-stairs",
                "central-stairs",
                "central-lift-a",
                "central-lift-b",
              ].includes(link.id),
            );
            if (link.id === "west-stairs")
              assert.ok(Math.max(link.fromFloor, link.toFloor) <= 5);
            if (link.id === "central-stairs")
              assert.ok(Math.min(link.fromFloor, link.toFloor) >= 2);
          }
          assert.equal(route.segments[0].floor, source.building.floor);
          assert.equal(route.segments.at(-1).floor, target.building.floor);
          assert.equal(route.segments[0].points[0].id, start.id);
          assert.equal(route.segments.at(-1).points.at(-1).x, route.room.doorX);
          assert.equal(route.segments.at(-1).points.at(-1).z, route.room.doorZ);
          for (const segment of route.segments) {
            const data = getFloor(segment.floor);
            for (let i = 1; i < segment.points.length - 1; i++) {
              const a = segment.points[i - 1].id,
                b = segment.points[i].id;
              assert.ok(
                data.edges.some(([x, y]) => (x === a && y === b) || (x === b && y === a)),
                `Unmapped in-floor edge ${a} -> ${b}`,
              );
            }
            for (const point of segment.points)
              assert.equal(point.floor ?? segment.floor, segment.floor);
          }
        }
  }
});

test("same-named floor nodes never teleport; unsupported or blocked transfers return no route", () => {
  assert.equal(routeBetweenFloors(1, "lift-start", 2, "6214", "lift", floors, []), null);
  assert.equal(routeBetweenFloors(1, "main-entry", 9, "6914"), null);
  assert.equal(routeBetweenFloors(2, "main-entry", 1, "西6102"), null);
  const blocked = floorConnections.map((c) => ({ ...c, locked: true }));
  assert.equal(
    routeBetweenFloors(1, "main-entry", 2, "6214", "stairs", floors, blocked),
    null,
  );
  assert.equal(
    routeBetweenFloors(
      1,
      "main-entry",
      2,
      "6214",
      "lift",
      floors,
      floorConnections.filter((c) => c.kind === "stairs"),
    ),
    null,
  );
  const local = routeBetweenFloors(2, "lift-start", 2, "6214");
  assert.equal(local.crossFloor, false);
  assert.equal(local.segments.length, 1);
  assert.equal(local.room.code, "东6214");
  const down = routeBetweenFloors(2, "west-stair-start", 1, "西6102");
  assert.equal(down.transitions[0].id, "west-stairs");
  assert.ok(down.steps.some((step) => step.includes("下到1楼")));
});

// Execute the actual page script logic, including the same reactive session state
// used by MP. Map rendering has its own retained-component tests.
function pageScript(
  page,
  names,
  saved = {
    floor: 1,
    startFloor: 1,
    startId: "main-entry",
    roomId: "西6102",
    destinationConfirmed: true,
  },
  extra = {},
) {
  let stored = saved;
  const stops = [],
    shown = [],
    loaded = [],
    hidden = [],
    unloaded = [];
  const otherStorage = new Map();
  const uni = extra.uni ?? {
    getStorageSync: (key) =>
      key === "indoorpath-shuangli-session-v2" ? stored : otherStorage.get(key),
    setStorageSync: (key, s) => {
      if (key === "indoorpath-shuangli-session-v2") stored = s;
      else otherStorage.set(key, s);
    },
    getSystemInfoSync: () => ({ statusBarHeight: 20 }),
    showToast() {},
    showModal: ({ success }) => success({ confirm: true }),
    navigateBack() {},
    redirectTo() {},
    reLaunch() {},
    navigateTo() {},
  };
  globalThis.uni = uni;
  const context = {
    ...catalogSync,
    ...memberContext,
    roomLabel,
    guideSteps,
    guideVisible: ref(false),
    useGuidePlacement: () => ({
      placement: ref(null),
      measureGuide() {},
      clearGuide() {},
    }),
    useInteraction: interaction.useInteraction,
    interactionHaptic: interaction.interactionHaptic,
    saveInteractionPreferences: interaction.saveInteractionPreferences,
    ...mapMotion,
    createSheetMotion,
    ref,
    computed,
    watch: (...args) => {
      const stop = watch(...args);
      stops.push(stop);
      return stop;
    },
    nextTick,
    reactive,
    getCurrentInstance: () => ({ proxy: {} }),
    onShow: (callback) => shown.push(callback),
    onLoad: (callback) => loaded.push(callback),
    onHide: (callback) => hidden.push(callback),
    onUnload: (callback) => unloaded.push(callback),
    onBeforeUnmount: (callback) => stops.push(callback),
    onReady() {},
    uni,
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
    getFloor,
    getOrigin,
    confirmDestination,
    confirmHistoryClear,
    confirmNavigationEnd,
    floorOptions,
    floorConnections,
    readSession,
    saveSession,
    saveDestination,
    saveCurrentPosition,
    routeBetweenFloors,
    searchRooms,
    ...favorites,
    ...journey,
    MAP_PAGE,
    openMainPage,
    totalFloors: 8,
    ...wifiSampling,
    estimateWifi,
    matchAccessPoint,
    usableBssid,
    ...extra,
  };
  const source = parse(
    readFileSync(new URL(`../src/pages/${page}/${page}.vue`, import.meta.url), "utf8"),
  )
    .descriptor.scriptSetup.content.replace(/\/\/ #ifdef H5[\s\S]*?\/\/ #endif/g, "")
    .replace(/import[\s\S]*?from\s+["'][^"']+["'];?/g, "");
  const script = new Function(
    ...Object.keys(context),
    source + `\nreturn {${names.join(",")}};`,
  )(...Object.values(context));
  return {
    ...script,
    load(options) {
      loaded.forEach((callback) => callback(options));
    },
    show() {
      shown.forEach((callback) => callback());
    },
    hide() {
      hidden.forEach((callback) => callback());
    },
    unload() {
      unloaded.forEach((callback) => callback());
    },
    dispose() {
      stops.forEach((s) => s());
      delete globalThis.uni;
    },
  };
}

function confirmLocation(url, floor, id) {
  const uni = globalThis.uni;
  const location = pageScript(
    "location",
    ["chooseFloor", "selectMapOrigin", "confirm"],
    undefined,
    { uni },
  );
  try {
    const target = new URL(url, "http://localhost");
    assert.equal(target.pathname, "/pages/location/location");
    location.load(Object.fromEntries(target.searchParams));
    if (id) {
      location.chooseFloor(floor);
      location.selectMapOrigin(id);
    }
    location.confirm();
  } finally {
    location.dispose();
    globalThis.uni = uni;
  }
}

test("selecting a second-floor destination preserves a first-floor origin while map tabs preview either segment", async () => {
  const page = pageScript("index", [
    "session",
    "viewFloor",
    "route",
    "mapRoute",
    "selectedRoom",
    "switchFloor",
    "selectRoom",
    "navigateToRoom",
    "setTravelMode",
    "startPoint",
  ]);
  try {
    page.switchFloor(2);
    page.selectRoom("6214");
    assert.equal(page.selectedRoom.value.code, "西6102");
    assert.equal(page.viewFloor.value, 2);
    page.navigateToRoom();
    assert.ok(page.route.value);
    await nextTick();
    assert.equal(page.session.value.startFloor, 1);
    assert.equal(page.startPoint.value.id, "main-entry");
    assert.equal(page.selectedRoom.value.code, "东6214");
    assert.equal(page.route.value.crossFloor, true);
    assert.equal(
      page.viewFloor.value,
      1,
      "Selecting a 2F destination starts navigation on 1F",
    );
    assert.equal(page.mapRoute.value.points[0].id, "main-entry");
    page.switchFloor(1);
    assert.equal(page.mapRoute.value.floor, 1);
    assert.equal(page.selectedRoom.value.code, "东6214");
    page.switchFloor(2);
    assert.equal(page.mapRoute.value.floor, 2);
    page.setTravelMode("lift");
    assert.equal(page.route.value.transitions[0].kind, "lift");
    page.switchFloor(1);
    saveDestination(2, "6212");
    page.show();
    assert.equal(page.viewFloor.value, 1);
    assert.equal(page.selectedRoom.value.code, "东6212");
    page.switchFloor(2);
    page.show();
    assert.equal(
      page.viewFloor.value,
      2,
      "Returning to the same route preserves the manually viewed floor",
    );
  } finally {
    page.dispose();
  }
});

test("My opens saved steps directly and leaves the retained map and route origin intact", () => {
  const saved = {
    floor: 2,
    roomId: "6214",
    startFloor: 1,
    startId: "main-entry",
    position: { floor: 1, id: "lift-start" },
    destinationConfirmed: true,
  };
  const map = pageScript("index", ["viewFloor", "switchFloor"], saved);
  const uni = globalThis.uni;
  const profile = pageScript("profile", ["route", "position", "openTravel"], saved, {
    uni,
  });
  let pages = [{ route: "pages/index/index" }, { route: "pages/profile/profile" }];
  globalThis.getCurrentPages = () => pages;
  const calls = [];
  uni.navigateBack = ({ delta }) => {
    calls.push(["back", delta]);
    map.show();
  };
  uni.reLaunch = ({ url }) => calls.push(["relaunch", url]);
  uni.navigateTo = ({ url }) => calls.push(["push", url]);
  try {
    assert.equal(map.viewFloor.value, 1);
    map.switchFloor(2);
    map.hide();
    profile.show();
    assert.equal(profile.position.value.id, "lift-start");
    profile.openTravel();
    assert.deepEqual(calls.at(-1), ["push", "/pages/navigation/navigation?view=steps"]);
    assert.equal(map.viewFloor.value, 2);
    assert.equal(readSession().startId, "main-entry");
    assert.deepEqual(readSession().position, saved.position);

    pages = [{ route: "pages/profile/profile" }];
    profile.openTravel();
    assert.deepEqual(calls.at(-1), ["push", "/pages/navigation/navigation?view=steps"]);
    const reopened = pageScript("index", ["viewFloor"], saved, { uni });
    try {
      assert.equal(reopened.viewFloor.value, 1);
      saveSession({ startId: "" });
      profile.show();
      assert.equal(profile.route.value, null);
      profile.openTravel();
      assert.deepEqual(calls.at(-1), ["push", "/pages/search/search"]);
    } finally {
      reopened.dispose();
    }
  } finally {
    profile.dispose();
    map.dispose();
    delete globalThis.getCurrentPages;
  }
});

test("finding rooms from favorites opens a clean directory without replacing ordinary search settings", () => {
  for (const savedSearch of [
    undefined,
    { mode: "assistant" },
    { mode: "directory", floor: 2, zone: "west", query: "不存在" },
  ]) {
    const profile = pageScript("profile", ["findRooms"]);
    const uni = globalThis.uni;
    uni.setStorageSync("indoorpath-search-v1", savedSearch);
    let url;
    uni.navigateTo = (options) => (url = options.url);
    profile.findRooms();
    const entry = new URL(url, "https://indoorpath.test");
    assert.equal(entry.pathname, "/pages/search/search");
    const search = pageScript(
      "search",
      ["floor", "zone", "query", "searchMode", "results"],
      undefined,
      { uni },
    );
    try {
      search.load(Object.fromEntries(entry.searchParams));
      search.show();
      assert.equal(search.searchMode.value, "directory");
      assert.equal(search.floor.value, 0);
      assert.equal(search.zone.value, "all");
      assert.equal(search.query.value, "");
      assert.equal(
        search.results.value.length,
        floors.flatMap((floor) => floor.rooms).filter((r) => r.name !== "无用途").length,
      );
      search.query.value = "西6214";
      search.hide();
      assert.deepEqual(uni.getStorageSync("indoorpath-search-v1"), savedSearch);
    } finally {
      search.dispose();
      profile.dispose();
    }
  }
});

test("My keeps same-number favorites independent and clears only completed history after confirmation", () => {
  const profile = pageScript("profile", [
    "visibleFavorites",
    "openFavorite",
    "openRecord",
    "historyExpanded",
    "visibleHistory",
    "clearHistory",
  ]);
  const uni = globalThis.uni;
  const saved = readSession();
  const completedAt = "2026-12-03T02:00:00.000Z";
  const legacy = { ...saved, floor: 2, roomId: "6214", completedAt };
  const east = getFloor(2).rooms.find((room) => room.code === "东6214");
  const west = getFloor(2).rooms.find((room) => room.code === "西6214");
  uni.setStorageSync("indoorpath-last-arrival-v1", legacy);
  const active = saveSession({
    floor: 2,
    roomId: "西6214",
    startId: saved.startId,
    startFloor: 1,
    destinationConfirmed: true,
  });
  journey.saveManualProgress(active, 1);
  const preferences = { reducedMotion: true, haptics: false };
  uni.setStorageSync("indoorpath-interaction-v1", preferences);
  let modal, url;
  uni.showModal = (options) => (modal = options);
  uni.navigateTo = (options) => (url = options.url);
  try {
    favorites.toggleFavoriteRoom(east);
    favorites.toggleFavoriteRoom(west);
    profile.show();
    assert.deepEqual(
      profile.visibleFavorites.value.map((room) => room.code),
      ["西6214", "东6214"],
    );
    profile.openFavorite(west);
    const entry = new URL(url, "https://indoorpath.test");
    const detail = pageScript("room", ["room", "fromProfile"], undefined, { uni });
    detail.load(Object.fromEntries(entry.searchParams));
    assert.equal(detail.room.value.code, "西6214");
    assert.equal(detail.fromProfile.value, true);
    favorites.toggleFavoriteRoom(detail.room.value);
    detail.dispose();
    globalThis.uni = uni;
    profile.show();
    assert.deepEqual(
      profile.visibleFavorites.value.map((room) => room.code),
      ["东6214"],
    );

    assert.equal(profile.visibleHistory.value.length, 1);
    profile.historyExpanded.value = true;
    profile.openRecord(Date.parse(completedAt));
    const review = pageScript(
      "navigation",
      ["route", "viewFloor", "reviewMode"],
      undefined,
      { uni },
    );
    review.load(Object.fromEntries(new URL(url, "https://indoorpath.test").searchParams));
    review.viewFloor.value = 2;
    assert.equal(review.reviewMode.value, true);
    assert.equal(review.route.value.room.id, "6214");
    review.dispose();
    globalThis.uni = uni;
    profile.show();
    assert.equal(journey.readManualProgress(active), 1);
    profile.clearHistory();
    modal.success({ cancel: true });
    assert.equal(journey.readJourneyHistory().length, 1);
    profile.clearHistory();
    modal.success({ confirm: true });
    assert.deepEqual(uni.getStorageSync("indoorpath-navigation-history-v1"), []);
    assert.deepEqual(uni.getStorageSync("indoorpath-last-arrival-v1"), legacy);
    profile.show();
    assert.equal(profile.visibleHistory.value.length, 0);
    assert.equal(journey.readCompletedJourney(), null);
    assert.deepEqual(readSession(), active);
    assert.equal(journey.readManualProgress(active), 1);
    assert.deepEqual(
      profile.visibleFavorites.value.map((room) => room.code),
      ["东6214"],
    );
    assert.deepEqual(uni.getStorageSync("indoorpath-interaction-v1"), preferences);
  } finally {
    profile.dispose();
  }
});

test("location and search pages independently change origin and destination floors", () => {
  const location = pageScript("location", ["chooseFloor", "selected", "confirm"]);
  try {
    location.chooseFloor(2);
    assert.equal(location.selected.value, "");
    location.selected.value = "lift-start";
    location.confirm();
    assert.equal(readSession().floor, 1);
    assert.equal(readSession().roomId, "西6102");
    assert.equal(readSession().startFloor, 2);
    assert.equal(readSession().startId, "lift-start");
    assert.deepEqual(readSession().position, { floor: 2, id: "lift-start" });
  } finally {
    location.dispose();
  }
  const detail = pageScript("room", ["room", "navigateToRoom"]);
  try {
    detail.load({ floor: "2", id: "6214" });
    assert.equal(readSession().floor, 1);
    assert.equal(detail.room.value.id, "6214");
    detail.navigateToRoom();
    assert.deepEqual(readSession().pendingDestination, { floor: 2, roomId: "6214" });
    assert.equal(readSession().floor, 1);
    assert.equal(readSession().startFloor, 1);
    assert.equal(readSession().startId, "main-entry");
    assert.equal(readSession().roomId, "西6102");
  } finally {
    detail.dispose();
  }
});

test("旧卡片打开详情后地图更新，确认前和确认弹窗内均拦截旧路线", async () => {
  for (const duringDialog of [false, true]) {
    const detail = pageScript("room", ["navigateToRoom"]);
    const toast = [];
    globalThis.uni.showToast = ({ title }) => toast.push(title);
    const update = () => {
      passageStatus.value = { snapshotId: "changed", closed: {}, targets: {} };
    };
    globalThis.uni.showModal = ({ success }) => {
      update();
      success({ confirm: true });
    };
    try {
      detail.load({
        floor: "2",
        id: "6207",
        from: "assistant",
        originFloor: "1",
        origin: "main-entry",
        method: "lift",
      });
      if (!duringDialog) update();
      await detail.navigateToRoom();
      assert.match(toast[0], /地图已更新/);
      assert.equal(readSession().roomId, "西6102");
      assert.equal(readSession().pendingDestination, null);
    } finally {
      passageStatus.value = null;
      detail.dispose();
    }
  }
});

test("map position selection previews a real doorway and commits only after confirmation", () => {
  const page = pageScript("location", [
    "selected",
    "selectedPoint",
    "chooseFloor",
    "selectMapRoom",
    "selectMapOrigin",
    "confirm",
  ]);
  try {
    const previous = readSession();
    page.selectMapRoom("6107");
    assert.equal(page.selected.value, "room:6107");
    const room = getFloor(1).rooms.find((item) => item.id === "6107");
    assert.equal(page.selectedPoint.value.x, room.doorX);
    assert.equal(page.selectedPoint.value.z, room.doorZ);
    assert.deepEqual(readSession(), previous, "tapping the map only changes the draft");
    page.chooseFloor(2);
    assert.equal(page.selectedPoint.value, null);
    page.selectMapOrigin("east-stair-start");
    page.selectMapRoom("missing-room");
    assert.equal(page.selectedPoint.value, null);
    page.confirm();
    assert.deepEqual(readSession(), previous);
    page.selectMapRoom("6214");
    page.confirm();
    assert.deepEqual(readSession().position, { floor: 2, id: "room:6214" });
    assert.equal(readSession().roomId, previous.roomId);
    assert.equal(readSession().floor, previous.floor);
    assert.equal(readSession().destinationConfirmed, previous.destinationConfirmed);
  } finally {
    page.dispose();
  }
});

test("the automatic tour link requires a confirmed trip with a real walking leg", () => {
  const trip = {
    floor: 1,
    startFloor: 1,
    startId: "main-entry",
    roomId: "6108",
    destinationConfirmed: true,
  };
  for (const [change, enabled] of [
    [{ destinationConfirmed: false }, false],
    [{ startId: "room:6108" }, false],
    [{ startId: "" }, false],
    [{}, true],
  ]) {
    const page = pageScript("index", ["touring", "viewFloor"], { ...trip, ...change });
    try {
      page.load({ viewFloor: "2", roam: "1" });
      assert.equal(page.touring.value, enabled);
      if (enabled) assert.equal(page.viewFloor.value, 1);
    } finally {
      page.dispose();
    }
  }
});

test("switching floors in a tour leaves the saved start and actual position alone", () => {
  const saved = {
    floor: 2,
    roomId: "6214",
    startFloor: 1,
    startId: "main-entry",
    position: { id: "main-entry", floor: 1 },
    destinationConfirmed: true,
  };
  const page = pageScript(
    "index",
    ["touring", "nextTourFloor", "switchFloor", "mapRoute", "initialLeg", "walkOrigin"],
    saved,
  );
  try {
    page.load({ roam: "1", viewFloor: "1", leg: "1" });
    assert.ok(page.touring.value);
    assert.equal(page.nextTourFloor.value, 2);
    assert.equal(page.initialLeg.value, 1);
    page.switchFloor(page.nextTourFloor.value);
    assert.equal(page.initialLeg.value, 0);
    assert.equal(page.mapRoute.value.floor, 2);
    assert.equal(page.walkOrigin.value.id, page.mapRoute.value.points[0].id);
    assert.equal(page.nextTourFloor.value, undefined);
    assert.deepEqual(readSession().position, saved.position);
    assert.equal(readSession().startId, saved.startId);
  } finally {
    page.dispose();
  }
});

test("opening and closing room details refreshes the first-person canvas without moving its origin", async () => {
  const page = pageScript("index", [
    "map",
    "walkOrigin",
    "selectRoom",
    "closeInspection",
    "sheetLevel",
  ]);
  let resizes = 0;
  page.map.value = { resize: () => resizes++, cancelPreview() {} };
  try {
    page.selectRoom("6107");
    await nextTick();
    await nextTick();
    assert.ok(resizes >= 1);
    assert.equal(
      page.sheetLevel.value,
      2,
      "room information opens above an active route",
    );
    const beforeClosing = resizes;
    page.closeInspection();
    await nextTick();
    await nextTick();
    assert.ok(resizes > beforeClosing);
    assert.equal(
      page.sheetLevel.value,
      0,
      "closing restores the previous sheet position",
    );
    assert.equal(page.walkOrigin.value.id, "main-entry");
  } finally {
    page.dispose();
  }
});

test("route sheet swipes resize the map and preserve route endpoints and manually viewed floor", async () => {
  const page = pageScript("index", [
    "expanded",
    "sheetLevel",
    "sheetStart",
    "sheetMove",
    "sheetEnd",
    "sheetCancel",
    "toggleSheet",
    "route",
    "map",
    "viewFloor",
    "switchFloor",
  ]);
  let sizes = 0;
  page.map.value = { resize: () => sizes++, cancelPreview() {} };
  try {
    const endpoints = readSession();
    const move = (from, to) => {
      page.sheetStart({ touches: [{ clientX: 100, clientY: from }] });
      page.sheetMove({ touches: [{ clientX: 100, clientY: to }] });
      page.sheetEnd();
    };
    assert.equal(page.expanded.value, false);
    page.switchFloor(2);
    move(500, 400);
    await nextTick();
    await nextTick();
    assert.equal(page.sheetLevel.value, 1);
    assert.equal(page.expanded.value, false);
    assert.ok(sizes > 0);
    move(400, 500);
    assert.equal(page.expanded.value, false);
    page.toggleSheet();
    assert.equal(page.expanded.value, false, "synthetic click after swipe is ignored");
    assert.equal(page.viewFloor.value, 2);
    assert.deepEqual(readSession(), endpoints);
    assert.ok(page.route.value);
  } finally {
    page.dispose();
  }
});

test("initial load and origin changes open at the actual origin in either direction", async () => {
  for (const saved of [
    {
      floor: 2,
      roomId: "6214",
      startFloor: 1,
      startId: "main-entry",
      destinationConfirmed: true,
    },
    {
      floor: 1,
      roomId: "西6102",
      startFloor: 2,
      startId: "lift-start",
      destinationConfirmed: true,
    },
  ]) {
    const page = pageScript(
      "index",
      ["session", "viewFloor", "mapRoute", "switchFloor"],
      saved,
    );
    try {
      assert.equal(page.viewFloor.value, saved.startFloor);
      page.show();
      assert.equal(page.mapRoute.value.floor, saved.startFloor);
      page.switchFloor(saved.floor);
      page.show();
      assert.equal(page.viewFloor.value, saved.floor);
      saveSession({ startFloor: saved.floor, startId: "lift-start" });
      page.show();
      await nextTick();
      assert.equal(page.mapRoute.value.floor, saved.floor);
    } finally {
      page.dispose();
    }
  }
  const page = pageScript("index", ["viewFloor", "mapRoute"], {
    floor: 2,
    roomId: "6214",
    destinationConfirmed: true,
    startId: "",
  });
  try {
    assert.equal(page.viewFloor.value, 1);
    saveSession({ startFloor: 1, startId: "main-entry" });
    page.show();
    assert.equal(
      page.viewFloor.value,
      1,
      "Confirming a first-floor origin after choosing a second-floor destination opens 1F",
    );
    assert.equal(page.mapRoute.value.points[0].id, "main-entry");
  } finally {
    page.dispose();
  }
});

test("Wi-Fi 记录读取失败时保留本次采集，恢复后合并保存，不能覆盖旧记录", () => {
  let offline = true,
    full = true;
  const saved = [{ capturedAt: "2026-01-01T00:00:00Z", SSID: "old" }];
  const page = pageScript(
    "location",
    [
      "recordSample",
      "sampleReadFailed",
      "samples",
      "loadSamples",
      "storageMessage",
      "persistSamples",
    ],
    undefined,
    {
      readWifiSamples(_, failed) {
        if (!offline) return saved.slice();
        failed();
        return [];
      },
      saveWifiSamples(items) {
        assert.equal(offline, false);
        if (full) return false;
        saved.splice(0, saved.length, ...items);
        return true;
      },
    },
  );
  try {
    page.recordSample({ SSID: "new" });
    page.loadSamples();
    assert.equal(page.sampleReadFailed.value, true);
    assert.equal(page.samples.value[0].SSID, "new");
    assert.equal(saved.length, 1);
    offline = false;
    page.loadSamples();
    assert.equal(page.sampleReadFailed.value, false);
    assert.match(page.storageMessage.value, /复制/);
    full = false;
    page.persistSamples();
    assert.equal(page.storageMessage.value, "");
    assert.deepEqual(
      saved.map((s) => s.SSID),
      ["old", "new"],
    );
  } finally {
    page.dispose();
  }
});

test("Wi-Fi field sampling labels 7F east without changing navigation and stops on page hide/unload", () => {
  let callbacks,
    starts = 0,
    stops = 0;
  const page = pageScript(
    "location",
    [
      "sampleFloorIndex",
      "sampleZoneIndex",
      "samples",
      "toggleMonitoring",
      "monitoring",
      "wifiInfo",
      "wifiMessage",
      "candidate",
    ],
    undefined,
    {
      createWifiMonitor: (options) => {
        callbacks = options;
        return {
          start() {
            starts++;
            options.onReading();
          },
          stop() {
            stops++;
          },
        };
      },
    },
  );
  try {
    const previous = readSession();
    page.sampleFloorIndex.value = 7;
    page.sampleZoneIndex.value = 1;
    page.toggleMonitoring();
    assert.equal(starts, 1);
    // Moving the annotation mid-read must not relabel the pending observation.
    page.sampleFloorIndex.value = 8;
    callbacks.onResult({ SSID: "jxnu_stu", BSSID: "48:7a:da:47:96:82" });
    assert.equal(page.samples.value.at(-1).floor, 7);
    assert.equal(page.samples.value.at(-1).zone, "east");
    assert.match(page.wifiMessage.value, /7F · 东区走廊/);
    assert.equal(page.candidate.value, null);
    assert.deepEqual(readSession(), previous);
    page.hide();
    assert.equal(page.monitoring.value, false);
    assert.equal(stops, 1);
    page.show();
    assert.equal(starts, 1, "returning must not silently resume collection");
    page.toggleMonitoring();
    callbacks.onError({ errMsg: "Wi-Fi disconnected" });
    assert.equal(page.monitoring.value, false);
    assert.equal(
      page.wifiInfo.value,
      null,
      "a failed read must not show old info as live",
    );
    assert.match(page.wifiMessage.value, /disconnected/);
    assert.equal(page.samples.value.at(-1).error, "Wi-Fi disconnected");
    page.toggleMonitoring();
    page.unload();
    assert.equal(page.monitoring.value, false);
    assert.deepEqual(readSession(), previous);
  } finally {
    page.dispose();
  }
});

test("inspecting rooms never activates navigation, including after selecting an origin", () => {
  const page = pageScript(
    "index",
    ["session", "route", "selectRoom", "inspectedRoom", "navigateToRoom", "viewFloor"],
    { floor: 1, roomId: "西6102", startId: "" },
  );
  try {
    page.selectRoom("6107");
    assert.equal(page.inspectedRoom.value.id, "6107");
    assert.equal(readSession().roomId, "西6102");
    saveCurrentPosition(1, "main-entry");
    page.show();
    assert.equal(page.route.value, null);
    assert.equal(page.session.value.destinationConfirmed, false);
    page.selectRoom("6109");
    assert.equal(page.route.value, null);
    page.navigateToRoom();
    assert.equal(page.route.value.room.id, "6109");
    assert.equal(page.session.value.destinationConfirmed, true);
    assert.equal(page.inspectedRoom.value, null);
    const existing = page.route.value;
    page.selectRoom("6107");
    assert.equal(
      page.route.value.room.id,
      existing.room.id,
      "Inspecting another room preserves the confirmed route",
    );
  } finally {
    page.dispose();
  }
});

test("explicit navigation before choosing an origin remains pending until an origin is confirmed", () => {
  const page = pageScript(
    "index",
    ["selectRoom", "navigateToRoom", "route", "walkOrigin"],
    {
      floor: 1,
      startId: "",
    },
  );
  try {
    let url;
    globalThis.uni.navigateTo = (options) => (url = options.url);
    assert.equal(page.walkOrigin.value.id, "main-entry");
    assert.equal(
      readSession().position,
      null,
      "The default viewpoint does not confirm location",
    );
    page.selectRoom("6107");
    assert.equal(page.route.value, null);
    page.navigateToRoom();
    assert.equal(readSession().destinationConfirmed, false);
    assert.equal(page.route.value, null);
    confirmLocation(url, 1, "main-entry");
    page.show();
    assert.equal(page.route.value.room.id, "6107");
  } finally {
    page.dispose();
  }
});

test("confirming an origin without an available route preserves the destination and reports the failure", () => {
  const page = pageScript(
    "index",
    ["navigateToRoom", "route"],
    { floor: 1, startId: "" },
    {
      routeBetweenFloors: (...args) => routeBetweenFloors(...args, floors, []),
    },
  );
  const toasts = [];
  globalThis.uni.showToast = ({ title }) => toasts.push(title);
  try {
    let url;
    globalThis.uni.navigateTo = (options) => (url = options.url);
    page.navigateToRoom(getFloor(2).rooms.find((room) => room.id === "6214"));
    confirmLocation(url, 1, "main-entry");
    page.show();
    assert.equal(page.route.value, null);
    assert.equal(readSession().destinationConfirmed, true);
    assert.equal(readSession().roomId, "6214");
    assert.equal(readSession().startId, "main-entry");
    assert.equal(toasts.at(-1), "位置已保存，没找到路线");
  } finally {
    page.dispose();
  }
});

test("opening a floor from the building directory preserves navigation and passes a view-only floor", () => {
  const page = pageScript("building", ["openMap"]);
  try {
    const before = readSession();
    let url;
    globalThis.uni.reLaunch = (options) => (url = options.url);
    page.openMap(2);
    assert.equal(url, "/pages/index/index?viewFloor=2");
    assert.deepEqual(readSession(), before);
  } finally {
    page.dispose();
  }
});

test("room doorways can be chosen as origins on the map without activating an unconfirmed destination", () => {
  const page = pageScript(
    "index",
    ["selectRoom", "chooseRoomStart", "route", "session", "startPoint", "navigateToRoom"],
    { floor: 1, startId: "" },
  );
  try {
    let url;
    globalThis.uni.navigateTo = (options) => (url = options.url);
    page.selectRoom("6107");
    page.chooseRoomStart();
    assert.equal(readSession().position, null);
    assert.match(url, /pointId=room%3A6107/);
    confirmLocation(url);
    page.show();
    assert.equal(readSession().startId, "room:6107");
    assert.equal(page.startPoint.value.name, "东6107门口");
    assert.equal(page.route.value, null);
    page.selectRoom("6109");
    page.navigateToRoom();
    assert.equal(
      page.route.value.points[0].x,
      getFloor(1).rooms.find((r) => r.id === "6107").doorX,
    );
    assert.equal(page.route.value.room.id, "6109");
  } finally {
    page.dispose();
  }
});

test("every mapped room-door origin routes locally and across floors with its real door coordinates", () => {
  for (const data of floors)
    for (const room of data.rooms) {
      const id = `room:${room.id}`;
      for (const destination of floors) {
        const route = routeBetweenFloors(
          data.building.floor,
          id,
          destination.building.floor,
          destination.defaultRoomId,
        );
        assert.ok(route, `${room.code} -> floor ${destination.building.floor}`);
        assert.equal(route.segments[0].points[0].x, room.doorX);
        assert.equal(route.segments[0].points[0].z, room.doorZ);
      }
    }
});

test("expanded room inspection ends with the six-second preview; collapsed inspection remains inline until closed", () => {
  const page = pageScript(
    "index",
    [
      "selectRoom",
      "onRoomPreview",
      "inspectionPhase",
      "inspectedRoom",
      "mapExpanded",
      "closeInspection",
      "route",
    ],
    { floor: 1, startId: "" },
  );
  try {
    page.mapExpanded.value = true;
    page.selectRoom("6107");
    page.onRoomPreview(null);
    assert.ok(page.inspectedRoom.value);
    for (const phase of ["zoom-in", "details", "zoom-out"]) {
      page.onRoomPreview({ roomId: "6107", phase });
      assert.equal(page.inspectionPhase.value, phase);
    }
    page.onRoomPreview(null);
    assert.equal(page.inspectedRoom.value, null);
    page.mapExpanded.value = false;
    page.selectRoom("6107");
    page.onRoomPreview(null);
    assert.ok(page.inspectedRoom.value);
    page.closeInspection();
    assert.equal(page.inspectedRoom.value, null);
    assert.equal(page.route.value, null);
  } finally {
    page.dispose();
  }
});

test("navigation immediately starts at the current position, including after an earlier journey moved it", () => {
  const page = pageScript("index", [
    "selectRoom",
    "navigateToRoom",
    "route",
    "walkOrigin",
    "mapExpanded",
    "viewFloor",
    "switchFloor",
  ]);
  try {
    saveSession({ position: { floor: 2, id: "room:6214" } });
    page.show();
    assert.equal(page.viewFloor.value, 2);
    page.switchFloor(1);
    page.selectRoom("6107");
    page.navigateToRoom();
    assert.equal(page.mapExpanded.value, false);
    assert.equal(page.walkOrigin.value.id, "room:6214");
    assert.equal(page.route.value.room.id, "6107");
    assert.equal(page.route.value.segments[0].points[0].id, "room:6214");
    assert.equal(page.viewFloor.value, 2);
    assert.equal(readSession().startFloor, 2);
    assert.equal(readSession().startId, "room:6214");
  } finally {
    page.dispose();
  }
});
test("a search navigation request uses the confirmed location directly", () => {
  const page = pageScript("index", ["mapExpanded", "route", "viewFloor"]);
  try {
    saveSession({ pendingDestination: { floor: 2, roomId: "6214" } });
    globalThis.uni.showModal = () =>
      assert.fail("search already confirmed the destination");
    page.show();
    assert.equal(page.mapExpanded.value, false);
    assert.equal(readSession().pendingDestination, null);
    assert.equal(page.route.value.room.id, "6214");
    assert.equal(page.route.value.segments[0].points[0].id, "main-entry");
    assert.equal(page.viewFloor.value, 1);
  } finally {
    page.dispose();
  }
});

test("the location page confirms a doorway and opens the 3D home at that same floor", () => {
  const page = pageScript(
    "index",
    [
      "selectRoom",
      "navigateToRoom",
      "route",
      "inspectedRoom",
      "walkOrigin",
      "mapExpanded",
      "viewFloor",
      "switchFloor",
    ],
    { floor: 1, startId: "", position: null },
  );
  try {
    let url;
    globalThis.uni.navigateTo = (options) => (url = options.url);
    page.selectRoom("6107");
    page.navigateToRoom();
    assert.equal(page.route.value, null);
    confirmLocation(url, 2, "room:6214");
    page.show();
    assert.equal(page.inspectedRoom.value, null);
    assert.equal(page.mapExpanded.value, false);
    assert.equal(page.route.value.room.id, "6107");
    assert.equal(page.route.value.segments[0].points[0].id, "room:6214");
    assert.equal(page.walkOrigin.value.id, "room:6214");
    assert.equal(page.viewFloor.value, 2);
    page.switchFloor(1);
    page.show();
    assert.equal(page.viewFloor.value, 1);
    assert.equal(readSession().position.floor, 2);
  } finally {
    page.dispose();
  }
});
test("route confirmations preserve the current plan on cancel and clear it on confirmed end", () => {
  const page = pageScript("index", [
    "selectRoom",
    "navigateToRoom",
    "route",
    "inspectedRoom",
    "mapExpanded",
    "switchFloor",
    "endNavigation",
    "session",
  ]);
  try {
    let dialog;
    globalThis.uni.showModal = (options) => {
      dialog = options;
    };
    page.switchFloor(2);
    page.selectRoom("6214");
    page.navigateToRoom();
    assert.match(dialog.content, /东6214/);
    assert.equal(page.route.value.room.id, "西6102");
    dialog.success({ cancel: true });
    assert.equal(page.route.value.room.id, "西6102");
    assert.equal(page.inspectedRoom.value.id, "6214");
    page.navigateToRoom();
    dialog.success({ confirm: true });
    assert.equal(page.route.value.room.id, "6214");
    page.switchFloor(1);
    page.selectRoom("6107");
    assert.ok(page.route.value);
    page.mapExpanded.value = true;
    page.selectRoom("6109");
    const previous = readSession();
    page.endNavigation();
    assert.match(dialog.content, /东6214/);
    assert.deepEqual(readSession(), previous);
    dialog.success({ cancel: true });
    assert.deepEqual(readSession(), previous);
    assert.equal(page.route.value.room.id, "6214");
    assert.equal(page.mapExpanded.value, true);
    page.endNavigation();
    dialog.success({ confirm: true });
    assert.equal(page.route.value, null);
    assert.equal(page.inspectedRoom.value, null);
    assert.equal(readSession().pendingDestination, null);
    assert.equal(page.mapExpanded.value, false);
    assert.equal(readSession().destinationConfirmed, false);
    assert.deepEqual(readSession().position, previous.position);
    page.show();
    assert.equal(page.route.value, null);
    page.selectRoom("6107");
    assert.equal(
      page.inspectedRoom.value.id,
      "6107",
      "After ending, map taps return to browsing",
    );
  } finally {
    page.dispose();
  }
});
test("cancelling origin picking without an active route returns to browsing, without needing to clear an origin", () => {
  const page = pageScript(
    "index",
    ["selectRoom", "navigateToRoom", "route", "mapExpanded", "inspectedRoom"],
    { floor: 1, startId: "" },
  );
  try {
    let url;
    globalThis.uni.navigateTo = (options) => (url = options.url);
    page.selectRoom("6107");
    page.navigateToRoom();
    assert.match(url, /\/pages\/location\/location\?/);
    assert.equal(page.mapExpanded.value, false);
    assert.equal(page.route.value, null);
    assert.equal(readSession().pendingDestination, null);
    page.show();
    page.selectRoom("6109");
    assert.equal(page.inspectedRoom.value.id, "6109");
    assert.equal(readSession().destinationConfirmed, false);
  } finally {
    page.dispose();
  }
});

test("the closed 1F exit and east stairs stay visible but cannot be origins or transfers, including cached selections", () => {
  const first = getFloor(1);
  for (const id of ["central", "east"]) {
    const facility = first.facilities.find((f) => f.id === `${id}-stair`);
    assert.ok(facility, "the landmark must remain in floor data");
    assert.equal(facility.kind, id === "central" ? "exit" : "stairs");
    assert.equal(
      facility.label,
      id === "central" ? "双理楼出口（门常关闭）" : "楼梯（不可通行）",
    );
    assert.equal(facility.navigationDisabled, true);
    const startId = `${id}-stair-start`;
    assert.ok(
      first.nodes.some((n) => n.id === startId),
      "adjacent corridor remains connected",
    );
    assert.equal(
      first.startPoints.some((n) => n.id === startId),
      false,
    );
    assert.equal(getOrigin(first, startId), null);
    assert.equal(routeBetweenFloors(1, startId, 1, "6108"), null);
    assert.equal(routeBetweenFloors(1, startId, 2, "6214"), null);
    const page = pageScript("location", ["selected"], {
      floor: 2,
      roomId: "6214",
      startFloor: 1,
      startId,
    });
    try {
      assert.equal(readSession().startId, "");
      assert.equal(page.selected.value, "");
      assert.equal(readSession().roomId, "6214");
    } finally {
      page.dispose();
    }
  }
  assert.deepEqual(
    floorConnections.find((c) => c.id === "central-stairs").stops.map((s) => s.floor),
    [2, 3, 4, 5, 6, 7, 8],
  );
  // Even a stale client supplying the former stair link cannot use the exit.
  const onlyClosed = [
    {
      id: "central-stairs",
      kind: "stairs",
      weight: 18,
      stops: [1, 2].map((floor) => ({ floor, nodeId: "central-stair-start" })),
    },
  ];
  assert.equal(
    routeBetweenFloors(1, "main-entry", 2, "6214", "stairs", floors, onlyClosed),
    null,
  );
  assert.equal(
    routeBetweenFloors(2, "central-stair-start", 1, "6108", "stairs", floors, onlyClosed),
    null,
  );
  assert.ok(
    getOrigin(getFloor(2), "central-stair-start"),
    "2F platform remains a local landmark",
  );
});

test("the location page accepts mapped landmarks and refuses disabled stairs", () => {
  for (const point of getFloor(1).startPoints) {
    const page = pageScript(
      "index",
      ["selectRoom", "navigateToRoom", "route", "walkOrigin"],
      { floor: 1, startId: "", position: null },
    );
    try {
      let url;
      globalThis.uni.navigateTo = (options) => (url = options.url);
      page.selectRoom("6107");
      page.navigateToRoom();
      confirmLocation(url, 1, "central-stair-start");
      assert.equal(readSession().position, null);
      confirmLocation(url, 1, point.id);
      page.show();
      assert.equal(page.walkOrigin.value.id, point.id);
      assert.equal(page.route.value.segments[0].points[0].id, point.id);
    } finally {
      page.dispose();
    }
  }
});

test("east stairs are excluded on every floor and stale 2F origins are cleared", () => {
  for (const data of floors) {
    const floor = data.building.floor;
    const id = "east-stair-start";
    assert.equal(
      data.facilities.find((f) => f.id === "east-stair").label,
      "楼梯（不可通行）",
    );
    assert.equal(
      data.startPoints.some((p) => p.id === id),
      false,
    );
    assert.equal(getOrigin(data, id), null);
    assert.equal(routeBetweenFloors(floor, id, floor, data.defaultRoomId), null);
    const page = pageScript("location", ["selected"], {
      floor,
      startFloor: floor,
      startId: id,
      roomId: data.defaultRoomId,
    });
    try {
      assert.equal(page.selected.value, "");
      assert.equal(readSession().startId, "");
    } finally {
      page.dispose();
    }
  }
});

test("shared east-stair restriction blocks accidentally enabled future-floor origins and transfers", () => {
  // Synthetic catalog only: no real 3F/4F geometry or navigation is being added.
  const catalog = [3, 4].map((floor) => {
    const base = getFloor(2);
    const nodes = base.nodes.map((node) =>
      node.id === "east-stair-start"
        ? { ...node, kind: "stairs", navigationDisabled: false }
        : node,
    );
    return {
      ...base,
      building: { ...base.building, floor },
      nodes,
      startPoints: nodes.filter((n) => ["stairs", "lift", "junction"].includes(n.kind)),
    };
  });
  const connections = [
    {
      id: "east-stairs",
      name: "test fixture",
      kind: "stairs",
      weight: 1,
      stops: [
        { floor: 3, nodeId: "east-stair-start" },
        { floor: 4, nodeId: "east-stair-start" },
      ],
    },
  ];
  for (const [from, to] of [
    [3, 4],
    [4, 3],
  ]) {
    const source = catalog.find((f) => f.building.floor === from);
    assert.equal(getOrigin(source, "east-stair-start"), null);
    assert.equal(
      routeBetweenFloors(
        from,
        "east-stair-start",
        from,
        "6214",
        "stairs",
        catalog,
        connections,
      ),
      null,
    );
    assert.equal(
      routeBetweenFloors(
        from,
        "west-stair-start",
        to,
        "6214",
        "stairs",
        catalog,
        connections,
      ),
      null,
    );
  }
});

test("小程序位置设置返回后重读，只在确认时更换起点，离开页面使迟到的读取失效", async () => {
  let count = 0,
    finish;
  const page = pageScript(
    "location",
    [
      "locateWifi",
      "afterWifiSetting",
      "wifiAction",
      "estimates",
      "selected",
      "locationStatus",
      "locating",
    ],
    undefined,
    {
      readConnectedWifi: async () => {
        count++;
        if (count === 1) throw { action: "mini", hint: "请打开小程序设置" };
        if (count === 2) return { SSID: "jxnu_stu", BSSID: "12:34:56:78:90:ab" };
        return new Promise((resolve) => {
          finish = resolve;
        });
      },
      estimateWifi: () => [
        { label: "8F · 电梯厅", floor: 8, point: "lift-start", zone: "lift" },
      ],
    },
  );
  try {
    const previous = page.selected.value;
    await page.locateWifi();
    assert.equal(page.wifiAction.value, "mini");
    page.afterWifiSetting({ detail: { authSetting: { "scope.userLocation": false } } });
    assert.equal(count, 1);
    page.afterWifiSetting({ detail: { authSetting: { "scope.userLocation": true } } });
    await nextTick();
    assert.equal(count, 2);
    assert.equal(page.estimates.value[0].point, "lift-start");
    assert.equal(page.selected.value, previous);
    const pending = page.locateWifi();
    page.hide();
    finish({ SSID: "jxnu_stu", BSSID: "12:34:56:78:90:ab" });
    await pending;
    assert.deepEqual(page.estimates.value, []);
    assert.equal(page.locating.value, false);
  } finally {
    page.dispose();
  }
});

test("七楼走廊定位只在确认后使用东6714，同一门口的本机标记与随包记录不重复显示", async () => {
  let callbacks, url;
  const info = { SSID: "jxnu_stu", BSSID: "12:34:56:78:90:ab", signalStrength: 0.88438 };
  const page = pageScript(
    "location",
    [
      "locateWifi",
      "estimates",
      "openWalk",
      "localPoints",
      "candidate",
      "confirmCandidate",
    ],
    undefined,
    {
      readConnectedWifi: async () => info,
      readWifiSamples: () => [wifiSampling.wifiMark(info, 7, "room:6714")],
      estimateWifi: (data) =>
        estimateWifi(data, {
          "391130d": [[7, "corridor", 5, null, null, "room:6714"]],
        }),
      createWifiMonitor: (options) => {
        callbacks = options;
        return { stop() {} };
      },
    },
  );
  uni.navigateTo = (params) => (url = params.url);
  try {
    const before = readSession();
    await page.locateWifi();
    assert.equal(page.localPoints.value.length, 0);
    assert.equal(page.estimates.value[0].point, "room:6714");
    page.openWalk(page.estimates.value[0]);
    assert.match(url, /viewFloor=7&walkZone=room:6714$/);
    callbacks.onResult(info);
    assert.equal(page.candidate.value.startId, "room:6714");
    assert.deepEqual(readSession(), before);
    page.confirmCandidate();
    assert.deepEqual(readSession().position, { floor: 7, id: "room:6714" });
  } finally {
    page.dispose();
  }
});

test("同名校园网的不同热点分开标记，跨楼层给出多处参考，换热点或清空后不会误用", async () => {
  let BSSID = "12:34:56:78:90:ab";
  const page = pageScript(
    "location",
    [
      "locateWifi",
      "beginMark",
      "pickPoint",
      "saveMark",
      "clearSamples",
      "samples",
      "locationStatus",
      "localPoints",
      "estimates",
      "marking",
    ],
    undefined,
    {
      readConnectedWifi: async () => ({ SSID: "jxnu_stu", BSSID, signalStrength: 62 }),
    },
  );
  uni.pageScrollTo = () => {};
  try {
    await page.locateWifi();
    assert.match(page.locationStatus.value, /没有现场记录/);
    assert.deepEqual(page.estimates.value, []);
    const initial = readSession().position;
    for (const floor of [2, 3, 3]) {
      page.beginMark();
      page.pickPoint({ floor, id: "lift-start" });
      await page.saveMark();
      assert.equal(page.marking.value, false);
      await page.locateWifi();
    }
    assert.deepEqual(
      page.localPoints.value.map((p) => p.floor),
      [3, 2],
    );
    assert.deepEqual(readSession().position, initial);
    page.beginMark();
    page.pickPoint({ floor: 7, id: "room:6713" });
    BSSID = "12:34:56:78:90:ac";
    await page.saveMark();
    assert.match(page.locationStatus.value, /变化/);
    assert.equal(page.samples.value.length, 3);
    await page.locateWifi();
    assert.equal(page.localPoints.value.length, 0);
    BSSID = "12-34-56-78-90-AB";
    await page.locateWifi();
    assert.equal(page.localPoints.value.length, 2);
    page.clearSamples();
    await page.locateWifi();
    assert.equal(page.localPoints.value.length, 0);
  } finally {
    page.dispose();
  }
});
