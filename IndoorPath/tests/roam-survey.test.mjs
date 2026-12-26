import test from "node:test";
import assert from "node:assert/strict";
import * as Three from "three";
import { floors, getFloor } from "../src/data/building.js";
import { floorConnections } from "../src/data/floorConnections.js";
import {
  roamFloor,
  effectiveRoam,
  doorway,
  openFloor,
  modelNotice,
  levels,
  destinations,
  stops,
  nearbyStop,
  arrival,
  surveyOrigin,
} from "../src/services/roamFloors.js";
import { createWalkSpace } from "../src/services/walkSpace.js";
import { upperHall } from "../src/scene/upperInterior.js";
import { walkStartPose } from "../src/services/mapMotion.js";
import { createBuildingScene } from "../src/scene/createBuildingScene.js";
import { drawPassage, journey } from "../src/scene/verticalPassage.js";
import { estimateWifi, surveyKey } from "../src/services/wifi.js";
import survey from "../src/data/wifiSurvey.js";
import { status } from "../src/services/passages.js";
import { roamConfig, syncRoam } from "../src/services/roamConfig.js";

test("逐个回放采样库，不同读数下候选区域可站立，跨层和单次采样都不给出具体起点", () => {
  const BSSID = "10:10:10:10:10:10";
  const models = levels.map((n) => roamFloor(n));
  const spaces = models.map(createWalkSpace);
  for (const rows of Object.values(survey)) {
    const observations = { [surveyKey(BSSID)]: rows };
    for (const signalStrength of [0.884, -65, undefined, 89, 42]) {
      const candidates = estimateWifi(
        { BSSID, SSID: "jxnu_stu", signalStrength },
        observations,
        { includeHints: true },
      );
      assert.ok(candidates.length);
      for (const { floor, zone, point, single } of candidates) {
        if (candidates.length > 1 || single) assert.equal(point, null);
        const p = walkStartPose(models[floor - 1], surveyOrigin(floor, point || zone));
        assert.ok(spaces[floor - 1].canStand(p.x, p.z), floor + ":" + zone);
      }
    }
  }
});

test("同一热点覆盖六七楼时不按采样次数指定起点，七八楼中部漫游可站立", () => {
  const rows = { "391130d": survey.ab64e126 };
  for (const signalStrength of [0.884, -61, 89, undefined]) {
    const hits = estimateWifi(
      { SSID: "jxnu_stu", BSSID: "12-34-56-78-90-AB", signalStrength },
      rows,
    );
    assert.deepEqual(
      hits.map((v) => v.floor),
      [6, 7],
    );
    assert.ok(hits.every((v) => v.ambiguous && !v.point));
  }
  for (const n of levels) {
    const p = surveyOrigin(n, "central");
    assert.ok(createWalkSpace(roamFloor(n)).canStand(p.x, p.z), String(n));
  }
});

test("设备库房按实拍恢复，标为无用途的门在地图中保留但不能作为目的地", async () => {
  const { destinationFor, destinationRooms, roomsByKey } = await import(
    "../src/data/building.js"
  );
  const { routeToRoom, routeBetweenFloors, searchRooms } = await import(
    "../src/services/routing.js"
  );
  const f = getFloor(5);
  const r = f.rooms.find((r) => r.id === "西6510");
  assert.equal(r.name, "设备库房");
  assert.equal(r.verified, true);
  assert.equal(destinationRooms.length, 162);
  assert.equal(roomsByKey.get("5:西6510"), r);
  assert.ok(roamFloor(5).rooms.some((d) => d.id === r.id && !d.unmarked));
  assert.equal(searchRooms("设备库房", "all", f)[0], r);
  assert.ok(routeBetweenFloors(1, "main-entry", 5, r.id));
  const unused = { ...r, id: "west-utility", code: "无用途", name: "无用途" };
  const data = { ...f, rooms: [...f.rooms, unused] };
  const catalog = floors.map((v) => (v === f ? data : v));
  assert.ok(roamFloor(5, {}, data).rooms.some((d) => d.id === unused.id && d.unmarked));
  assert.equal(destinationFor(data, unused.id), undefined);
  assert.deepEqual(searchRooms("无用途", "all", data), []);
  for (const key of [unused.id, unused.code]) {
    assert.equal(routeToRoom(f.defaultStartId, key, data), null);
    for (const mode of ["stairs", "lift"])
      assert.equal(routeBetweenFloors(1, "main-entry", 5, key, mode, catalog), null);
  }
  assert.ok(
    routeBetweenFloors(5, "room:" + unused.id, 1, "@main-entry", "stairs", catalog),
  );
});

test("实拍漫游与地图共享楼层，门牌设置独立，副门关联同层的主门", () => {
  const original = JSON.stringify(floors);
  const all = levels.map((n) => roamFloor(n));
  assert.deepEqual(
    floors.map((f) => f.building.floor),
    [1, 2, 3, 4, 5, 6, 7, 8],
  );
  assert.equal(all.flatMap((d) => d.rooms).length, 202);
  assert.equal(all[4].rooms.find((r) => r.id === "西6509").name, "工会活动室");
  assert.equal(all[5].rooms.find((r) => r.id === "西6624").name, "阶梯教室");
  for (const d of all) {
    const ids = new Set(d.rooms.map((r) => r.id));
    assert.equal(ids.size, d.rooms.length);
    for (const r of d.rooms.filter((r) => r.primary)) {
      assert.equal(r.unmarked, !r.marked);
      assert.equal(r.name, d.rooms.find((o) => o.id === r.primary).name);
    }
  }
  const room = (n, id) =>
    roamFloor(n, {
      doors: {
        "1/6102": { mode: "unused" },
        "2/西6214": { mode: "link", target: "西6212" },
        "7/6714": { mode: "named", name: "实验工作室" },
      },
    }).rooms.find((r) => r.id === id);
  assert.equal(room(1, "6102").name, "无用途");
  assert.equal(room(2, "西6214").primary, "西6212");
  assert.equal(room(7, "6714-2").name, "实验工作室");
  assert.equal(JSON.stringify(floors), original);
  assert.ok(!all[6].rooms.some((r) => r.zone === "west"));
  assert.ok(!all[7].rooms.some((r) => r.zone === "west"));
});

test("每层从电梯厅可走到所有门和换层点，落点可站立且不会穿到室外", () => {
  for (const n of levels) {
    const data = roamFloor(n),
      space = createWalkSpace(data),
      origin = surveyOrigin(n, "lift");
    const queue = [[origin.x, origin.z]],
      visited = new Set();
    for (let i = 0; i < queue.length; i++) {
      const [x, z] = queue[i],
        key = x + ":" + z;
      if (visited.has(key) || !space.canStand(x, z)) continue;
      visited.add(key);
      queue.push([x + 0.5, z], [x - 0.5, z], [x, z + 0.5], [x, z - 0.5]);
    }
    const reached = (x, z) =>
      visited.has(Math.round(x * 2) / 2 + ":" + Math.round(z * 2) / 2);
    for (const r of data.rooms) {
      const [dx, dz] = { south: [0, 1], north: [0, -1], east: [1, 0], west: [-1, 0] }[
        r.doorSide
      ];
      assert.ok(
        [0.6, 1, 1.25, 1.5, 2].some((t) => reached(r.doorX + dx * t, r.doorZ + dz * t)),
        r.id,
      );
    }
    for (const site of stops(n)) {
      assert.ok(reached(site.x, site.z), site.id);
      for (const side of [-1, 1]) {
        const a = arrival(n, site.id, side);
        assert.ok(space.canStand(a.x, a.z));
        assert.equal(nearbyStop(n, a).id, site.id);
      }
    }
    for (const zone of ["hall", "lift", "steps", "east", "middle", "end"]) {
      const { x, z } = surveyOrigin(n, zone);
      assert.ok(space.canStand(x, z));
    }
    const end = surveyOrigin(n, "end");
    space.move(end, Math.PI / 2, 0, 1, 50);
    assert.ok(end.x < 64);
    if (n === 2) {
      assert.ok(!space.canStand(-8.25, 3.04));
      assert.ok(space.canStand(-8.25, 4.1));
    }
    if (n >= 6) assert.ok(!space.canStand(-38, -8));
  }
});

test("落点调整只改变目标楼梯最后一段平地，预览末帧与漫游到达位置一致", () => {
  const curve = roamFloor(1).facilities.find((f) => f.id === "hall-stair");
  for (const n of levels) {
    const space = createWalkSpace(roamFloor(n));
    for (const { id } of stops(n).filter((s) => s.id !== "lift")) {
      for (const from of destinations(id, n)) {
        const original = journey(id, from, n, {}, 1, curve);
        for (const cm of [-50, 100, 200]) {
          const config = { landingOffsetsCm: { [n + "/" + id]: cm } };
          const trip = journey(id, from, n, config, 1, curve);
          const end = trip.sample(1),
            p = trip.arrival;
          assert.ok(
            Math.abs(
              Math.hypot(p.x - original.arrival.x, p.z - original.arrival.z) -
                Math.abs(cm / 100),
            ) < 1e-6,
          );
          assert.ok(
            Math.hypot(end.x - p.x, end.z - p.z) < 1e-6,
            id + " " + from + "→" + n,
          );
          assert.ok(space.canStand(p.x, p.z));
          assert.equal(nearbyStop(n, p).id, id);
          const mid = trip.sample(3 / trip.duration),
            base = original.sample(3 / original.duration);
          assert.ok(
            Math.hypot(mid.x - base.x, mid.z - base.z, mid.eye - base.eye) < 1e-6,
          );
          assert.deepEqual(
            journey(id, n, from, config, 1, curve).arrival,
            journey(id, n, from, {}, 1, curve).arrival,
          );
        }
      }
    }
  }
  const change = { landingOffsetsCm: { "1/hall": 100 } };
  const down = journey("hall", 2, 1, change, 1, curve);
  assert.equal(down.arrival.z, 22);
  const bad = { landingOffsetsCm: { "1/hall": 5000 } };
  assert.equal(journey("hall", 2, 1, bad, 1, curve).arrival.z, 21);
  assert.deepEqual(
    journey(
      "central",
      3,
      4,
      { landingOffsetsCm: { "4/central": 100 } },
      1,
      null,
      true,
    ).sample(1),
    journey("central", 3, 4, {}, 1, null, true).sample(1),
  );
});

test("西梯到 5F，门厅只通 1–2F，中部从 2F 起，东端无通行选项", () => {
  assert.deepEqual(destinations("west", 5), [4]);
  assert.deepEqual(destinations("west", 6), []);
  assert.deepEqual(destinations("central", 1), []);
  assert.deepEqual(destinations("central", 2), [3]);
  assert.deepEqual(destinations("central", 8), [7]);
  assert.deepEqual(destinations("hall", 2), [1]);
  assert.deepEqual(destinations("lift", 1), [2, 3, 4, 5, 6, 7, 8]);
  for (const n of levels) assert.deepEqual(destinations("east", n), []);
  assert.equal(journey("west", 5, 6), null);
  assert.equal(journey("lift", 5, 8, { closedFloors: [8] }), null);
  assert.equal(journey("west", 4, 5, { closedLinks: ["west"] }), null);
  assert.equal(journey("central", 4, 6), null);
});

test("电梯开门可见目的层梯段，八楼保留实拍可见的上行段", () => {
  for (const to of levels) {
    for (const side of [-1, 1]) {
      const treads = [];
      const noop = () => {};
      drawPassage(
        {
          quad: noop,
          box: noop,
          slab: noop,
          board: noop,
          lamp: noop,
          exitSign: noop,
          rod: noop,
          wall: noop,
          panel(face, x, y, z, width, height, color, kind, texture) {
            if (["tread", "riser", "worn"].includes(texture)) treads.push({ z, y });
          },
        },
        journey("lift", to === 1 ? 8 : 1, to, {}, side),
      );
      const center = -arrival(to, "lift", side).z;
      assert.equal(
        treads.filter(({ z, y }) => z > center && y > 0.31 && y < 2.15).length,
        to > 1 ? 12 : 0,
      );
      assert.equal(
        treads.filter(({ z, y }) => z < center && y < 0.31 && y > -1.53).length,
        to >= 3 ? 12 : 0,
      );
    }
  }
});

test("上下楼梯双向连续，跨层没有瞬移或穿过未开启的轿厢门", () => {
  const curve = getFloor(1).facilities.find((f) => f.id === "hall-stair");
  for (const [id, a, b] of [
    ["west", 4, 5],
    ["central", 7, 8],
    ["hall", 1, 2],
    ["lift", 1, 8],
  ]) {
    for (const [from, to] of [
      [a, b],
      [b, a],
    ]) {
      const trip = journey(id, from, to, {}, -1, curve);
      let last = trip.sample(0);
      for (let i = 1; i <= 240; i++) {
        const p = trip.sample(i / 240);
        assert.ok(Math.hypot(p.x - last.x, p.z - last.z, p.eye - last.eye) < 0.28);
        if (id === "lift") {
          if (Math.abs(p.x) < 0.1) assert.ok(p.open > 0.94);
          if (p.floor !== last.floor) assert.equal(p.open, 0);
        } else {
          assert.ok((p.eye - last.eye) * (to - from) >= -1e-7);
        }
        last = p;
      }
      if (id === "lift") assert.equal(last.floor, to);
      else assert.ok(Math.abs(last.eye - trip.sample(0).eye) > 3.6);
    }
  }
});

test("所有楼层在真实标签回调下进入第一人称，场景及换层可反复释放", () => {
  let frames = 0;
  class Renderer {
    setPixelRatio() {}
    setSize() {}
    setClearColor() {}
    dispose() {}
    render(scene, camera) {
      scene.updateMatrixWorld(true);
      assert.equal(camera.isPerspectiveCamera, true);
      assert.ok(camera.position.toArray().every(Number.isFinite));
      frames++;
    }
  }
  for (const n of levels) {
    const scene = createBuildingScene(
      { ...Three, WebGLRenderer: Renderer },
      {},
      390,
      640,
      1,
      {
        floorData: roamFloor(n),
        labels: (list) => assert.deepEqual(list, []),
      },
    );
    scene.setWalkOrigin(surveyOrigin(n, "lift"));
    const transfer = journey("lift", n, n === 8 ? 1 : 8);
    scene.setPassage(transfer, 0.5);
    scene.setPassage(null);
    scene.dispose();
  }
  assert.ok(frames >= 24);
});

test("漫游配置只采纳较新版本，管理端紧急封闭优先", async () => {
  const record = { revision: 2, closedFloors: [5], closedLinks: [], doors: {} };
  await syncRoam("/test", async () => record);
  await syncRoam("/test", async () => ({ ...record, revision: 1, closedFloors: [] }));
  assert.deepEqual(roamConfig.value.closedFloors, [5]);
  status.value = { closed: { "floor:4": "维修", "connector:central-lifts": "维修" } };
  assert.deepEqual(destinations("lift", 7, roamConfig.value), []);
  assert.deepEqual(destinations("central", 6, roamConfig.value), [7]);
  status.value = null;
  assert.equal(destinations("lift", 7, roamConfig.value).length, 6);
});

test("视频及六、七楼补采合计 264 条记录、28 个热点，单次命中、缺失地址和不同网络不猜起点", () => {
  assert.equal(Object.keys(survey).length, 28);
  assert.equal(
    Object.values(survey)
      .flat()
      .reduce((sum, r) => sum + r[2], 0),
    264,
  );
  const info = { SSID: "jxnu_stu", BSSID: "12-34-56-78-90-AB", signalStrength: 86 };
  const index = {
    "391130d": [
      [7, "end", 4, 60, 71],
      [8, "steps", 2, 64, 90],
      [8, "lift", 8, 80, 99],
    ],
  };
  assert.deepEqual(
    estimateWifi(info, index).map((r) => r.floor),
    [8, 7],
  );
  assert.deepEqual(estimateWifi({ ...info, SSID: "other" }, index), []);
  assert.deepEqual(estimateWifi({ ...info, BSSID: "02:00:00:00:00:00" }, index), []);
  assert.deepEqual(estimateWifi(info, { "391130d": [[5, "end", 1, 86, 86]] }), []);
  assert.equal(
    estimateWifi(info, { "391130d": [[1, "lift", 3, 57, 89]] })[0].point,
    "lift-start",
  );
});

test("六楼东中西走廊的补采不指定门牌，跨层热点保留六、七楼候选及原有观测", () => {
  const info = { SSID: "jxnu_stu", BSSID: "12-34-56-78-90-AB" };
  const six = roamFloor(6);
  const space = createWalkSpace(six);
  const shared = survey.ab64e126;
  assert.deepEqual(
    shared.map(([floor, zone, count]) => [floor, zone, count]),
    [
      [6, "lift", 2],
      [7, "steps", 3],
      [7, "lift", 8],
      [7, "east", 5],
      [6, "west", 3],
    ],
  );
  for (const [key, count, label, zone] of [
    ["31dbbc59", 7, "东区走廊", "corridor"],
    ["ba5f9132", 1, "东区走廊", "corridor"],
    ["9f854b62", 2, "中部走廊", "central"],
    ["ab64e126", 3, "西区走廊或电梯厅", "west"],
  ]) {
    const rows = { "391130d": survey[key] };
    if (count === 1) assert.deepEqual(estimateWifi(info, rows), []);
    for (const signalStrength of [0.88438, 58, 99, -62, undefined]) {
      const hits = estimateWifi({ ...info, signalStrength }, rows, {
        includeHints: true,
      });
      const hit = hits.find((r) => r.floor === 6);
      assert.equal(hit.zone, zone);
      assert.equal(hit.label, "6F · " + label);
      assert.equal(hit.score, Math.sqrt(count));
      assert.equal(hit.single, count === 1);
      assert.ok(hits.every((r) => !r.point));
      assert.equal(hits.length, zone === "west" ? 2 : 1);
      if (zone === "west")
        assert.match(hits.find((r) => r.floor === 7).label, /电梯厅或东区走廊入口/);
      const pose = surveyOrigin(6, hit.zone);
      assert.ok(space.canStand(pose.x, pose.z));
      assert.ok(
        zone === "west"
          ? pose.x < -8 && pose.z === -8
          : zone === "central"
            ? pose.x === -4 && Math.abs(pose.z) < 7
            : pose.x > 0 && pose.z === 7.5,
      );
    }
  }
});

test("七楼补采的三组热点只给出有依据的门牌，信号量纲不影响判断", () => {
  const info = { SSID: "jxnu_stu", BSSID: "12-34-56-78-90-AB" };
  const data = roamFloor(7);
  const space = createWalkSpace(data);
  for (const [key, count, point] of [
    ["7bcf786", 5, "room:6714"],
    ["e52fce60", 8, null],
    ["768b94f6", 9, null],
  ]) {
    const rows = { "391130d": survey[key] };
    for (const signalStrength of [0.88438, 88, -62, undefined]) {
      const results = estimateWifi({ ...info, signalStrength }, rows);
      assert.equal(results.length, 1);
      const [area] = results;
      assert.equal(area.floor, 7);
      assert.equal(area.score, Math.sqrt(count));
      assert.equal(area.point, point);
      assert.equal(area.label, "7F · 东区走廊" + (point ? "（东6714附近）" : ""));
      const pose = walkStartPose(data, surveyOrigin(7, area.point || area.zone));
      assert.ok(space.canStand(pose.x, pose.z));
      assert.equal(pose.x, point ? data.rooms.find((r) => r.id === "6714").doorX : 28);
    }
  }
  const stale = { "391130d": [[7, "corridor", 5, null, null, "room:6716"]] };
  assert.equal(estimateWifi(info, stale)[0].point, null);
  assert.equal(estimateWifi(info, stale)[0].label, "7F · 东区走廊");
});

test("IMG_2182 七楼门牌以现场为准，双门只收录一次，导航停在有牌的门", async () => {
  const { searchRooms, routeBetweenFloors } = await import("../src/services/routing.js");
  const d = getFloor(7),
    model = roamFloor(7);
  for (const [z, codes] of [
    [5.8, ["6710", "6710", "6712", "6712", "6714", "6714"]],
    [9.2, ["6713", "6715", "6715", "6717", "6717", "6719"]],
  ]) {
    const row = model.rooms
      .filter((r) => r.doorZ === z && !r.unmarked && !r.id.startsWith("wc-"))
      .sort((a, b) => a.doorX - b.doorX);
    assert.deepEqual(
      row.map((r) => r.code),
      codes.map((n) => "东" + n),
    );
  }
  assert.equal(model.rooms.find((r) => r.id === "6710-3").unmarked, true);
  assert.equal(searchRooms("6713", "all", d)[0].name, "实验中心办公室");
  assert.deepEqual(searchRooms("6716", "all", d), []);
  assert.equal(routeBetweenFloors(1, "main-entry", 7, "6716"), null);
  for (const id of ["6710", "6712", "6714", "6715", "6717"]) {
    assert.equal(searchRooms(id, "all", d).length, 1);
    const main = routeBetweenFloors(1, "main-entry", 7, id),
      second = routeBetweenFloors(7, "east-end", 7, id);
    assert.equal(main.room.doorX, d.rooms.find((r) => r.id === id).doorX);
    assert.equal(second.room.entranceId, id + "-2");
    assert.equal(second.room.marked, true);
    assert.doesNotMatch(JSON.stringify(second.segments), /无牌侧门/);
  }
});

test("旧版七楼漫游设置离线校正两扇门的归属，楼层封闭保持不变", async () => {
  const saved = globalThis.uni;
  globalThis.uni = {
    getStorageSync: (k) =>
      k === "indoorpath-walk-v1"
        ? {
            revision: 8,
            closedFloors: [5],
            closedLinks: ["west"],
            doors: {
              "7/6716-2": { mode: "link", target: "6716" },
              "7/6714": { mode: "named", name: "测试" },
              "7/6713-2": { mode: "unused" },
              "6/6610": { mode: "unused" },
            },
          }
        : null,
  };
  try {
    const c = (await import("../src/services/roamConfig.js?cache=7")).roamConfig.value;
    assert.deepEqual(c.closedFloors, [5]);
    assert.deepEqual(c.closedLinks, ["west"]);
    assert.deepEqual(c.doors, {
      "7/6714-2": { mode: "link", target: "6714" },
      "7/6712": { mode: "named", name: "测试" },
      "6/6610": { mode: "unused" },
    });
  } finally {
    globalThis.uni = saved;
  }
});

test("单条现场观测仅供地图核对，信号量纲变化不删除任何楼层", () => {
  const info = { SSID: "jxnu_stu", BSSID: "12-34-56-78-90-AB" };
  const rows = { "391130d": [[3, "lift", 1, 50, 50]] };
  const [hint] = estimateWifi(info, rows, { includeHints: true });
  assert.equal(hint.floor, 3);
  assert.equal(hint.single, true);
  assert.equal(hint.point, null);
  rows["391130d"].push([4, "middle", 2, 80, 90]);
  for (const signalStrength of [-65, 0.98, 99, undefined])
    assert.deepEqual(
      estimateWifi({ ...info, signalStrength }, rows)
        .map((e) => e.floor)
        .sort(),
      [3, 4],
    );
});

test("二至八楼现场门牌同步到目录、检索、跨层导航及实景漫游", async () => {
  const { searchRooms, routeBetweenFloors } = await import("../src/services/routing.js");
  for (const [n, id, code, name] of [
    [2, "西6201", "西6201", "团委办公室"],
    [2, "西6204", "西6204", "值班室"],
    [2, "西6210", "西6210", "教务资料室"],
    [2, "西6211", "西6211", "党政办公室"],
    [2, "西6212", "西6212", "网络配电间"],
    [2, "西6213", "西6213", "教务办公室"],
    [2, "西6214", "西6214", "教务库房"],
    [2, "西6215", "西6215", "社会服务办公室"],
    [2, "6213", "东6213", "学习指导室"],
    [3, "西6304", "西6304", "教师办公室"],
    [3, "西6305", "西6305", "教师办公室"],
    [3, "西6307", "西6307", "教师办公室"],
    [3, "西6311", "西6311", "教师办公室"],
    [4, "西6402", "西6402", "学术研讨室"],
    [4, "西6404", "西6404", "教师办公室"],
    [4, "西6408", "西6408", "学术研讨室"],
    [4, "西6411", "西6411", "航空职业教育研究院"],
    [5, "西6502", "西6502", "档案室"],
    [5, "西6504", "西6504", "档案室"],
    [6, "6616", "东6616", "工程软件研发中心"],
    [6, "6617", "东6617", "智慧教室"],
    [3, "6316", "东6316", "多功能报告厅"],
    [3, "西6306", "西6306", "教师办公室"],
    [4, "6419", "东6419", "通用机房"],
    [4, "西6414", "西6414", "设备库房"],
    [4, "西6409", "西6409", "学术研讨室"],
    [5, "西6506", "西6506", "教师休息室（男）"],
    [5, "西6508", "西6508", "教师休息室（女）"],
    [6, "6610", "西6610", "工作室"],
    [6, "西6624", "西6624", "阶梯教室"],
    [7, "6713", "东6713", "实验中心办公室"],
    [8, "6813", "东6813", "信息安全工作室"],
    [8, "6816", "东6816", "工作室"],
    [3, "6314", "东6314", "教师办公室"],
    [3, "6315", "东6315", "教师办公室"],
    [4, "6417", "东6417", "设备维修间"],
    [4, "6416", "东6416", "通用机房"],
    [5, "西6510", "西6510", "设备库房"],
    [5, "6511", "东6511", "智慧教室"],
    [8, "6818", "东6818", "工作室"],
    [8, "6821", "东6821", "工作室"],
  ]) {
    const f = getFloor(n);
    const list = searchRooms(code, "all", f);
    assert.equal(list.length, 1);
    const room = list[0];
    assert.equal(room.verified, true, id);
    assert.match(room.source, /IMG_21\d{2} \d{2}:\d{2}/);
    assert.ok(searchRooms(name, "all", f).includes(room));
    const door = roamFloor(n).rooms.find((d) => d.id === id);
    assert.deepEqual(
      [room.id, room.name, door.code, door.name, door.brass],
      [id, name, code, name, false],
    );
    for (const mode of ["stairs", "lift"]) {
      const r = routeBetweenFloors(1, "main-entry", n, id, mode);
      assert.deepEqual([r.room.code, r.room.name], [code, name]);
      assert.ok(r.transitions.length);
    }
  }
  for (const n of [3, 6, 7, 8]) {
    assert.equal(
      getFloor(n).building.furniture.filter((r) => r.kind === "tea").length,
      1,
    );
    assert.deepEqual(getFloor(n).building.furniture, roamFloor(n).building.furniture);
  }
  for (const [n, id] of [
    [3, "6316"],
    [4, "6415"],
    [3, "西6302"],
    [4, "6419"],
    [6, "6612"],
    [6, "6614"],
    [6, "6617"],
    [6, "6619"],
    [8, "6816"],
    [8, "6819"],
    [8, "6821"],
    [2, "6210"],
    [2, "6211"],
    [2, "6212"],
  ]) {
    const d = roamFloor(n).rooms.find((r) => r.id === id + "-2");
    assert.equal(d.unmarked, false);
    assert.equal(d.primary, id);
  }
});

test("实拍短号与地图编号指向同一个入口，未确认的牌面继续列在巡检中", async () => {
  const { searchRooms, routeBetweenFloors } = await import("../src/services/routing.js");
  const walk = roamFloor(1);
  for (const [number, name] of [
    ["104", "校企联合实验室"],
    ["105", "产教融合实验室"],
    ["106", "综合服务中心"],
    ["107", "学术报告厅"],
    ["108", "元宇宙实验室"],
    ["109", "智能感知实验室"],
    ["110", "算力中心"],
    ["111", "联合技术研发中心"],
    ["113", "智能信息处理实验室"],
  ]) {
    const id = "6" + number;
    const r = walk.rooms.find((item) => item.id === id);
    assert.deepEqual([r.code, r.plateCode, r.name], ["东" + id, number, name]);
    assert.equal(r.verified, id !== "6108");
    for (const term of [r.code, number, "东" + number, name]) {
      assert.equal(searchRooms(term, "all", getFloor(1))[0].id, id);
    }
    const route = routeBetweenFloors(2, "lift-start", 1, id, "lift");
    assert.equal(route.room.anchor, r.anchor);
    assert.equal(route.room.name, name);
  }
  assert.equal(searchRooms("教务办公室", "all", getFloor(1)).length, 0);
  for (const id of ["西6301", "西6303"]) {
    const r = roamFloor(3).rooms.find((item) => item.id === id);
    assert.deepEqual([r.name, r.verified], ["办公室", true]);
  }
  const washrooms = floors.flatMap((f) => f.rooms.filter((r) => r.id.startsWith("wc-")));
  assert.equal(washrooms.length, 26);
  assert.deepEqual(
    washrooms.filter((r) => !r.verified).map((r) => [r.floor, r.code]),
    [
      [2, "东女厕"],
      [8, "东女厕"],
    ],
  );
  for (const r of washrooms.filter((r) => r.verified))
    assert.match(r.source, /IMG_21\d\d \d\d:\d\d/);
});

test("二楼办公室不沿用旧部门，西6216保留待核实状态", async () => {
  const { searchRooms } = await import("../src/services/routing.js");
  const floor = getFloor(2);
  for (const id of ["西6203", "西6205", "西6206", "西6207", "西6208", "西6209"]) {
    const room = floor.rooms.find((r) => r.id === id);
    assert.equal(room.name, "办公室");
    assert.equal(room.verified, true);
    assert.equal(roamFloor(2).rooms.find((r) => r.id === id).unmarked, false);
  }
  assert.equal(floor.rooms.find((r) => r.id === "西6216").purposeUncertain, true);
  const westEnd = (edit) =>
    roamFloor(2, { doors: { "2/西6216": edit } }).rooms.find((r) => r.id === "西6216");
  assert.equal(westEnd().name, "用途待核实");
  assert.equal(westEnd().unmarked, true);
  assert.equal(westEnd({ mode: "unused" }).name, "无用途");
  const named = westEnd({ mode: "named", name: "测试门牌" });
  assert.equal(named.name, "测试门牌");
  assert.equal(named.unmarked, false);
  for (const old of ["研究生培养", "院长办公室", "茶水间", "书记办公室"])
    assert.deepEqual(searchRooms(old, "all", floor), []);
});

test("楼层和跨层预览的窗框、窗台和墙饰避开门框，二楼窗户在电梯侧墙", () => {
  for (const n of levels.slice(1)) {
    const data = roamFloor(n);
    for (const transit of [false, true]) {
      const fixtures = [];
      const windows = [];
      const noop = () => {};
      upperHall(
        data,
        {
          slab: noop,
          wall: noop,
          rod: noop,
          quad: noop,
          lamp: noop,
          box: (x, y, z, w, h, d) => fixtures.push({ x, y, z, w, h, d }),
          board: (face, x, y, z, w, h) => {
            if (face === "S") fixtures.push({ x, y: y + h / 2, z, w, h, d: 0.15 });
          },
          panel: (face, x, y, z, w, h, color, material, texture) => {
            if (texture === "campus" && z < 0) windows.push(face);
          },
        },
        transit,
      );
      assert.deepEqual(windows, [n === 2 ? "W" : "S"]);
      for (const r of data.rooms.filter((d) => d.doorSide === "south" && d.doorZ < 0))
        assert.ok(
          !fixtures.some(
            (f) =>
              Math.abs(f.x - r.doorX) < f.w / 2 + 1.33 / 2 &&
              Math.abs(f.z - r.doorZ) < f.d / 2 + 0.23 &&
              f.y - f.h / 2 < 3.1,
          ),
          r.id,
        );
    }
  }
});

test("西6502和西6504各有独立入口，跨层路线到达选定门口", async () => {
  const { searchRooms, routeBetweenFloors } = await import("../src/services/routing.js");
  const archives = searchRooms("档案室", "all", getFloor(5));
  assert.deepEqual(archives.map((r) => r.code).sort(), ["西6502", "西6504"]);
  const doors = roamFloor(5).rooms;
  assert.ok(!doors.some((r) => r.id === "西6502-2"));
  for (const [id, x] of [
    ["西6502", -53],
    ["西6504", -38.5],
  ]) {
    const door = doors.find((r) => r.id === id);
    assert.ok(!door.primary && !door.unmarked);
    const node = getFloor(5).nodes.find((n) => n.id === door.anchor);
    assert.equal(node.name, id + "前走廊");
    for (const mode of ["stairs", "lift"]) {
      for (const n of [1, 8]) {
        const trip = routeBetweenFloors(n, getFloor(n).defaultStartId, 5, id, mode);
        const p = trip.segments.at(-1).points.at(-1);
        assert.deepEqual([p.x, p.z], [x, -9.7]);
      }
    }
  }
});

test("旧漫游缓存对照实拍迁移五楼库房和八楼主副门，保留关联目标", async () => {
  const saved = globalThis.uni;
  const prior = {
    revision: 5,
    closedFloors: [],
    closedLinks: ["west"],
    doors: {
      "5/west-utility": { mode: "named", name: "设备间" },
      "8/6814-2": { mode: "link", target: "6814" },
      "8/6816": { mode: "named", name: "交流室" },
      "8/6819-2": { mode: "link", target: "6819" },
    },
  };
  globalThis.uni = {
    getStorageSync: (key) => (key === "indoorpath-walk-v2" ? prior : null),
  };
  try {
    const cfg = (await import("../src/services/roamConfig.js?cache=8")).roamConfig.value;
    assert.deepEqual(cfg.doors, {
      "5/西6510": { mode: "named", name: "设备间" },
      "8/6816-2": { mode: "link", target: "6816" },
      "8/6818": { mode: "named", name: "交流室" },
      "8/6821-2": { mode: "link", target: "6821" },
    });
    assert.deepEqual(cfg.closedLinks, ["west"]);
    globalThis.uni.getStorageSync = (key) => (key === "indoorpath-walk-v3" ? cfg : null);
    const current = (await import("../src/services/roamConfig.js?cache=8new")).roamConfig
      .value;
    assert.deepEqual(current.doors, cfg.doors);
  } finally {
    globalThis.uni = saved;
  }
});

test("离线漫游保留五楼原副门的设置和指向它的关联", async () => {
  const saved = globalThis.uni;
  globalThis.uni = {
    getStorageSync: (key) =>
      key === "indoorpath-walk-v2"
        ? {
            revision: 3,
            closedLinks: ["lift"],
            closedFloors: [8],
            doors: {
              "5/西6502-2": { mode: "named", name: "第二档案室" },
              "5/西6501": { mode: "link", target: "西6502-2" },
            },
          }
        : null,
  };
  try {
    const cfg = (await import("../src/services/roamConfig.js?cache=5")).roamConfig.value;
    assert.deepEqual(cfg.doors, {
      "5/西6504": { mode: "named", name: "第二档案室" },
      "5/西6501": { mode: "link", target: "西6504" },
    });
    assert.deepEqual(cfg.closedLinks, ["lift", "lift-a", "lift-b"]);
    assert.deepEqual(cfg.closedFloors, [8]);
  } finally {
    globalThis.uni = saved;
  }
});

function publishedMap() {
  return structuredClone({
    floors: floors.map((d) => ({ ...d })),
    connections: floorConnections,
  });
}

test("一楼西走廊收窄后，门厅弧梯仍能双向走通，保留地图改动和封闭设置", () => {
  const pub = publishedMap();
  const lower = pub.floors[0];
  const { building } = lower;
  building.customLayout = true;
  building.corridors.forEach((c, i) => (c.id ??= "slab-" + i));
  Object.assign(building.corridors[0], { z: -8.1, depth: 3.2, name: "走廊" });
  building.furniture = [{ kind: "bin", x: -18.91, z: 2.475, width: 1.81, depth: 1.55 }];
  const config = { ...effectiveRoam({}, pub), surveyFloors: pub.floors };
  assert.deepEqual(config.closedFloors, []);
  const model = roamFloor(1, config);
  assert.ok(model.roamModel);
  assert.equal(model.building.customLayout, true);
  assert.equal(model.building.corridors[0].depth, 3.2);
  const space = createWalkSpace(model);
  assert.ok(!space.canStand(-13.95, 13.6));
  assert.ok(!space.canStand(-17.85, 2.475));
  assert.ok(space.canStand(-38, -8));
  const doors = model.rooms.filter((r) => r.zone === "west" && r.doorZ === -6.3);
  assert.equal(doors.length, 9);
  for (const d of doors) {
    const p = { x: d.doorX, z: -8 };
    space.move(p, Math.PI, 0, 1, 1.3);
    assert.ok(Math.abs(p.z - d.doorZ) <= 0.401, d.id);
    space.move(p, Math.PI, 0, 1, 1);
    assert.ok(p.z < d.doorZ - 0.3);
  }
  const curve = lower.facilities.find((f) => f.id === "hall-stair");
  for (const from of [1, 2]) {
    const to = 3 - from;
    assert.deepEqual(destinations("hall", from, config), [to]);
    const start = arrival(from, "hall");
    const walk = createWalkSpace(roamFloor(from, config));
    assert.ok(walk.canStand(start.x, start.z));
    const yaw = from === 1 ? 0 : Math.PI;
    walk.move(start, yaw, 0, 1, 0.55);
    assert.deepEqual(doorway(from, start, yaw, 1), { id: "hall", to });
    assert.ok(journey("hall", from, to, config, 1, curve));
  }
  assert.deepEqual(destinations("west", 1, config), [2]);
  assert.deepEqual(destinations("west", 5, config), [4]);
  assert.ok(destinations("lift", 2, config).includes(1));
  for (const blocked of [
    effectiveRoam({ closedFloors: [1] }, pub),
    effectiveRoam({ closedLinks: ["hall"] }, pub),
    effectiveRoam({}, pub, { "connector:hall-stairs": "维修" }),
    effectiveRoam({}, pub, { "floor:2": "维修" }),
  ]) {
    assert.deepEqual(destinations("hall", 1, blocked), []);
    assert.deepEqual(destinations("hall", 2, blocked), []);
    assert.equal(modelNotice(2, blocked, "hall"), "");
  }
  pub.connections.find((c) => c.id === "hall-stairs").locked = true;
  assert.deepEqual(destinations("hall", 2, effectiveRoam({}, pub)), []);
});

test("门厅或固定设施与实景不符时阻止换层，模型不匹配和临时封闭分开记录", () => {
  for (const edit of [
    (d) => (d.building.corridors.find((c) => c.id === "entrance-hall").x += 1),
    (d) => (d.building.corridors[0].z += 2),
    (d) => (d.facilities.find((f) => f.id === "hall-stair").curve[0].z -= 1),
    (d) => (d.facilities = d.facilities.filter((f) => f.id !== "hall-stair")),
    (d) => (d.facilities.find((f) => f.id === "lift-a").x += 1),
  ]) {
    const pub = publishedMap();
    const d = pub.floors[0];
    d.building.customLayout = true;
    edit(d);
    const config = effectiveRoam({}, pub);
    assert.deepEqual(config.closedFloors, []);
    assert.deepEqual(config.unmodelledFloors, [1]);
    assert.equal(modelNotice(1, config), "1F 实景模型待更新");
    assert.equal(modelNotice(2, config, "hall"), "1F 实景模型待更新");
    assert.equal(modelNotice(2, { ...config, closedLinks: ["hall"] }, "hall"), "");
    assert.ok(!openFloor(1, config));
    assert.ok(!roamFloor(1, config, d).roamModel);
    assert.deepEqual(destinations("hall", 2, config), []);
  }
});

test("试走使用已发布地图的门牌、可停楼层和临时限制，不污染保存的设置", () => {
  const pub = publishedMap();
  pub.floors[2].rooms.find((r) => r.id === "6316").name = "新的门牌";
  pub.floors[7].building.customLayout = true;
  pub.connections.find((c) => c.id === "central-stairs").locked = true;
  for (const lift of pub.connections.filter((c) => c.kind === "lift"))
    lift.stops = lift.stops.filter((s) => s.floor !== 7);
  const saved = { closedFloors: [5], closedLinks: [], doors: {} };
  const settings = {
    ...effectiveRoam(saved, pub, { "floor:4": "维修", "connector:west-stairs": "关闭" }),
    surveyFloors: pub.floors,
  };
  assert.equal(
    roamFloor(3, settings).rooms.find((r) => r.id === "6316").name,
    "新的门牌",
  );
  assert.deepEqual(destinations("lift", 2, settings), [1, 3, 6]);
  assert.deepEqual(destinations("lift", 7, settings), []);
  assert.deepEqual(destinations("west", 2, settings), []);
  assert.deepEqual(destinations("central", 2, settings), []);
  assert.deepEqual(saved, { closedFloors: [5], closedLinks: [], doors: {} });
  assert.deepEqual(destinations("west", 2, effectiveRoam(saved, pub)), [1, 3]);
  assert.equal(getFloor(3).rooms.find((r) => r.id === "6316").name, "多功能报告厅");
  const d = roamFloor(3, {
    doors: {
      "3/6316-2": { mode: "named", name: "研讨厅" },
      "3/6314": { mode: "link", target: "6316-2" },
    },
  });
  assert.equal(d.rooms.find((r) => r.id === "6314").name, "研讨厅");
});
