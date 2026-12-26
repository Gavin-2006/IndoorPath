import test from "node:test";
import assert from "node:assert/strict";
import { floors } from "../src/data/building.js";
import { floorConnections } from "../src/data/floorConnections.js";
import {
  inspect,
  inventory,
  resolveRoom,
  routeCheck,
  roamCheck,
  stats,
  wifi,
  versions,
} from "../admin/xiaozhu/inspect.js";
import { plan, compareRecords } from "../admin/xiaozhu/commands.js";
import { answer, canWrite } from "../admin/xiaozhu/agent.js";
import { readAttachment, rowsFromText } from "../admin/xiaozhu/files.js";
import { restoreChats, saveChats } from "../admin/xiaozhu/history.js";
import { floorScope } from "../admin/xiaozhu/floorScope.js";
import { edgeKey } from "../src/services/passageKey.js";

function scene() {
  const map = {
    manifest: {
      building: { snapshotId: "live", revision: 5, name: "双理楼" },
      levels: floors.map((f) => ({
        floor: f.building.floor,
        navigable: true,
        label: f.building.floor + "F",
      })),
    },
    floors: floors.map((f) => ({
      ...f,
      rooms: f.rooms.map((r) => ({
        ...r,
        purpose: r.purposeUncertain ? null : r.purpose || r.name,
      })),
      startIds: f.startPoints.map((p) => p.id),
    })),
    connections: floorConnections,
  };
  const live = { map, passages: [] };
  return {
    name: "双理楼",
    building: "shuangli",
    current: live,
    live,
    draft: { ...live, draft: { snapshotId: "work", edit: 4 } },
    floor: 1,
    role: "ADMIN",
    online: true,
    view: "live",
    tab: "plan",
    page: "楼层地图",
    tabs: [
      ["plan", "楼层地图"],
      ["go", "漫游管理"],
    ],
    restrictions: {
      snapshotId: "live",
      passageRevision: 1,
      targets: {
        "connector:central-lift-a": "中央电梯 A",
        "connector:central-lift-b": "中央电梯 B",
      },
      closed: {},
    },
  };
}
const ask = (text, context, file) =>
  answer({ text, context, file, signal: new AbortController().signal, progress() {} });
const config = { revision: 3, closedFloors: [], closedLinks: [], doors: {} };

test("导航点和单梯操作指引区分草稿与已发布地图，不把提问当成修改命令", async () => {
  const c = scene();
  const points = await ask("如何删除导航点？", c);
  assert.match(points.text, /改绑或解除引用/);
  assert.deepEqual(points.items[0].target, { tab: "plan", view: "draft" });
  assert.equal(points.command, undefined);
  const elevator = await ask("怎么单独封闭 B 梯？", { ...c, view: "draft" });
  assert.match(elevator.text, /下方是「中央电梯 B」/);
  assert.deepEqual(elevator.items[0].target, { tab: "route", view: "live" });
  assert.equal(elevator.command, undefined);
  c.restrictions.closed["connector:central-lift-b"] = "检修";
  const route = await ask("B 梯封闭了，从西6102到东6812怎么走？", c);
  assert.match(route.text, /可通行/);
  assert.equal(route.command, undefined);
  const viewer = await ask("怎么添加导航点", { ...c, role: "VIEWER" });
  assert.match(viewer.text, /只能查看/);
  assert.equal(viewer.command, undefined);
});

test("多项巡检保持只读，按范围检查全部楼层，单次获取发布版漫游设置", async () => {
  const context = scene();
  context.floor = 7;
  context.role = "VIEWER";
  for (const q of ["1-8楼", "一楼到八楼", "1F～8F", "第8层至第1层", "1—8层"]) {
    assert.deepEqual(floorScope(q, context).floors, [1, 2, 3, 4, 5, 6, 7, 8]);
  }
  assert.deepEqual(floorScope("1、3、5楼", context).floors, [1, 3, 5]);
  assert.match((await ask("巡检3-9楼", context)).text, /没有 9 楼/);
  assert.equal((await ask("巡检当前楼层", context)).file, "地图巡检");
  assert.equal((await ask("检查全楼地图", context)).file, "地图巡检");
  let requests = 0;
  const check = (text, readRoam) =>
    answer({
      text,
      context,
      history: [],
      readRoam,
      signal: new AbortController().signal,
      progress() {},
    });
  const r = await check("巡检双理楼1-8楼的地图、导航、漫游和Wi-Fi定位", async () => {
    requests++;
    return config;
  });
  assert.equal(requests, 1);
  assert.equal(r.command, undefined);
  assert.equal(r.file, "综合巡检");
  assert.match(r.text, /162 个地点，发现 0 项地图问题/);
  assert.match(r.text, /162 个目的地，2430\/2430/);
  assert.match(r.text, /202 处门、273 段通道/);
  assert.match(r.text, /134 个换层方向，0 处/);
  assert.match(r.text, /264 条记录，涉及 28 个热点/);
  assert.match(r.text, /5 个有跨层记录，计入楼梯相邻层后 7 个/);
  assert.match(r.text, /优先补采 2F、5F/);
  assert.deepEqual(
    r.items.slice(0, 8).map((i) => i.target.floor),
    [1, 2, 3, 4, 5, 6, 7, 8],
  );
  assert.ok(r.appendix.some((s) => s.includes("西6216")));
  const partial = await check("三到五楼全面巡检", async () => {
    throw Error("offline");
  });
  assert.match(partial.text, /3F、4F、5F/);
  assert.match(partial.text, /345\/345/);
  assert.match(partial.text, /漫游未检查/);
  assert.match(partial.text, /100 条记录/);
  assert.ok(partial.shortcuts.every((row) => [3, 4, 5].includes(row.target.floor)));
  const radio = await ask("只检查六楼 Wi‑Fi", context);
  assert.equal(radio.coverage.length, 1);
  assert.equal(radio.coverage[0].samples, 45);
  assert.match(radio.text, /仅记录一次/);
  const pending = await ask("1-8楼有哪些房间待现场核对", context);
  assert.equal(pending.items.length, 18);
  const subset = await ask("三、四楼待现场核对", context);
  assert.equal(subset.items.length, 0);
  const east = await ask("二、八楼待现场核对", context);
  assert.equal(east.items.length, 4);
  assert.ok(east.items.every((r) => [2, 8].includes(r.target.floor)));
  const sign = await ask("查找107", context);
  assert.deepEqual(
    sign.items.map((r) => r.target.selected),
    ["6107"],
  );
  assert.match(sign.items[0].label, /学术报告厅/);
  assert.match(routeCheck("东107怎么走", context).text, /东6107/);
});

test("小筑检查漫游用访客的绕行曲线，并能找到通道和副门前的障碍物", () => {
  const c = scene();
  assert.equal(roamCheck(c, config, 1).issues.length, 0);
  const floor = c.live.map.floors[7];
  floor.building = {
    ...floor.building,
    furniture: [
      { x: 14, z: 7.5, width: 0.6, depth: 0.6 },
      { x: 22.5, z: 6.5, width: 0.4, depth: 0.4 },
    ],
  };
  assert.match(routeCheck("东6812怎么走", c).text, /可通行/);
  const issues = roamCheck(c, config, 8).issues;
  assert.equal(issues.length, 2);
  assert.ok(issues.some((i) => i.label.includes("漫游通道受阻")));
  assert.ok(
    issues.some(
      (i) => i.label.includes("门前通道受阻") && i.target.selected === "6812-2",
    ),
  );
  c.restrictions.closed[edgeKey(8, "6812-approach", "6817-2-approach")] = "临时封闭";
  assert.equal(roamCheck(c, config, 8).issues.length, 1);
});

test("中途经过东端楼梯旁的走廊时东女厕可达，封闭实际路段才报告断路", async () => {
  const c = scene();
  const ground = c.live.map.floors[0];
  const wc = ground.rooms.find((r) => r.id === "wc-east-women");
  assert.equal(inspect("一楼", c).items.length, 0);
  assert.match(routeCheck("一楼东女厕怎么走", c).text, /可通行/);
  assert.match((await ask("检查一楼东女厕导航", c)).text, /东女厕\n按当前路网可通行/);
  assert.match((await ask("检查东6817的导航", c)).text, /东6817\n按当前路网可通行/);
  assert.match(
    (await ask("检查从一楼到七楼东女厕的路线", c)).text,
    /东女厕\n按当前路网可通行/,
  );
  ground.edges = ground.edges.filter(([a, b]) => a !== wc.anchor && b !== wc.anchor);
  assert.ok(inspect("一楼", c).items.some((i) => i.target?.selected === wc.id));
  assert.match(routeCheck("一楼东女厕怎么走", c).text, /没有可用路线/);
  c.selected = "6214";
  const links = await ask("检查跨楼层通道", c);
  assert.equal(links.file, "跨层通道");
  assert.equal(links.items.length, 5);
  assert.match(links.items.find((i) => i.label.includes("西端楼梯")).label, /5F$/);
  c.restrictions.closed["connector:central-lift-b"] = "检修";
  assert.match((await ask("检查跨楼层通道", c)).text, /4\/5/);
  assert.ok(roamCheck(c, config, 7).items.every((i) => !i.label.includes("西区楼梯")));
  assert.match((await ask("检查7楼和8楼导航", c)).text, /60\/60/);
  assert.match(routeCheck("怎么去五楼无用途", c).text, /不能选作导航终点/);
});

test("小筑只解析明确的写入指令，重名、假设、历史版和未匹配的房间不会写入", () => {
  const c = scene();
  assert.equal(resolveRoom(inventory(c.live), "6102"), null);
  const room = resolveRoom(inventory(c.live), "西6102");
  assert.equal(resolveRoom([{ ...room, id: "6102", code: "西6105" }], "6102"), null);
  for (const t of [
    "如果把西6102改为办公室",
    "把西6102改为办公室好吗",
    "帮我把6102改成办公室",
    "不要关闭三楼漫游",
    "打开三楼漫游",
    "把西6102改成甲，然后关闭三楼漫游",
    "开启西区楼梯漫游吗",
    "删除全部房间",
    "发布地图",
    "重置密码",
    "把西6102改为甲\n关闭3楼漫游",
  ]) {
    assert.equal(plan(t, c, config)?.command, undefined, t);
  }
  const edit = plan("请把 西6102 的名称 改为 AI Lab", c).command;
  assert.deepEqual(edit.rooms, [{ id: room.id, floor: 1, name: "AI Lab" }]);
  assert.equal(edit.snapshot, "work");
  assert.equal(edit.revision, 4);
  assert.equal(plan("把西6102标记为用途待确认", c).command?.rooms[0].purpose, "");
  c.view = "past";
  assert.equal(plan("把西6102改成会议室", c).command, undefined);
  assert.equal(canWrite("HR") || canWrite("VIEWER"), false);
  assert.equal(canWrite("EDITOR") && canWrite("ADMIN"), true);
});
test("巡检结果将地图缺漏与待核对的地点分开，路线沿用访客端的八层路网", async () => {
  const c = scene();
  for (let i = 1; i <= 8; i++) {
    const r = inspect("巡检" + i + "楼", c);
    assert.ok(r.text.includes(i + " 楼共 " + floors[i - 1].rooms.length + " 个地点"));
    assert.ok(r.shortcuts.every((s) => s.target.floor === i));
    assert.ok(r.items.every((i) => i.target?.tab !== "room"));
  }
  assert.equal(stats(c).items.length, 8);
  assert.match(versions(c).text, /共 0 处变化/);
  const a = await ask("打开七楼地图", c);
  assert.deepEqual(a.jump, { tab: "plan", floor: 7 });
  const route = routeCheck("从西6102到东6812怎么走", c);
  assert.match(route.text, /可通行/);
  assert.ok(route.items.some((i) => i.label.startsWith("电梯")));
  assert.doesNotMatch(JSON.stringify(route), /西端楼梯上到[678]楼/);
  c.restrictions.closed["floor:8"] = "暂停";
  assert.match(routeCheck("从西6102到东6812怎么走", c).text, /没有可用路线/);
  assert.match(routeCheck("从6102到东6812怎么走", c).text, /重名/);
  assert.match(roamCheck(c, config, 7).text, /已对照发布版/);
});
test("临时封闭必须给出原因，漫游按单独的配置版本执行", () => {
  const c = scene();
  assert.equal(plan("临时封闭中央电梯", c).command, undefined);
  assert.equal(plan("临时封闭中央电梯，原因是例行检修", c).command, undefined);
  const p = plan("临时封闭 B 梯，原因是例行检修", c).command;
  assert.equal(p.target, "connector:central-lift-b");
  assert.equal(p.reason, "例行检修");
  assert.equal(p.revision, 1);
  assert.equal(plan("把三楼漫游关掉", c, config).command.target, "3");
  assert.equal(plan("关闭西区楼梯漫游", c, config).command.revision, 3);
  assert.equal(plan("关闭九楼漫游", c, config).command, undefined);
  assert.equal(plan("把西6102漫游门牌设为无用途", c, config).command.door.mode, "unused");
});
test("按图定位优先于当前视角，图片只决定候选楼梯，移动距离和方向以文字为准", async () => {
  const c = { ...scene(), tab: "go", page: "漫游管理" };
  let reads = 0,
    decoded = 0,
    seen = "";
  const screenshot = new File(["关闭五楼漫游"], "image.png", { type: "image/png" });
  const move = (text) =>
    answer({
      text,
      context: c,
      file: screenshot,
      actionsEnabled: true,
      readFile: async (file) => {
        decoded++;
        assert.equal(file, screenshot);
        return { image: "jpeg-sample" };
      },
      recognizeStair: async ({ image, floor }) => {
        assert.equal(image, "jpeg-sample");
        assert.equal(floor, 1);
        if (seen === "unavailable") throw Error("offline");
        return seen;
      },
      readRoam: async () => {
        reads++;
        return config;
      },
      signal: new AbortController().signal,
      progress() {},
    });
  const question = "这个楼梯的落点往后挪一米";
  const pick = await move(question);
  assert.equal(pick.command, undefined);
  assert.deepEqual(pick.choices.map((r) => r.command.target).sort(), [
    "1/hall",
    "1/west",
  ]);
  c.activeStair = "west";
  seen = "hall";
  const edit = await move(question);
  assert.deepEqual(edit.command, {
    kind: "ROAM_LANDING",
    building: "shuangli",
    snapshot: "live",
    revision: 3,
    target: "1/hall",
    offsetCm: 100,
  });
  assert.equal(reads, 2);
  assert.equal(decoded, 2);
  for (const text of [
    "把截图里这处楼梯的落点向后调1米",
    "图上选中的楼梯落点后移100厘米",
    "请把照片中这部楼梯的落点往后移一米。",
  ]) {
    assert.deepEqual((await move(text)).command, edit.command);
    assert.equal(plan(text, c, config).command, undefined);
  }
  seen = "west";
  c.activeStair = "hall";
  assert.equal((await move(question)).command.target, "1/west");
  for (const invalid of [
    "central",
    "1/hall",
    "",
    "unavailable",
    { id: "west", offsetCm: 200 },
  ]) {
    seen = invalid;
    const fallback = await move(question);
    assert.equal(fallback.command, undefined);
    assert.equal(fallback.choices.length, 2);
  }
  seen = "hall";
  assert.equal((await move("把西区楼梯的落点往后移 0.5 米")).command.target, "1/west");
  assert.equal((await move("关闭三楼漫游")).command.kind, "ROAM_FLOOR");
  const moved = { ...config, landingOffsetsCm: { "1/hall": 100 } };
  assert.equal(plan("这个楼梯的落点往前挪20厘米", c, moved).command.offsetCm, 80);
  assert.equal(plan("门厅弧梯的落点复位", c, moved).command.offsetCm, 0);
  assert.equal(plan("把8楼楼梯的落点后移半米", c, moved).command.target, "8/central");
  for (const q of [
    "这个楼梯的落点后移2米",
    "7F西区楼梯的落点后移1米",
    "如果落点往后移一米",
    "不要把这个楼梯的落点往后挪一米",
    "这个楼梯的落点往后挪一米吗",
    "这个楼梯的落点后移1米并关闭三楼漫游",
  ]) {
    assert.equal(plan(q, c, moved)?.command, undefined, q);
  }
  assert.equal(plan(question, { ...c, tab: "plan" }, config).command, undefined);
  assert.equal(plan(question, { ...c, online: false }, config).command, undefined);
  const ground = c.live.map.floors[0];
  ground.building = {
    ...ground.building,
    furniture: [
      ...(ground.building.furniture || []),
      {
        x: -19.3,
        z: 22,
        width: 0.4,
        depth: 0.3,
      },
    ],
  };
  assert.match(plan(question, c, config).text, /障碍/);
  assert.ok(roamCheck(c, moved, 2).issues.some((r) => /落点异常/.test(r.label)));
});

test("附件只生成待核对差异，热点样本在本地去重并隐去原始地址", async () => {
  const c = scene();
  const rows = rowsFromText("门牌号,名称\n西6102,教师办公室\n东6207,教室\n6102,无法确认");
  const diff = compareRecords(c, rows);
  assert.equal(diff.command.rooms.length, 2);
  assert.ok(diff.review);
  assert.match(diff.text, /跳过 1 条/);
  c.draft = null;
  assert.equal(compareRecords(c, rows).command, undefined);
  const sample = { floor: 6, SSID: "jxnu_stu", BSSID: "22:33:44:55:66:77" };
  const report = wifi([sample, sample, { ...sample, floor: 5 }, {}]);
  assert.match(report.text, /未登记热点 1 个/);
  assert.ok(!JSON.stringify(report).includes(sample.BSSID));
  assert.equal(
    (await ask("关闭三楼漫游", c, new File([JSON.stringify([sample])], "wifi.json")))
      .command,
    undefined,
  );
  await assert.rejects(readAttachment(new File(["{}"], "wifi.json")));
  assert.equal(
    (await ask("新建草稿", { ...c, tab: "person", page: "校内人员管理" })).command,
    undefined,
  );
});
test("会话记录不持久化授权、附件内容和待执行动作，切换用户后清除", () => {
  const owner = { username: "operator", role: "EDITOR" };
  let raw;
  globalThis.sessionStorage = {
    setItem: (_, v) => (raw = v),
    getItem: () => raw,
    removeItem: () => (raw = null),
  };
  try {
    saveChats(owner, [
      {
        id: "local",
        turns: [
          { question: "地图", command: { kind: "forbidden" }, permit: "secret" },
          { question: "personal", private: true, attachment: "sample" },
        ],
      },
    ]);
    assert.doesNotMatch(raw, /forbidden|secret|personal|sample/);
    assert.equal(restoreChats(owner)[0].turns.length, 1);
    assert.equal(restoreChats({ ...owner, username: "second" }).length, 0);
    assert.equal(raw, null);
  } finally {
    delete globalThis.sessionStorage;
  }
});
