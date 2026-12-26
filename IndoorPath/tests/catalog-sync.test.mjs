import "./fixtures/member-storage.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { floors } from "../src/data/building.js";
import { floorConnections } from "../src/data/floorConnections.js";
import { cacheKey, decodeSnapshot } from "../src/data/catalogSnapshot.js";
import {
  liveCatalog,
  catalogNotice,
  nextCatalogReady,
  refreshCatalog,
  useGuideImage,
} from "../src/services/catalogSync.js";
import { routeBetweenFloors } from "../src/services/routing.js";

function fixture() {
  const sha256 = "a".repeat(64);
  return structuredClone({
    manifest: {
      building: {
        id: "shuangli",
        name: "双理楼",
        revision: 1,
        snapshotId: "shuangli-8f-v7",
      },
      levels: Array.from({ length: 8 }, (_, i) => ({
        floor: i + 1,
        navigable: i < 2,
        places: i < 2 ? floors[i].rooms.length : 0,
      })),
      assets: [
        {
          path: "/static/guide/door.svg",
          sha256,
          url:
            "https://studio-1.oss-cn-guangzhou.aliyuncs.com/indoorpath/guide/" +
            sha256 +
            "/door.svg",
        },
      ],
    },
    floors: floors.slice(0, 2).map((f) => ({
      building: f.building,
      nodes: f.nodes,
      edges: f.edges,
      facilities: f.facilities,
      defaultStartId: f.defaultStartId,
      defaultRoomId: f.defaultRoomId,
      rooms: f.rooms.map((r) => ({ ...r, numbered: f.numberedRooms.includes(r) })),
      startIds: f.startPoints.map((n) => n.id),
    })),
    connections: floorConnections
      .filter((c) => c.id !== "central-stairs")
      .map((c) => ({ ...c, stops: c.stops.filter((s) => s.floor <= 2) })),
    changes: [],
  });
}

test("完整快照按楼层还原起点和房间，保留跨层路径", () => {
  const model = decodeSnapshot(fixture());
  assert.equal(model.floors[0].numberedRooms.length, 29);
  const route = routeBetweenFloors(
    1,
    "main-entry",
    2,
    "6207",
    "lift",
    model.floors,
    model.connections,
  );
  assert.equal(route.transitions[0].id, "central-lift-a");
  assert.equal(route.room.code, "东6207");
});

function legacyExit(locked) {
  return {
    id: "central-stairs",
    name: "中部楼梯",
    kind: "stairs",
    locked,
    weight: 18,
    stops: [1, 2].map((floor) => ({ floor, nodeId: "central-stair-start" })),
  };
}

test("旧快照的一楼中部出口只在本层显示，保留二楼平台和门前走廊", () => {
  const raw = fixture();
  raw.connections.push(legacyExit(true));
  const first = raw.floors[0];
  Object.assign(
    first.nodes.find((n) => n.id === "central-stair-start"),
    {
      kind: "stairs",
      name: "中部楼梯口",
    },
  );
  Object.assign(
    first.facilities.find((o) => o.id === "central-stair"),
    {
      kind: "stairs",
      name: "中部楼梯",
      label: "楼梯（门常关闭）",
    },
  );
  const current = decodeSnapshot(raw);
  assert.deepEqual(current.connections, fixture().connections);
  assert.deepEqual(current.floors[0].nodes, floors[0].nodes);
  assert.deepEqual(current.floors[0].facilities, floors[0].facilities);
  assert.deepEqual(current.floors[0].edges, first.edges);
  assert.deepEqual(current.floors[1].nodes, floors[1].nodes);
  assert.equal(raw.connections.at(-1).id, "central-stairs");

  raw.manifest.levels[1].navigable = false;
  raw.floors.pop();
  raw.connections = [];
  assert.deepEqual(decodeSnapshot(raw).floors[0], current.floors[0]);
});

test("残缺楼层、错误房间锚点和开放禁用楼梯的快照不能替换本机数据", async () => {
  const writes = [];
  for (const change of [
    (x) => x.floors.pop(),
    (x) => (x.floors[0].rooms[0].anchor = "missing"),
    (x) => x.connections.push(legacyExit(false)),
    (x) => x.floors[1].startIds.push("east-stair-start"),
    (x) => x.floors[0].edges.push(["west-entry", "missing"]),
    (x) => (x.manifest.building.id = "other"),
  ]) {
    const raw = fixture();
    change(raw);
    assert.equal(
      await refreshCatalog(
        "/test",
        async (path) => (path.endsWith("manifest") ? raw.manifest : raw),
        { setStorageSync: (...args) => writes.push(args) },
      ),
      false,
    );
  }
  assert.equal(writes.length, 0);
  assert.match(catalogNotice.value, /本机地图/);
});

test("地图恢复后清除离线提示，更早的失败响应不得重新显示警告", async () => {
  let rejectOld;
  const slow = refreshCatalog(
    "test",
    () =>
      new Promise((_, reject) => {
        rejectOld = reject;
      }),
  );
  const raw = fixture();
  assert.ok(
    await refreshCatalog(
      "test",
      async (path) => (path.endsWith("manifest") ? raw.manifest : raw),
      { setStorageSync() {} },
    ),
  );
  assert.equal(catalogNotice.value, "");
  rejectOld(Error("offline"));
  assert.equal(await slow, false);
  assert.equal(catalogNotice.value, "");
});

test("同版目录可即时查询，图片出错用本地文件。浏览中下载的新版等下次进入后启用", async () => {
  const raw = fixture(),
    calls = [],
    store = new Map();
  const refresh = () =>
    refreshCatalog(
      "/test",
      async (path) => {
        calls.push(path);
        return structuredClone(path.endsWith("manifest") ? raw.manifest : raw);
      },
      { setStorageSync: (k, v) => store.set(k, v) },
    );
  assert.equal(await refresh(), true);
  assert.equal(store.get(cacheKey).floors.length, 2);
  assert.deepEqual(calls, ["/test/manifest", "/test/snapshot?snapshotId=shuangli-8f-v7"]);
  const img = useGuideImage("door.svg");
  assert.equal(img.guideSrc.value, raw.manifest.assets[0].url);
  img.fallbackGuide();
  assert.equal(img.guideSrc.value, "/static/guide/door.svg");
  const before = liveCatalog.value;
  Object.assign(raw.manifest.building, { revision: 2, snapshotId: "shuangli-v2" });
  raw.manifest.assets[0].url = "https://example.org/door.svg";
  assert.equal(await refresh(), true);
  assert.equal(useGuideImage("door.svg").guideSrc.value, "/static/guide/door.svg");
  assert.equal(nextCatalogReady.value, true);
  assert.equal(liveCatalog.value, before);
  assert.equal(store.get(cacheKey).manifest.building.revision, 2);
  assert.equal(
    await refreshCatalog(
      "/test",
      async () => {
        throw Error("offline");
      },
      {},
    ),
    false,
  );
  assert.equal(liveCatalog.value, before);
});

test("楼层数和走廊封闭信息随发布更新，楼层缺号时拒绝切换", () => {
  const raw = fixture();
  raw.manifest.levels.push({ floor: 9, label: "9F", navigable: false, places: 0 });
  raw.closedPassages = [
    { floor: 1, edge: 0, from: "西入口", to: "西端楼梯", reason: "施工" },
  ];
  const map = decodeSnapshot(raw);
  assert.equal(map.manifest.levels.length, 9);
  assert.equal(map.closedPassages[0].reason, "施工");
  raw.manifest.levels.splice(4, 1);
  assert.throws(() => decodeSnapshot(raw));
});

test("迟到的旧快照不能覆盖已缓存的新版，回退也按发布序号比较", async () => {
  const store = new Map();
  const storage = {
    getStorageSync: (key) => store.get(key),
    setStorageSync: (key, value) => store.set(key, value),
  };
  let release;
  const wait = new Promise((resolve) => {
    release = resolve;
  });
  const sync = (revision, delay) => {
    const raw = fixture();
    Object.assign(raw.manifest.building, { revision, snapshotId: "release-" + revision });
    return refreshCatalog(
      "/test",
      async (url) => {
        if (url.endsWith("/manifest")) return raw.manifest;
        await delay;
        return raw;
      },
      storage,
    );
  };
  const first = sync(3, wait);
  await sync(4);
  release();
  await first;
  assert.equal(store.get(cacheKey).manifest.building.revision, 4);
  await sync(5);
  assert.equal(store.get(cacheKey).manifest.building.revision, 5);
});

test("快速回前台时统一切换目录、地图、收藏与路网，导航栈保留旧版", async () => {
  const { resumeCatalog, leaveCatalog } = await import("../src/services/catalogSync.js");
  const { floorOptions, roomsByKey } = await import("../src/data/building.js");
  const data = await import("../src/data/building.js");
  const atlas = await import("../src/data/atlasLevels.js");
  const { versionInfo } = await import("../src/services/passages.js");
  const { refreshFavoriteRooms, favoriteRooms } = await import(
    "../src/services/favoriteRooms.js"
  );
  const store = new Map();
  const previous = globalThis.uni;
  const storage = {
    getStorageSync: (key) => store.get(key),
    setStorageSync: (key, value) => store.set(key, value),
  };
  const visits = [];
  const original = fixture();
  let pages = [
    { route: "pages/navigation/navigation" },
    { route: "pages/search/search", options: { entry: "directory" } },
  ];
  const show = (options = {}) =>
    resumeCatalog({
      base: "",
      pages: () => pages,
      reopen: (url) => visits.push(url),
      storage,
      ...options,
    });
  const raw = fixture();
  const manifest = raw.manifest;
  Object.assign(manifest.building, { revision: 6, snapshotId: "release-6" });
  const third = raw.floors[1];
  third.building.floor = 3;
  third.building.floorLabel = "3F";
  for (const room of third.rooms) room.floor = 3;
  const hall = third.rooms.find((r) => r.id === "6207");
  hall.code = "东6301";
  Object.assign(manifest.levels[2], { navigable: true, places: third.rooms.length });
  manifest.levels[1].navigable = false;
  raw.connections = raw.connections.filter((c) => c.kind === "lift");
  for (const c of raw.connections)
    for (const stop of c.stops) if (stop.floor === 2) stop.floor = 3;
  const request = async (path) => (path.endsWith("/manifest") ? manifest : raw);
  try {
    globalThis.uni = storage;
    assert.equal(await show({ base: "/test", request }), false);
    assert.equal(nextCatalogReady.value, true);
    assert.equal(data.floors[1].building.floor, 2);
    assert.equal(visits.length, 0);
    pages = pages.slice(1);
    assert.equal(await show(), true);
    assert.deepEqual(visits, ["/pages/search/search?entry=directory"]);
    assert.equal(await show(), false);
    assert.equal(visits.length, 1);
    assert.equal(versionInfo().snapshotId, "release-6");
    assert.deepEqual(
      data.floorOptions.map((f) => f.floor),
      [1, 3],
    );
    assert.notEqual(data.floorOptions, floorOptions);
    assert.notEqual(data.roomsByKey, roomsByKey);
    assert.equal(data.roomsByKey.has("2:6207"), false);
    assert.equal(data.roomsByKey.get("3:6207").code, "东6301");
    assert.equal(atlas.atlasLevels[2], data.floors[1]);
    assert.ok(atlas.atlasLevels[1].illustrative);
    assert.equal(
      routeBetweenFloors(1, "main-entry", 3, "6207", "lift").room.code,
      "东6301",
    );
    store.set("indoorpath-favorite-rooms-v1", [
      { floor: 2, id: "6207" },
      { floor: 3, id: "6207" },
    ]);
    refreshFavoriteRooms();
    assert.deepEqual(
      favoriteRooms.value.map((r) => r.code),
      ["东6301"],
    );
    const restored = original;
    Object.assign(restored.manifest.building, { revision: 7, snapshotId: "rollback-7" });
    const slow = show({
      base: "/test",
      request: async (path) => (path.endsWith("manifest") ? restored.manifest : restored),
    });
    leaveCatalog();
    assert.equal(await slow, false);
    assert.equal(versionInfo().snapshotId, "release-6");
    assert.equal(await show(), true);
    assert.equal(versionInfo().snapshotId, "rollback-7");
    assert.deepEqual(
      data.floorOptions.map((f) => f.floor),
      [1, 2],
    );
    assert.equal(data.roomsByKey.has("3:6207"), false);
    assert.equal(nextCatalogReady.value, false);
  } finally {
    globalThis.uni = previous;
  }
});

test("启动时错过缓存写入，本次联网补齐后即可展示新版，失败时保持原目录", async () => {
  const { resumeCatalog } = await import("../src/services/catalogSync.js");
  const data = await import("../src/data/building.js");
  const { versionInfo } = await import("../src/services/passages.js");
  const current = versionInfo().snapshotId;
  const raw = fixture();
  Object.assign(raw.manifest.building, { revision: 8, snapshotId: "online-8" });
  raw.floors[1].rooms.find((r) => r.id === "6207").name = "新版报告厅";
  const store = new Map();
  const storage = {
    getStorageSync: (k) => store.get(k),
    setStorageSync: (k, v) => store.set(k, v),
  };
  const visits = [];
  const show = (request) =>
    resumeCatalog({
      base: "/test",
      storage,
      request,
      pages: () => [{ route: "pages/index/index", options: { viewFloor: "2" } }],
      reopen: (url) => visits.push(url),
    });
  assert.equal(
    await show(async () => {
      throw Error("offline");
    }),
    false,
  );
  assert.equal(
    await show(async (path) =>
      path.endsWith("manifest") ? raw.manifest : { ...raw, floors: [] },
    ),
    false,
  );
  assert.equal(store.size, 0);
  assert.equal(versionInfo().snapshotId, current);
  assert.equal(
    await show(async (path) => (path.endsWith("manifest") ? raw.manifest : raw)),
    true,
  );
  assert.equal(data.roomsByKey.get("2:6207").name, "新版报告厅");
  assert.equal(versionInfo().snapshotId, "online-8");
  assert.deepEqual(visits, ["/pages/index/index?viewFloor=2"]);
});

test("连续 50 次切回前台，上一轮迟到的下载不改写缓存或重开页面", async () => {
  const { resumeCatalog, leaveCatalog } = await import("../src/services/catalogSync.js");
  const data = await import("../src/data/building.js");
  const store = new Map();
  const storage = {
    getStorageSync: (key) => store.get(key),
    setStorageSync: (key, value) => store.set(key, value),
  };
  let opens = 0;
  function show(revision, delay) {
    const raw = fixture();
    Object.assign(raw.manifest.building, { revision, snapshotId: "map-" + revision });
    raw.floors[1].rooms.find((r) => r.id === "6207").name = "报告厅 " + revision;
    return resumeCatalog({
      base: "/test",
      storage,
      pages: () => [{ route: "pages/search/search", options: { entry: "directory" } }],
      reopen: () => opens++,
      request: async (path) => {
        if (path.endsWith("/manifest")) return raw.manifest;
        await delay;
        return raw;
      },
    });
  }
  for (let i = 1; i <= 50; i++) {
    const revision = 8 + 2 * i;
    let release;
    const wait = new Promise((resolve) => {
      release = resolve;
    });
    const old = show(revision - 1, wait);
    await Promise.resolve();
    leaveCatalog();
    assert.equal(await show(revision), true);
    release();
    assert.equal(await old, false);
    assert.equal(opens, i);
    assert.equal(store.get(cacheKey).manifest.building.revision, revision);
    assert.equal(data.roomsByKey.get("2:6207").name, "报告厅 " + revision);
    assert.equal(nextCatalogReady.value, false);
  }
});

test("在登录页收到新版楼层时原地切换地图，保留输入和验证码", async () => {
  const { resumeCatalog } = await import("../src/services/catalogSync.js");
  const data = await import("../src/data/building.js");
  const raw = fixture();
  Object.assign(raw.manifest.building, { revision: 109, snapshotId: "login-109" });
  raw.floors[1].rooms.find((r) => r.id === "6207").name = "已更新的报告厅";
  let saved;
  assert.equal(
    await resumeCatalog({
      base: "/test",
      storage: {
        getStorageSync: () => saved,
        setStorageSync: (_, v) => {
          saved = v;
        },
      },
      request: async (path) => (path.endsWith("manifest") ? raw.manifest : raw),
      pages: () => [{ route: "pages/login/login" }],
      reopen: () => assert.fail("不能重新加载登录表单"),
    }),
    true,
  );
  assert.equal(data.roomsByKey.get("2:6207").name, "已更新的报告厅");
  assert.equal(nextCatalogReady.value, false);
});

test("同版旧出口缓存离线可用，联网补齐用途，导航结束后只切换一次", async () => {
  const { resumeCatalog } = await import("../src/services/catalogSync.js");
  const data = await import("../src/data/building.js");
  const raw = fixture();
  Object.assign(raw.manifest.building, { revision: 110, snapshotId: "survey-110" });
  const room = raw.floors[0].rooms[0];
  room.purpose = "更新后的用途";
  let saved = structuredClone(raw);
  saved.connections.push(legacyExit(true));
  delete saved.floors[0].rooms[0].purpose;
  let online = false;
  let downloads = 0;
  let page = "pages/login/login";
  const show = () =>
    resumeCatalog({
      base: "/test",
      storage: {
        getStorageSync: () => saved,
        setStorageSync: (_, v) => {
          saved = v;
        },
      },
      request: async (path) => {
        if (!online) throw Error("offline");
        if (path.endsWith("manifest")) return raw.manifest;
        downloads++;
        return raw;
      },
      pages: () => [{ route: page }],
      reopen: () => assert.fail("不能打断导航或重载登录页"),
    });
  assert.equal(await show(), true);
  assert.equal(
    liveCatalog.value.connections.some((c) => c.id === "central-stairs"),
    false,
  );
  assert.equal(data.roomsByKey.get("1:" + room.id).purpose, undefined);
  online = true;
  page = "pages/navigation/navigation";
  assert.equal(await show(), false);
  assert.equal(saved, raw);
  assert.equal(data.roomsByKey.get("1:" + room.id).purpose, undefined);
  page = "pages/login/login";
  assert.equal(await show(), true);
  assert.equal(data.roomsByKey.get("1:" + room.id).purpose, room.purpose);
  assert.equal(nextCatalogReady.value, false);
  assert.equal(await show(), false);
  assert.equal(downloads, 1);
});

test("旧消防图版不能通过本地缓存或服务器响应覆盖实拍门牌", async () => {
  const { readSnapshot, supersededSurvey } = await import(
    "../src/data/catalogSnapshot.js"
  );
  const raw = fixture();
  raw.manifest.building.snapshotId = "shuangli-8f-v2";
  assert.equal(supersededSurvey(raw.manifest.building.snapshotId), true);
  assert.equal(supersededSurvey("shuangli-8f-v3"), true);
  assert.equal(supersededSurvey("shuangli-8f-v4"), true);
  assert.equal(supersededSurvey("4d707328-b267-4389-9c0d-72b73248ec3c"), true);
  assert.equal(supersededSurvey("8fb1a5e8-8057-4f8c-85fc-0be24bc6c903"), true);
  assert.equal(supersededSurvey("shuangli-8f-v6"), true);
  assert.equal(supersededSurvey("3abb340d-3d51-4e14-afda-a0242e72d043"), true);
  assert.equal(supersededSurvey("shuangli-8f-v7"), false);
  assert.equal(readSnapshot({ getStorageSync: () => raw }), null);
  const calls = [];
  assert.equal(
    await refreshCatalog("/test", async (url) => {
      calls.push(url);
      return raw.manifest;
    }),
    false,
  );
  assert.deepEqual(calls, ["/test/manifest"]);
});
