import "./fixtures/member-storage.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { parse, compileScript } from "@vue/compiler-sfc";
import { createRenderer } from "vue";
import {
  createDestinationAssistant,
  validAssistantContext,
} from "../server/assistant.js";
import {
  prepareAssistantRequest,
  modelSource,
  validateModelAnswer,
} from "./fixtures/legacy/assistantRequest.js";
import { allRooms } from "../src/data/building.js";
import { interactionPreferences } from "../src/services/interaction.js";

// Run the page's actual submit, edit and retry handlers. Only replace transport and photo I/O.
async function mountAssistant(t, calls) {
  const file = new URL("../src/components/SearchAssistant.vue", import.meta.url);
  const source = readFileSync(file, "utf8").replace(
    /[/][/] #ifdef H5[\s\S]*?[/][/] #endif/g,
    "",
  );
  const { descriptor } = parse(source);
  const script = compileScript(descriptor, { id: "model-required" });
  const bindings = {
    "aiDestination.js":
      "export const hasDestinationAssistant=()=>true;export const askDestinationAssistant=(...args)=>uni.ask(...args)",
    "assistantPhoto.js":
      "export const chooseAssistantPhoto=()=>null,readAssistantPhoto=async p=>p.path",
  };
  const code = script.content.replace(/from (["'])([^"']+)\1/g, (_, quote, specifier) => {
    const stub = specifier.endsWith(".vue")
      ? "export default {}"
      : bindings[specifier.split("/").at(-1)];
    const url = stub
      ? "data:text/javascript," + encodeURIComponent(stub)
      : specifier === "vue"
        ? import.meta.resolve("vue")
        : new URL(specifier, file).href;
    return "from " + JSON.stringify(url);
  });
  const { default: Assistant } = await import(
    "data:text/javascript," + encodeURIComponent(code)
  );
  const original = globalThis.uni;
  const reduced = interactionPreferences.reducedMotion;
  t.after(() => {
    globalThis.uni = original;
    interactionPreferences.reducedMotion = reduced;
  });
  interactionPreferences.reducedMotion = true;
  globalThis.uni = {
    getStorageSync() {},
    setStorageSync() {},
    ask(payload, emit) {
      const promise = new Promise((resolve, reject) =>
        calls.push({
          payload,
          resolve: (answer) =>
            resolve({
              buildingId: payload.buildingId,
              snapshotId: payload.snapshotId,
              passageRevision: 0,
              ...answer,
            }),
          reject,
          emit,
        }),
      );
      return { result: promise, abort() {} };
    },
  };
  let state;
  const { createApp } = createRenderer({
    createComment: () => ({}),
    insert() {},
    remove() {},
    parentNode() {},
    nextSibling() {},
  });
  const app = createApp(
    {
      ...Assistant,
      setup(props, ctx) {
        state = Assistant.setup(props, ctx);
        return () => null;
      },
    },
    { active: true },
  );
  app.mount({});
  t.after(() => app.unmount());
  return state;
}
const tick = () => new Promise((resolve) => setImmediate(resolve));
const both = allRooms.filter((room) => room.code.endsWith("6102"));
test("复杂问法、拍照和追问保留模型调用，页面采用最终核对的正文", async (t) => {
  const calls = [];
  const page = await mountAssistant(t, calls);
  const cases = [
    ["我记得房间号是6102，能帮忙辨认吗？"],
    ["只看西区", both],
    ["从主入口坐电梯去东6207"],
    ["离西6102最近的无障碍厕所在哪？"],
    ["怎么收藏房间？"],
    ["这间房在哪里？", undefined, { sample: true }],
    ["看门牌", undefined, { path: "test-image" }],
    ["我还有一个问题"],
  ];
  for (const [i, args] of cases.entries()) {
    page.submit(...args);
    await tick();
    assert.equal(calls.length, i + 1, args[0]);
    const { payload, resolve } = calls[i];
    assert.equal(payload.questions.at(-1), args[0]);
    assert(validAssistantContext(payload.context));
    assert.equal(payload.image, args[2]?.path);
    assert.equal(page.lastTurn.value.reply, "");
    assert.equal(page.lastTurn.value.pending, true);
    const reply = "模型原文" + i;
    resolve({ reply, rooms: i === 0 ? both : [] });
    await tick();
    assert.equal(page.lastTurn.value.reply, reply);
    assert.equal(page.lastTurn.value.source, modelSource);
  }
  assert.equal(calls[1].payload.context.previousReply, "模型原文0");
  assert.equal(calls[5].payload.context.sample, true);
  assert.equal(calls[7].payload.questions.length, 4);
});
test("模型失败、空回复和中途断流不生成本地回答，重试重新请求", async (t) => {
  const calls = [];
  const page = await mountAssistant(t, calls);
  page.askExample("我记得房间号是6102，能帮忙辨认吗？");
  const turn = page.lastTurn.value;
  calls[0].reject(new Error("网络中断"));
  await tick();
  assert.equal(turn.phase, "failed");
  assert.equal(turn.reply, "");
  assert.equal(turn.rooms.length, 0);
  assert.equal(page.draft.value, turn.question);
  page.retry(turn);
  calls[1].resolve({ reply: "  ", rooms: both });
  await tick();
  assert.equal(turn.phase, "failed");
  assert.equal(turn.reply, "");
  page.retry(turn);
  calls[2].emit({ type: "delta", text: "半截回答" });
  calls[2].reject(new Error("流中断"));
  await tick();
  assert.equal(turn.reply, "");
  page.retry(turn);
  calls[3].resolve({ reply: "重新查到两个地点", rooms: both });
  await tick();
  assert.equal(turn.reply, "重新查到两个地点");
  assert.equal(turn.phase, "done");
  assert.equal(page.turns.value.length, 1);
  await page.editQuestion(turn);
  page.draft.value = "西6102是做什么用的？";
  page.sendDraft();
  assert.equal(calls.length, 5);
  calls[4].resolve({ reply: "编辑后重新回答", rooms: [] });
  await tick();
  assert.equal(page.lastTurn.value.reply, "编辑后重新回答");
});
test("本机按可通行路径提供卫生间顺序，模型请求不附带已保存的起点", () => {
  const req = prepareAssistantRequest({ question: "离我最近的厕所" }, [], null, {
    position: { floor: 1, id: "room:西6102" },
  });
  assert(req.ranked);
  assert.doesNotMatch(JSON.stringify(req.payload), /6102/);
  const rooms = allRooms.filter((r) => r.id.startsWith("wc-")).reverse();
  const answer = validateModelAnswer({ reply: "回答", rooms }, req);
  assert.deepEqual(
    answer.rooms.map((r) => r.floor + ":" + r.id),
    req.payload.context.matches,
  );
});
test("检索结果随问题交给模型，模型正文为空时服务报错", async () => {
  assert(!validAssistantContext({ matches: ["9:9999"] }));
  assert(!validAssistantContext({ note: "a".repeat(641) }));
  const { payload } = prepareAssistantRequest({ question: "从主入口坐电梯去东6207" }, []);
  let calls = 0;
  const ask = createDestinationAssistant({
    apiKey: "test",
    request: async (_, options) => {
      calls++;
      const input = JSON.parse(JSON.parse(options.body).messages.at(-1).content);
      assert.deepEqual(input.matches, ["2:6207"]);
      assert.match(input.note, /电梯/);
      const content = JSON.stringify({ reply: "", roomKeys: [] });
      return new Response(
        "data: " +
          JSON.stringify({ choices: [{ delta: { content } }] }) +
          "\n\ndata: [DONE]\n\n",
      );
    },
  });
  await assert.rejects(ask(payload), /格式不正确/);
  assert.equal(calls, 1);
});

const eastOverview = "介绍一下双理楼二楼东区所有房间";
test("整区介绍先等模型回答，再展示所有房间和卫生间，追问按上轮范围筛选", async (t) => {
  const calls = [];
  const page = await mountAssistant(t, calls);
  page.submit(eastOverview);
  assert.equal(calls.length, 1);
  assert.equal(page.lastTurn.value.rooms.length, 0);
  assert.equal(calls[0].payload.context.matches, undefined);
  assert.equal(calls[0].payload.buildingId, "shuangli");
  const east = allRooms.filter((room) => room.zone === "east" && room.floor === 2);
  const reply = "东区有五间教室，还有报告厅、接待室和茶水间。";
  calls[0].resolve({ reply, rooms: east, inventory: true });
  await tick();
  assert.equal(page.lastTurn.value.reply, reply);
  assert.equal(page.lastTurn.value.rooms.length, 10);
  assert.equal(page.lastTurn.value.inventory, true);
  for (const [question, count, zone] of [
    ["那西区呢", 18, "west"],
    ["换成东区", 10, "east"],
    ["只看教室", 5, "east"],
  ]) {
    page.submit(question);
    const call = calls.at(-1);
    assert.equal(call.payload.questions.at(-1), question);
    call.resolve({
      reply: "模型概述",
      inventory: true,
      rooms: allRooms.filter(
        (r) => r.floor === 2 && r.zone === zone && (count !== 5 || r.name === "教室"),
      ),
    });
    await tick();
    const answer = page.lastTurn.value;
    assert.equal(answer.rooms.length, count);
    assert(answer.rooms.every((r) => r.zone === zone && r.floor === 2));
  }
  assert(page.lastTurn.value.rooms.every((r) => r.name === "教室"));
  page.submit("东6207在哪里");
  assert.equal(page.lastTurn.value.rooms.length, 1);
  assert.equal(page.lastTurn.value.rooms[0].code, "东6207");
  assert.equal(page.lastTurn.value.source, "地图推荐");
  assert.equal(calls.length, 4);
});
test("模型收到按用途核对的房间号，完整列表不受模型返回条数影响，长回复保留结尾", async () => {
  const { payload } = prepareAssistantRequest({ question: eastOverview }, []);
  const reply = "介绍".repeat(165) + "结束。";
  const events = [];
  const ask = createDestinationAssistant({
    apiKey: "test",
    request: async (_, options) => {
      const input = JSON.parse(JSON.parse(options.body).messages.at(-1).content);
      assert.equal(input.inventory.编号房间数, 8);
      assert.equal(input.inventory.卫生间数, 2);
      assert.deepEqual(input.inventory.图载面积从大到小[1], {
        平方米: 77.52,
        房间号: "东6211、东6212、东6215",
      });
      const classes = input.inventory.按用途分组.find((g) => g.用途.endsWith("教室"));
      assert.equal(classes.数量, 5);
      assert.equal(classes.房间号, "东6210、东6211、东6212、东6214、东6215");
      const content = JSON.stringify({ reply, roomKeys: [] });
      return new Response(
        "data: " +
          JSON.stringify({ choices: [{ delta: { content } }] }) +
          "\n\ndata: [DONE]\n\n",
      );
    },
  });
  const result = await ask(payload, { emit: (event) => events.push(event) });
  assert.equal(result.reply, reply);
  assert.equal(events.at(-1).text, reply);
  assert.deepEqual(result.roomKeys, payload.context.matches);
  assert.equal(result.roomKeys.length, 10);
});
test("单间、范围以外的楼层和最近设施不展开整楼清单", () => {
  for (const question of [
    "东6207在哪里",
    "介绍一下院长办公室",
    "介绍一下社会服务办公室",
    "九楼东区所有房间",
    "离西6102最近的厕所",
    "怎么查所有房间",
  ]) {
    assert(!prepareAssistantRequest({ question }, []).inventory, question);
  }
  const whole = prepareAssistantRequest({ question: "介绍双理楼所有房间" }, []);
  assert.equal(whole.inventory.rooms.length, allRooms.length);
  assert(validAssistantContext(whole.payload.context));
});

test("已确认东6107时截图问句直接显示推荐，离线、编辑和连续追问无需模型", async (t) => {
  const calls = [];
  const page = await mountAssistant(t, calls);
  const saved = { position: { floor: 1, id: "room:6107" } };
  uni.getStorageSync = (k) =>
    k === "indoorpath-shuangli-session-v2" ? saved : undefined;
  page.submit("你好，你好我要去厕所，请问在哪里");
  const answer = page.lastTurn.value;
  assert.equal(answer.phase, "done");
  assert.equal(answer.pending, false);
  assert.equal(answer.source, "地图推荐");
  assert.match(answer.reply, /一楼东区.*背对东6107，右转/);
  assert.doesNotMatch(answer.reply, /西区|二楼|分钟|\d米/);
  assert.deepEqual(
    answer.meta.routes.map((r) => r.action),
    ["去男厕", "去女厕"],
  );
  assert.deepEqual(
    answer.rooms.map((r) => r.code),
    ["东男厕", "东女厕"],
  );
  assert.equal(answer.inventory, false);
  page.submit("女厕呢");
  assert.deepEqual(
    page.lastTurn.value.rooms.map((r) => r.code),
    ["东女厕"],
  );
  page.submit("还有其他的吗");
  assert.deepEqual(
    page.lastTurn.value.rooms.map((r) => r.code),
    ["西女厕"],
  );
  await page.editQuestion(answer);
  page.draft.value = "离西6102最近的厕所";
  page.sendDraft();
  assert.equal(page.lastTurn.value.rooms[0].zone, "west");
  assert.equal(calls.length, 0);
  page.submit("我腿脚不方便，想找个不用爬楼梯的厕所");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].payload.context.previousReply, undefined);
  calls[0].emit({ type: "delta", text: "建议去其他楼层" });
  assert.equal(page.lastTurn.value.reply, "");
  calls[0].resolve({
    reply: "查找卫生间",
    rooms: [],
    recommendation: { kind: "toilet", mode: "lift", floor: 2, gender: "女" },
  });
  await tick();
  assert.equal(page.lastTurn.value.rooms.length, 1);
  assert.equal(page.lastTurn.value.rooms[0].floor, 2);
  assert.equal(page.lastTurn.value.meta.routes[0].mode, "lift");
  assert.doesNotMatch(page.lastTurn.value.reply, /其他楼层/);
});
