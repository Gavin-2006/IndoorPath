import assert from "node:assert/strict";
import test from "node:test";
import { createAssistantReveal } from "../src/services/assistantReveal.js";

function simulatedReveal(reducedMotion = () => false) {
  const writes = [];
  const tasks = new Map();
  let id = 0;
  let time = 0;
  const reveal = createAssistantReveal({
    write: (text) => writes.push({ time, text }),
    reducedMotion,
    schedule(work, delay) {
      tasks.set(++id, { work, delay });
      return id;
    },
    unschedule(handle) {
      tasks.delete(handle);
    },
  });
  function finishFrames() {
    while (tasks.size) {
      const [handle, { work, delay }] = tasks.entries().next().value;
      tasks.delete(handle);
      time += delay;
      work();
    }
  }
  return { ...reveal, writes, tasks, finishFrames };
}

test("一次收到多段回答时，先见首段再按节奏展开，并保持正文和门牌完整", async () => {
  const reveal = simulatedReveal();
  const text = "东6207在双理楼二楼，是报告厅。先确认起点，再打开房间详情。";
  reveal.append(text.slice(0, 11));
  reveal.append(text.slice(11));
  const ended = reveal.finish(text);
  assert.equal(reveal.writes.length, 1);
  assert.match(reveal.writes[0].text, /^东6207/);
  assert.notEqual(reveal.writes[0].text, text);
  reveal.finishFrames();
  assert.equal(await ended, true);
  assert.equal(reveal.writes.at(-1).text, text);
  assert(reveal.writes.length > 6);
  assert(reveal.writes.at(-1).time >= 450);
  assert(
    reveal.writes.every(
      (frame, i) => i === 0 || frame.text.startsWith(reveal.writes[i - 1].text),
    ),
  );
});

test("点停止时保留已显示文字并撤掉计时，迟到的事件无法再写入", async () => {
  const reveal = simulatedReveal();
  const text = "找到双理楼报告厅，先确认当前位置后再打开房间详情。";
  reveal.append(text);
  const ended = reveal.finish(text);
  const visible = reveal.writes.at(-1).text;
  reveal.stop();
  reveal.append("网络迟到的内容");
  reveal.finishFrames();
  assert.equal(await ended, false);
  assert.equal(reveal.writes.at(-1).text, visible);
  assert.equal(reveal.tasks.size, 0);
});

test("减少动态时直接显示完整回复，保留字符和来源的正常完成时机", async () => {
  const reveal = simulatedReveal(() => true);
  assert.equal(await reveal.finish("你可以查看东6207 🧭"), true);
  assert.deepEqual(reveal.writes, [{ time: 0, text: "你可以查看东6207 🧭" }]);
  assert.equal(reveal.tasks.size, 0);
});

test("校验替换模型回复时，不会重新播放旧回复或遗留定时器", async () => {
  const reveal = simulatedReveal();
  reveal.append("找到了一个地点。");
  assert.equal(await reveal.finish("请核对楼层与门牌。"), true);
  reveal.append("晚到内容");
  reveal.finishFrames();
  assert.equal(reveal.writes.at(-1).text, "请核对楼层与门牌。");
  assert.equal(reveal.tasks.size, 0);
});
