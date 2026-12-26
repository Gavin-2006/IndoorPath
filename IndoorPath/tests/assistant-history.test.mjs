import "./fixtures/member-storage.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { compileScript, parse } from "@vue/compiler-sfc";
import { createSSRApp, h } from "vue";
import { renderToString } from "vue/server-renderer";
import { allRooms, destinationFor, getFloor } from "../src/data/building.js";
import { createAssistantHistory } from "../src/services/assistantHistory.js";

const hour = 60 * 60 * 1000;
const west = allRooms.find(({ code }) => code === "西6102");
const east = allRooms.find(({ code }) => code === "东6102");

function memoryStorage() {
  const values = new Map();
  return {
    getStorageSync: (key) => structuredClone(values.get(key)),
    setStorageSync: (key, value) => values.set(key, structuredClone(value)),
  };
}

function turn(overrides = {}) {
  return {
    id: 1,
    question: "6102在哪儿？",
    sentAt: 100,
    effort: "low",
    reply: "有两个房间，请核对分区。",
    source: "双理楼房间目录",
    phase: "done",
    error: "",
    rooms: [west, east],
    candidateRooms: [west, east],
    ...overrides,
  };
}

test("主入口不在房间目录中，恢复多轮历史后仍能用它预览路线", () => {
  const storage = memoryStorage();
  const history = createAssistantHistory(storage);
  const entrance = destinationFor(getFloor(1), "@main-entry");
  const outbound = turn({
    question: "怎么去主入口",
    rooms: [entrance],
    candidateRooms: [entrance],
  });
  history.save("route", [outbound, turn({ id: 2 })], { activate: true });
  const restored = createAssistantHistory(storage).read("route").turns[0];
  assert.deepEqual(restored.rooms, [entrance]);
  assert.deepEqual(restored.candidateRooms, [entrance]);
});

test("重新打开示例问答时仍能显示本地示例门牌", () => {
  const storage = memoryStorage();
  const history = createAssistantHistory(storage);
  const sample = turn({ sample: true, photo: { sample: true }, hasPhoto: true });
  history.save("example", [sample], { activate: true });
  const restored = createAssistantHistory(storage).read("example").turns[0];
  assert.deepEqual(restored.photo, { sample: true });
});

test("8 小时只限制自动续接，历史在刷新和续接过期后仍可主动打开", () => {
  const storage = memoryStorage();
  let now = 1000;
  const clock = () => now;
  assert(
    createAssistantHistory(storage, clock).save("first", [turn()], { activate: true }),
  );
  const afterReload = createAssistantHistory(storage, clock);
  now += 8 * hour - 1;
  assert.equal(afterReload.resumeId(), "first");
  now++;
  assert.equal(afterReload.resumeId(), null);
  assert.equal(afterReload.list()[0].id, "first");
  assert.equal(afterReload.read("first").turns[0].reply, "有两个房间，请核对分区。");
  assert(afterReload.activate("first"));
  assert.equal(afterReload.resumeId(), "first");
  assert(afterReload.activate(null));
  assert.equal(afterReload.resumeId(), null);
  assert.equal(afterReload.list().length, 1);
});

test("回读保留所有消息和已缩小的房间结果，未完成的请求可以重试", () => {
  const storage = memoryStorage();
  const history = createAssistantHistory(storage, () => 900);
  const turns = Array.from({ length: 10 }, (_, index) => turn({ id: index + 1 }));
  turns.push(
    turn({
      id: 11,
      question: "要西边那间",
      pending: true,
      phase: "thinking",
      reasoning: { text: "正在核对分区", startedAt: 500, endedAt: null },
      hasPhoto: true,
      photo: { path: "/tmp/not-a-persistent-photo" },
      rooms: [west],
    }),
  );
  assert(history.save("many", turns, { activate: true }));
  const restored = history.read("many").turns;
  const latest = restored.at(-1);
  assert.equal(restored.length, 11);
  assert.equal(latest.sentAt, 100);
  assert.equal(latest.phase, "stopped");
  assert.equal(latest.pending, false);
  assert.match(latest.error, /重试/);
  assert.equal(latest.reasoning.endedAt, 900);
  assert.equal(latest.reasoning.interrupted, true);
  assert.equal(latest.hasPhoto, true);
  assert.equal(latest.photo, null);
  assert.deepEqual(latest.rooms, [west]);
  assert.deepEqual(latest.candidateRooms, [west, east]);
  assert(
    !JSON.stringify(
      storage.getStorageSync("indoorpath-assistant-thread-v1:many"),
    ).includes("/tmp/"),
  );
});

test("原来对话的迟到回答会保存在历史，不会切走正在继续的新对话", () => {
  const storage = memoryStorage();
  const history = createAssistantHistory(storage, () => 900);
  assert(history.save("original", [turn()], { activate: true }));
  assert(
    history.save("edited", [turn({ question: "二楼报告厅在哪儿？" })], {
      activate: true,
    }),
  );
  assert(history.save("original", [turn({ reply: "已核对两个分区。" })]));
  assert.equal(history.resumeId(), "edited");
  assert.equal(history.read("original").turns[0].reply, "已核对两个分区。");
  assert.equal(history.list().length, 2);
});

test("恢复已有对话时，首屏仍能渲染输入框和按分区筛选的按钮", async () => {
  const file = new URL("../src/components/SearchAssistant.vue", import.meta.url);
  const { descriptor } = parse(readFileSync(file, "utf8"));
  const script = compileScript(descriptor, {
    id: "assistant-restored",
    inlineTemplate: true,
    templateOptions: {
      compilerOptions: {
        isCustomElement: (tag) => ["view", "scroll-view", "text", "image"].includes(tag),
      },
    },
  });
  const code = script.content.replace(
    /from (["'])([^"']+)\1/g,
    (match, _quote, specifier) => {
      if (specifier === "vue") return `from "${import.meta.resolve("vue")}"`;
      if (specifier.endsWith(".vue"))
        return 'from "data:text/javascript,export default {render:()=>null}"';
      return `from "${new URL(specifier, file).href}"`;
    },
  );
  const { default: Assistant } = await import(
    "data:text/javascript," + encodeURIComponent(code)
  );
  const storage = memoryStorage();
  assert(createAssistantHistory(storage).save("saved", [turn()], { activate: true }));
  const originalUni = globalThis.uni;
  globalThis.uni = storage;
  try {
    const app = createSSRApp(Assistant, { active: true });
    app.component("scroll-view", {
      render() {
        return h("scroll-view", this.$slots.default?.());
      },
    });
    const html = await renderToString(app);
    assert.match(html, /6102在哪儿？/);
    assert.match(html, /只看西区/);
    assert.match(html, /只看东区/);
    assert.match(html, /aria-label="输入房间号或问路"/);
  } finally {
    globalThis.uni = originalUni;
  }
});

test("恢复区域介绍后保留明细范围，可在同一层继续追问", () => {
  const storage = memoryStorage();
  const inventory = { floor: 2, zone: "east", purpose: "" };
  const rooms = allRooms.filter((r) => r.floor === 2 && r.zone === "east");
  createAssistantHistory(storage).save("overview", [
    turn({ inventory, rooms, candidateRooms: rooms }),
  ]);
  const restored = createAssistantHistory(storage).read("overview").turns[0];
  assert.deepEqual(restored.inventory, inventory);
  assert.equal(restored.rooms.length, 10);
});
