// Exercise the packaged API with an isolated database and test-only signing key.
// No connection to the running dev backend or access to local MySQL credentials.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { generateKeyPairSync, sign } from "node:crypto";
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath, pathToFileURL } from "node:url";
import { decodeSnapshot } from "../src/data/catalogSnapshot.js";
import { routeBetweenFloors } from "../src/services/routing.js";
import { describeTrip, reviewTrip } from "../src/services/tripRecovery.js";

const jar =
  process.argv[2] ??
  fileURLToPath(
    new URL("../../IndoorPath-bac/target/indoorpath-api.jar", import.meta.url),
  );
const dir = mkdtempSync(join(tmpdir(), "indoorpath-api-test-"));
const keyPath = join(dir, "public.pem");
const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
writeFileSync(keyPath, publicKey.export({ type: "spki", format: "pem" }));
const encode = (data) => Buffer.from(JSON.stringify(data)).toString("base64url");
const issuer = "https://test.example";
const claims = {
  iss: issuer,
  sub: "integration",
  aud: "indoorpath-api",
  exp: Math.floor(Date.now() / 1000) + 120,
  scope: "map:admin",
};
const payload = encode({ alg: "RS256" }) + "." + encode(claims);
const auth =
  "Bearer " +
  payload +
  "." +
  sign("sha256", Buffer.from(payload), privateKey).toString("base64url");
import { modelFixture } from "./fixtures/model-stream.mjs";
import { routeCard } from "../src/services/guideRequest.js";
import { status as passageState } from "../src/services/passages.js";
const model = process.env.TEST_REDIS_PORT ? await modelFixture() : null;
const modelLimit = 26;
const child = spawn(
  "java",
  [
    "-jar",
    jar,
    "--server.address=127.0.0.1",
    "--server.port=0",
    "--spring.profiles.active=local",
    "--spring.config.location=classpath:/",
    "--indoorpath.security.issuer=" + issuer,
    "--indoorpath.security.public-key=" + pathToFileURL(keyPath),
  ],
  {
    env: {
      PATH: process.env.PATH,
      JAVA_HOME: process.env.JAVA_HOME,
      TMPDIR: process.env.TMPDIR,
      ...(model && {
        DEEPSEEK_API_KEY: "fixture",
        INDOORPATH_ASSISTANT_ENDPOINT: model.endpoint,
        SPRING_DATA_REDIS_PORT: process.env.TEST_REDIS_PORT,
        INDOORPATH_ASSISTANT_PERMINUTE: String(modelLimit),
      }),
    },
    stdio: ["ignore", "pipe", "inherit"],
  },
);
const timer = setTimeout(() => child.kill(), 60000);
try {
  const lines = createInterface({ input: child.stdout });
  const port = await new Promise((resolve, reject) => {
    lines.on("line", (line) => {
      if (/ERROR|Caused by/.test(line)) console.error(line);
      const match = line.match(/Tomcat started on port (\d+)/);
      if (match) resolve(match[1]);
    });
    child.on("exit", () => reject(Error("启动失败")));
  });
  const origin = "http://127.0.0.1:" + port + "/api/indoorpath/v1";
  async function call(method, path, body, status = 200) {
    const admin = !path.startsWith("/public/");
    const r = await fetch(origin + (admin ? "/admin/publications/shuangli" : "") + path, {
      method,
      headers: {
        "content-type": "application/json",
        ...(admin ? { authorization: auth } : {}),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10000),
    });
    const result = await r.json();
    assert.equal(
      r.status,
      status,
      method + " " + path + " " + JSON.stringify(result).slice(0, 240),
    );
    return result.data;
  }
  const snapshot = async () =>
    decodeSnapshot(await call("GET", "/public/buildings/shuangli/snapshot"));
  const v1 = await snapshot();
  const initialVersions = (await call("GET", "/versions")).total;
  assert.deepEqual(
    v1.connections.map((c) => c.id),
    ["west-stairs", "hall-stairs", "central-lifts", "central-stairs"],
  );
  const exit = v1.floors[0].nodes.find((n) => n.id === "central-stair-start");
  assert.equal(exit.kind, "exit");
  assert.equal(exit.name, "双理楼出口");
  assert.equal(exit.navigationDisabled, true);
  const baseId = v1.manifest.building.snapshotId;
  const state = () => call("GET", "/public/buildings/shuangli/passages");
  const toggle = async (closed, target = "connector:central-lifts") => {
    const { snapshotId, passageRevision } = await state();
    return call("PUT", "/passages", {
      snapshotId,
      passageRevision,
      target,
      closed,
      reason: closed ? "检修" : "完工",
    });
  };
  const ask = async (q, extra = {}, expected = 200, streamError) => {
    const response = await fetch(origin.replace(/v1$/, "assistant"), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        questions: [q],
        stream: true,
        buildingId: "shuangli",
        snapshotId: baseId,
        ...extra,
      }),
    });
    const text = await response.text();
    assert.equal(response.status, expected, text.slice(0, 120));
    assert(!/[^\x00-\x7f]/.test(text));
    const events = text.trim().split("\n").map(JSON.parse);
    if (expected !== 200) return events.at(-1);
    if (streamError) {
      assert.deepEqual(events.at(-1), { type: "error", error: streamError });
      assert.ok(events.slice(0, -1).every((event) => event.type === "thinking"));
      return;
    }
    assert.equal(events.at(-1).type, "done", text.slice(-160));
    assert.doesNotMatch(
      JSON.stringify(events).replace(/\s/g, ""),
      /乘中央电梯下楼|直梯|下至一层|按1F/,
    );
    assert.equal(
      events
        .filter((e) => e.type === "delta")
        .map((e) => e.text)
        .join(""),
      events.at(-1).reply,
    );
    return events.at(-1);
  };
  const item = { place: "2:6207", kind: "alias", detail: "大讲堂", edit: 0 };
  async function checkMissingNinthFloor() {
    const before = model.calls.length;
    const missing = await ask("九楼有哪些房间");
    assert.equal(model.calls.length, before + 1);
    assert.deepEqual(missing.cards, []);
    assert.match(missing.reply, /未收录 9 楼.*1F、2F/);
    assert.doesNotMatch(missing.reply, /电梯|维修/);
    assert.equal(missing.route, undefined);
  }
  const addAlias = () => call("POST", "/knowledge", item);
  if (model) {
    model.beforeReply.set("别名更新", addAlias);
    assert.equal((await ask("别名更新", { stream: false }, 409)).error, "conflict");
  } else await addAlias();
  const saved = (await call("GET", "/operations")).knowledge.find(
    (entry) => entry.place === item.place && entry.kind === item.kind,
  );
  assert.ok(saved, "未找到刚添加的房间别名");
  assert.equal(saved.detail, item.detail);
  assert.deepEqual((await state()).aliases["2:6207"], ["大讲堂"]);
  const aliases = await call(
    "GET",
    "/public/buildings/shuangli/rooms?q=" + encodeURIComponent("大讲堂"),
  );
  assert.deepEqual(
    aliases.map((r) => r.code),
    ["东6207"],
  );
  if (model) {
    assert.equal((await ask("介绍二楼东区所有房间")).cards.length, 10);
    const hall = await ask("大讲堂");
    assert.deepEqual(
      hall.cards.map((c) => c.id),
      ["6207"],
    );
    assert.match(hall.reply, /东6207/);
    await ask(
      "照片",
      { image: "data:image/png;base64," + Buffer.alloc(2097153).toString("base64") },
      413,
    );
    assert.equal(model.calls.length, 3);
    const limited = await ask("我腿脚不方便，想找个不用爬楼梯的厕所", {
      context: { hasPosition: true },
    });
    assert.equal(limited.recommendation.kind, "toilet");
    assert.equal(limited.recommendation.mode, "lift");
    assert.equal(limited.inventory, undefined);
    assert.equal(limited.route, undefined);
    assert.deepEqual(limited.cards, []);
    assert.equal(model.calls.at(-1).facts.hasPosition, true);
    const restrooms = await ask("全楼所有卫生间都列出来给我选");
    assert.equal(restrooms.cards.length, 26);
    assert(restrooms.inventory);
    const family = await ask("有没有亲子卫生间");
    assert.match(family.reply, /没有核实/);
    assert.equal(family.recommendation, undefined);
    const savedPosition = await ask("带我去二楼报告厅", {
      context: { hasPosition: true },
    });
    assert.equal(savedPosition.route.from, "");
    assert.equal(savedPosition.route.to, "2:6207");
    assert.doesNotMatch(savedPosition.reply, /你现在在哪/);
    passageState.value = await state();
    const outbound = await ask("从主入口去东6207，不想坐电梯");
    assert.equal(outbound.route.mode, "stairs");
    assert.match(routeCard({ meta: outbound }).steps[1], /楼梯/);
    passageState.value = null;
  }
  const roomRoute = (map, kind) =>
    routeBetweenFloors(1, "main-entry", 2, "6207", kind, map.floors, map.connections);
  assert.ok(roomRoute(v1, "lift"));
  if (model) {
    model.beforeReply.set("回答期间封闭电梯", () => toggle(true));
    await ask("回答期间封闭电梯", {}, 200, "conflict");
  }
  const temporary = model ? await state() : await toggle(true);
  passageState.value = temporary;
  assert.equal(roomRoute(v1, "lift"), null);
  assert.ok(roomRoute(v1, "stairs"));
  passageState.value = null;
  if (model) {
    await checkMissingNinthFloor();
    const existing = await ask("介绍二楼东区所有房间");
    assert.equal(existing.cards.length, 10);
    assert.doesNotMatch(existing.reply, /电梯|封闭/);
    const answer = await ask("返回", { effort: "high" });
    assert.equal(answer.passageRevision, 1);
    assert.equal(answer.route.to, "1:@main-entry");
    assert.equal(model.calls.at(-1).request.reasoning_effort, "high");
    assert.ok(model.calls.at(-1).facts.closed["connector:central-lifts"]);
    passageState.value = temporary;
    const stairs = await ask("从主入口到东6207，不乘电梯");
    assert.match(routeCard({ meta: stairs }).steps[1], /楼梯/);
    const lift = await ask("从东6207回主入口，只坐电梯");
    assert.equal(lift.route.mode, "lift");
    assert.match(routeCard({ meta: lift }).error, /没有可用的电梯路线/);
    for (const question of ["中央电梯在维修吗？", "现在该怎么办？", "还有别的办法吗？"]) {
      const answer = await ask(question);
      assert.match(answer.reply, /中央电梯.*封闭/);
      assert.equal(answer.route, undefined);
    }
    passageState.value = null;
  }
  const trip = {
    startFloor: 1,
    startId: "main-entry",
    destinationConfirmed: true,
    floor: 2,
    roomId: "6209",
    travelMode: "lift",
  };
  trip.snapshot = describeTrip(trip);
  assert.ok(trip.snapshot);
  let d = await call("POST", "/drafts", { baseId });
  async function edit(method, path, body, status = 200) {
    const result = await call(
      method,
      "/drafts/" + d.snapshotId + path + "?edit=" + d.edit,
      body,
      status,
    );
    if (status === 200 && result?.edit !== undefined) {
      assert.equal(result.edit, d.edit + 1);
      d = result;
    }
    return result;
  }
  const evidence = { evidenceRef: "FIELD-001" };
  await edit("PATCH", "/floors/1", { navigable: false }, 409);
  await edit("POST", "/floors", { floor: 9, label: "9F" });
  await edit("PATCH", "/floors/9", { navigable: true }, 409);
  await edit("DELETE", "/floors/9");
  await edit("PATCH", "/floors/2", { defaultRoomId: "missing" });
  await edit("POST", "/publish", evidence, 409);
  assert.equal((await call("GET", "/draft")).draft.edit, d.edit);
  await edit("PATCH", "/floors/2", { defaultRoomId: "西6202", label: "二层" });
  await edit("DELETE", "/floors/2/rooms/6209");
  await edit("PATCH", "/floors/2/rooms/6207", { name: "大报告厅" });
  const pendingRoom = "/floors/2/rooms/" + encodeURIComponent("西6216");
  // Exercise the old combined label even after this survey replaced it.
  await edit("PATCH", pendingRoom, { name: "办公室（具体用途待核实）" });
  await edit("PATCH", pendingRoom, { purpose: "办理助学金申请" });
  await edit("PATCH", pendingRoom, { verified: true });
  const location = {
    zone: "east",
    anchor: "hall-report",
    x: 0,
    z: 26,
    width: 2,
    depth: 4,
    doorX: 0,
    doorZ: 24,
    doorSide: "north",
  };
  const room = {
    id: "test",
    code: "东6299",
    name: "测试室",
    numbered: true,
    source: "TEST",
    location,
  };
  await edit(
    "POST",
    "/floors/2/rooms",
    { ...room, location: { ...location, anchor: "bad" } },
    400,
  );
  await edit("POST", "/floors/2/rooms", room);
  await edit("POST", "/floors/2/rooms", { ...room, id: "duplicate" }, 409);
  await edit("PUT", "/connectors/unknown-stairs", { closed: false }, 404);
  await edit(
    "POST",
    "/connectors",
    {
      id: "invalid-exit-transfer",
      name: "错误跨层连接",
      kind: "stairs",
      weight: 18,
      from: { floor: 1, nodeId: exit.id },
      to: { floor: 2, nodeId: "central-stair-start" },
    },
    409,
  );
  await edit("PUT", "/connectors/central-lifts", { closed: true, reason: "检修" });
  await edit("PUT", "/floors/1/passages/0", { closed: true, reason: "施工" });
  assert.deepEqual(await snapshot(), v1);
  const v2 = await edit("POST", "/publish", evidence);
  const map = await snapshot();
  assert.equal(map.floors[1].building.floorLabel, "二层");
  assert.equal(map.floors[1].rooms.find((r) => r.id === "6207").name, "大报告厅");
  const office = map.floors[1].rooms.find((r) => r.code === "西6216");
  assert.equal(office.name, "办公室");
  assert.equal(office.purpose, "办理助学金申请");
  assert.ok(!office.purposeUncertain && !office.displayName);
  assert.equal(map.floors[1].rooms.find((r) => r.id === "test").purposeUncertain, true);
  assert.equal(map.closedPassages[0].reason, "施工");
  assert.equal(map.floors[0].edges.length, v1.floors[0].edges.length - 1);
  assert.equal(roomRoute(map, "lift"), null);
  assert.ok(roomRoute(map, "stairs"));
  assert.equal(reviewTrip(trip, map.changes).kind, "deleted");
  await edit("POST", "/publish", evidence, 409);
  if (model) {
    const data = await ask("大讲堂");
    assert(data.updateRequired);
    assert.deepEqual(
      data.cards.map((c) => c.name),
      ["大报告厅"],
    );
  }
  const back = await call("POST", "/rollback", {
    baseId: v2.snapshotId,
    targetId: baseId,
    ...evidence,
  });
  const restored = await snapshot();
  assert.deepEqual(restored.floors, v1.floors);
  assert.deepEqual(restored.connections, v1.connections);
  assert.deepEqual(restored.closedPassages, []);
  assert.ok(roomRoute(restored, "lift"));
  passageState.value = await state();
  assert.equal(roomRoute(restored, "lift"), null);
  assert.equal(passageState.value.passageRevision, 1);
  if (model) await checkMissingNinthFloor();
  passageState.value = await toggle(false);
  assert.ok(roomRoute(restored, "lift"));
  passageState.value = null;
  const edge = Object.keys((await state()).targets).find((k) => k.startsWith("edge:"));
  for (const target of [edge, "floor:2", "connector:west-stairs"]) {
    assert.ok((await toggle(true, target)).closed[target]);
    if (model && target === "floor:2") {
      const closed = await ask("介绍二楼东区所有房间");
      assert.match(closed.reply, /2 楼暂时封闭.*1F/);
      assert.doesNotMatch(closed.reply, /2F/);
      assert.deepEqual(closed.cards, []);
    }
    assert.equal((await toggle(false, target)).closed[target], undefined);
  }
  assert.equal((await call("GET", "/operations")).history.length, 8);
  assert.equal(reviewTrip(trip, restored.changes).kind, "updated");
  assert.equal(
    (await call("GET", "/versions/" + v2.snapshotId)).map.connections.find(
      (c) => c.id === "central-lifts",
    ).locked,
    true,
  );
  d = await call("POST", "/drafts", { baseId: back.snapshotId });
  await edit("PATCH", "/floors/2", { navigable: false });
  await edit("POST", "/floors", { floor: 9, label: "9F" });
  await edit("POST", "/floors/9/model", {
    modelId: "test-9f",
    bounds: { minX: -30, maxX: 30, minZ: -30, maxZ: 30 },
    zones: [{ id: "east", name: "东区", x: 5, z: 0, color: "#ccddff" }],
    corridors: [{ x: 0, z: 0, width: 10, depth: 4 }],
    nodes: [
      {
        id: "lift",
        kind: "lift",
        zone: "east",
        x: 0,
        z: 0,
        name: "电梯",
        start: true,
        disabled: false,
      },
      {
        id: "hall",
        kind: "junction",
        zone: "east",
        x: 3,
        z: 0,
        name: "门厅",
        start: false,
        disabled: false,
      },
    ],
    edges: [{ from: "lift", to: "hall" }],
  });
  await edit("POST", "/floors/9/rooms", {
    ...room,
    code: "东6901",
    location: { ...location, anchor: "hall", x: 3, z: 4, doorX: 3, doorZ: 2 },
  });
  await edit("PATCH", "/floors/9", {
    navigable: true,
    defaultStartId: "lift",
    defaultRoomId: "test",
  });
  await edit("POST", "/connectors", {
    id: "lift19",
    name: "测试电梯",
    weight: 48,
    kind: "lift",
    from: { floor: 1, nodeId: "lift-start" },
    to: { floor: 9, nodeId: "lift" },
  });
  if (model) {
    await checkMissingNinthFloor();
    const empty = await ask("二楼有哪些房间用于天文观测");
    assert.match(empty.reply, /2 楼没有找到符合条件/);
    assert.deepEqual(empty.cards, []);
  }
  const v4 = await edit("POST", "/publish", evidence);
  const third = await snapshot();
  if (model) {
    assert.deepEqual(
      (await ask("九楼有哪些房间")).cards.map((c) => c.code),
      ["东6901"],
    );
    assert.deepEqual(model.calls.at(-1).facts.floors, [
      "1",
      "3",
      "4",
      "5",
      "6",
      "7",
      "8",
      "9",
    ]);
    assert.equal(model.calls.at(-1).facts.knowledge.length, 0);
    assert.equal((await ask("大讲堂")).cards.length, 0);
    await ask("找房间", { context: { sample: true, sampleText: "示例" } });
    await ask("照片", { image: "data:image/png;base64,iVBORw0KGgo=" });
    assert(Array.isArray(model.calls.at(-1).request.messages[1].content));
    await ask("限流", {}, 429);
    assert.equal(model.calls.length, modelLimit);
  }
  assert.deepEqual(
    third.floors.map((f) => f.building.floor),
    [1, 3, 4, 5, 6, 7, 8, 9],
  );
  assert.ok(
    routeBetweenFloors(
      1,
      "main-entry",
      9,
      "test",
      "lift",
      third.floors,
      third.connections,
    ),
  );
  assert.ok(
    !third.changes.some((c) => c.revision === v4.revision && c.from.startsWith("2:")),
  );
  d = await call("POST", "/drafts", { baseId: v4.snapshotId });
  const edits = await Promise.all(
    ["二层", "二楼"].map(async (label) => {
      const response = await fetch(
        origin +
          "/admin/publications/shuangli/drafts/" +
          d.snapshotId +
          "/floors/2?edit=0",
        {
          method: "PATCH",
          headers: { "content-type": "application/json", authorization: auth },
          body: JSON.stringify({ label }),
        },
      );
      return response.status;
    }),
  );
  assert.deepEqual(edits.sort(), [200, 409]);
  d = (await call("GET", "/draft")).draft;
  assert.equal(d.edit, 1);
  await edit("PUT", "/floors/1/passages/0", { closed: true, reason: "测试" });
  await edit("PUT", "/floors/1/passages/0", { closed: false });
  await edit("PUT", "/connectors/west-stairs", { closed: true, reason: "测试" });
  await edit("PUT", "/connectors/west-stairs", { closed: false });
  const reopened = await call("GET", "/draft");
  assert.equal(reopened.map.closedPassages.length, 0);
  assert.ok(!reopened.map.connections.find((c) => c.id === "west-stairs").locked);
  await edit("DELETE", "");
  await call(
    "POST",
    "/rollback",
    { baseId: v4.snapshotId, targetId: d.snapshotId, ...evidence },
    404,
  );
  // Two successful publications and one rollback append three versions.
  assert.equal((await call("GET", "/versions")).total, initialVersions + 3);
  console.log(
    "通过：隔离草稿、无效发布回滚、房间增删改、通道封闭、版本回退、恢复行程、新增楼层模型和跨层路线",
  );
} finally {
  model?.close();
  clearTimeout(timer);
  child.kill();
  unlinkSync(keyPath);
  rmdirSync(dir);
}
