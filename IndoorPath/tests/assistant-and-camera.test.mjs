import test from "node:test";
import assert from "node:assert/strict";
import { createDestinationAssistant } from "../server/assistant.js";
import {
  encodeAssistantEvent,
  readAssistantEvents,
} from "../src/services/assistantWire.js";
import {
  lookupDestinationCatalog,
  roomMatchesScope,
} from "./fixtures/legacy/assistantKnowledge.js";
import {
  alongCalibration,
  cameraTranslation,
  startVisionTracking,
} from "../src/services/visualTracking.js";

function deepSeekEvent(delta) {
  return "data: " + JSON.stringify({ choices: [{ delta }] }) + "\n\n";
}

test("DeepSeek Flash uses low reasoning and keeps known same-number rooms distinct", async () => {
  const ask = createDestinationAssistant({
    apiKey: "test-key",
    baseUrl: "https://provider.invalid/v1",
    request: async (url, options) => {
      assert.equal(url.pathname, "/v1/chat/completions");
      const body = JSON.parse(options.body);
      assert.equal(body.model, "deepseek-flash");
      assert.equal(body.reasoning_effort, "low");
      assert.equal(body.stream, true);
      assert.deepEqual(body.thinking, { type: "enabled" });
      assert.match(body.messages[0].content, /2:6207｜东6207/);
      return new Response(
        deepSeekEvent({
          content: '{"reply":"查到候选。","roomKeys":["9:9999","2:6207","2:6207"]}',
        }) + "data: [DONE]\n\n",
      );
    },
  });
  assert.deepEqual(await ask({ questions: ["报告厅在哪"] }), {
    roomKeys: ["2:6207"],
    reply: "查到候选。",
  });
  assert.deepEqual((await ask({ questions: ["6102"] })).roomKeys.sort(), [
    "1:6102",
    "1:西6102",
  ]);
});

test(
  "high thinking streams the public reasoning before the reply and sends the photo",
  { timeout: 3000 },
  async () => {
    let upstream;
    const photo = "data:image/png;base64,iVBORw0KGgo=";
    const ask = createDestinationAssistant({
      apiKey: "test-key",
      request: async (_url, options) => {
        const { model, reasoning_effort: effort, messages } = JSON.parse(options.body);
        assert.equal(model, "deepseek-flash");
        assert.equal(effort, "high");
        assert.deepEqual(messages.at(-1).content, [
          { type: "text", text: '["照片里的门牌在哪？"]' },
          { type: "image_url", image_url: { url: photo } },
        ]);
        return new Response(
          new ReadableStream({
            start(controller) {
              upstream = controller;
            },
          }),
        );
      },
    });
    const events = [];
    let seeFirstThought;
    const firstThought = new Promise((resolve) => {
      seeFirstThought = resolve;
    });
    let seeFirstDelta;
    const firstDelta = new Promise((resolve) => {
      seeFirstDelta = resolve;
    });
    const answer = ask(
      { questions: ["照片里的门牌在哪？"], effort: "high", image: photo },
      {
        emit(event) {
          events.push(event);
          if (event.type === "thinking" && event.text) seeFirstThought();
          if (event.type === "delta") seeFirstDelta();
        },
      },
    );
    const thought = Buffer.from(
      deepSeekEvent({ reasoning_content: "先整理 JSON 格式和目录 ID。" }) +
        deepSeekEvent({ content: '{"reasoning":"照片上的门牌是东6207。' }),
    );
    for (let i = 0; i < thought.length; i += 5)
      upstream.enqueue(thought.subarray(i, i + 5));
    await Promise.race([
      firstThought,
      answer.then(() => assert.fail("The thinking was buffered")),
    ]);
    assert.deepEqual(events, [
      { type: "thinking" },
      { type: "thinking", text: "照片上的门牌是东6207。" },
    ]);

    upstream.enqueue(
      Buffer.from(deepSeekEvent({ content: '对应二楼报告厅。","reply":"查到\\u' })),
    );
    await Promise.race([
      firstDelta,
      answer.then(() => assert.fail("The answer was buffered")),
    ]);
    assert.deepEqual(events, [
      { type: "thinking" },
      { type: "thinking", text: "照片上的门牌是东6207。" },
      { type: "thinking", text: "对应二楼报告厅。" },
      { type: "delta", text: "查到" },
    ]);
    upstream.enqueue(
      Buffer.from(
        deepSeekEvent({ content: '623f间。","roomKeys":["2:6207"]}' }) +
          "data: [DONE]\n\n",
      ),
    );
    upstream.close();
    assert.deepEqual(await answer, { roomKeys: ["2:6207"], reply: "查到房间。" });
    assert.deepEqual(events.at(-1), { type: "delta", text: "房间。" });
  },
);

test("assistant events decode across boundaries without a native Unicode decoder", () => {
  const modelEvents = [
    { type: "thinking", text: "核对门牌和楼层。" },
    { type: "delta", text: "找到了🏫" },
    { type: "done", roomKeys: ["1:西6102"], reply: "找到了🏫" },
  ];
  const wire = modelEvents.map(encodeAssistantEvent).join("");
  assert.doesNotMatch(wire, /[^\x00-\x7f]/);
  const events = [];
  const read = readAssistantEvents((event) => events.push(event));
  const bytes = Buffer.from(wire, "ascii");
  for (let i = 0; i < bytes.length; i += 7) read(bytes.subarray(i, i + 7));
  assert.deepEqual(events, modelEvents);
});

test("cloud SSE events keep reasoning and replies separate across WeChat chunks", () => {
  const modelEvents = [
    { type: "thinking", text: "二楼有一个报告厅。" },
    { type: "delta", text: "东6207" },
    { type: "done", roomKeys: ["2:6207"], reply: "东6207" },
  ];
  const sse =
    ": connected\n\n" +
    modelEvents.map((event) => `data: ${encodeAssistantEvent(event)}\n`).join("");
  const received = [];
  const read = readAssistantEvents((event) => received.push(event), { sse: true });
  const bytes = Buffer.from(sse, "ascii");
  for (let offset = 0; offset < bytes.length; offset += 7) {
    read(bytes.subarray(offset, offset + 7));
  }
  assert.deepEqual(received, modelEvents);
});

test("the on-device assistant distinguishes same-number rooms and refines by zone", () => {
  const both = lookupDestinationCatalog("6102 在哪？");
  assert.equal(both.kind, "code");
  assert.deepEqual(both.rooms.map((room) => room.code).sort(), ["东6102", "西6102"]);
  const west = lookupDestinationCatalog("只看西区", both.rooms);
  assert.equal(west.kind, "refine");
  assert.deepEqual(
    west.rooms.map((room) => room.id),
    ["西6102"],
  );
  assert.deepEqual(
    lookupDestinationCatalog("西 ６１０２ 号房间在哪儿？").rooms.map((room) => room.id),
    ["西6102"],
  );
  assert.deepEqual(lookupDestinationCatalog("6102 在哪？", west.rooms).rooms, both.rooms);
});

test("the on-device assistant finds real purposes and keeps the destination floor in scope", () => {
  const report = lookupDestinationCatalog("从一楼主入口到二楼的报告厅怎么走？");
  assert.deepEqual(
    report.rooms.map((room) => room.code),
    ["东6207"],
  );
  const toilets = lookupDestinationCatalog("帮我找一楼西区的洗手间");
  assert.equal(toilets.rooms.length, 2);
  assert(toilets.rooms.every((room) => room.floor === 1 && room.zone === "west"));
  assert.equal(roomMatchesScope(report.rooms[0], toilets.scope), false);
  assert.equal(lookupDestinationCatalog("九楼东区报告厅").kind, "outside");
  assert.deepEqual(lookupDestinationCatalog("7999").rooms, []);
});

test("VisionKit frames use translations only while the session is running and stop on disposal", (t) => {
  t.mock.timers.enable({ apis: ["Date"] });
  let pending;
  let closed = 0;
  const samples = [];
  const view = [0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, -3, 0, 2, 1];
  const session = {
    version: "v2",
    state: 3,
    start: (ready) => ready(),
    requestAnimationFrame(callback) {
      pending = callback;
      return 1;
    },
    cancelAnimationFrame() {
      pending = null;
    },
    getVKFrame: () => ({ camera: { viewMatrix: view } }),
    destroy() {
      closed++;
    },
  };
  const stop = startVisionTracking(
    { createVKSession: () => session },
    { width: 390, height: 700 },
    {},
    {
      sample: (pose) => samples.push(pose),
      error: () => assert.fail("Unexpected camera error"),
    },
  );
  pending();
  session.state = 1;
  t.mock.timers.tick(55);
  pending();
  assert.deepEqual(samples, [null, { x: 2, z: 3 }]);
  assert.deepEqual(alongCalibration({ x: 0, z: 3 }, { x: 4, z: 3 }, samples[1]), {
    progress: 0.5,
    offset: 0,
  });
  assert.equal(cameraTranslation(null), null);
  assert.equal(cameraTranslation(new Float32Array(16)), null);
  stop();
  assert.equal(pending, null);
  assert.equal(closed, 1);
});
