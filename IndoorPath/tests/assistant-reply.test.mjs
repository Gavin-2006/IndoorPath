import test from "node:test";
import assert from "node:assert/strict";
import { replyLines } from "../src/services/assistantReply.js";
import { createDestinationAssistant } from "../server/assistant.js";

const types = (text) => replyLines(text).map((line) => line.kind);
const content = (lines) => lines.map((line) => line.parts.join("")).join("");
const overview =
  "一楼有学生活动场所。\n\n一楼 · 西区\n• 心理咨询室：西6102\n• 辅导员办公室：西6107、西6109\n\n二楼 · 东区\n• 报告厅：东6207";

test("楼层标题与项目逐行显示，房间号作为整体换行，保留每个字", () => {
  const rows = replyLines(overview.replace(/\n/g, "\r\n"));
  assert.deepEqual(types(overview), [
    "paragraph",
    "heading",
    "bullet",
    "bullet",
    "heading",
    "bullet",
  ]);
  assert.deepEqual(rows[3].parts, ["• 辅导员办公室：", "西6107", "、", "西6109", ""]);
  assert.equal(content(rows), overview.replace(/\n/g, ""));
});

test("简单回答保持原样，步骤编号与小数、房间号分开处理", () => {
  assert.deepEqual(types("心理咨询室在一楼西区，房间号是西6102。"), ["paragraph"]);
  assert.deepEqual(types("1. 进门\n2、坐电梯到二楼\n3. 找东6207"), [
    "step",
    "step",
    "step",
  ]);
  assert.deepEqual(types("77.52 平方米。\n6102 在哪里？"), ["paragraph", "paragraph"]);
  assert.deepEqual(replyLines(" \n"), []);
});

test("无换行的历史长回答按完整句子分段，不改写或丢掉段尾", () => {
  const text =
    "双理楼一楼、二楼都分东区和西区。一楼西区有心理咨询室西6102、学工会议室西6108、学生会办公室西6112。东区有学生科创中心东6104、东6105、东6106。二楼东区有报告厅东6207";
  const rows = replyLines(text);
  assert.equal(rows.length, 4);
  assert.equal(content(rows), text);
  assert.deepEqual(types("西6102、".repeat(22)), ["paragraph"]);
});

test("模型流中的换行即使拆成两个数据包，逐字显示与最终回答仍一致", async () => {
  const events = [];
  const ask = createDestinationAssistant({
    apiKey: "test",
    request: async () => {
      const json = JSON.stringify({ reply: overview, roomKeys: [] });
      const body = [...json]
        .map(
          (content) =>
            "data: " + JSON.stringify({ choices: [{ delta: { content } }] }) + "\n\n",
        )
        .join("");
      return new Response(body + "data: [DONE]\n\n");
    },
  });
  const result = await ask(
    { questions: ["介绍一下双理楼"] },
    { emit: (event) => events.push(event) },
  );
  const streamed = events
    .filter((e) => e.type === "delta")
    .map((e) => e.text)
    .join("");
  assert.equal(result.reply, overview);
  assert.equal(streamed, overview);
});
