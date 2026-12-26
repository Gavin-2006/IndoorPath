import assert from "node:assert/strict";
import test from "node:test";
import { assistantQuestions } from "./fixtures/assistant-questions.mjs";
import {
  answerFromGuide,
  assistantRouteHint,
  fallbackGuideAnswer,
  lookupDestinationCatalog,
} from "./fixtures/legacy/assistantKnowledge.js";

function askLocal(question, previousRooms = []) {
  const match = lookupDestinationCatalog(question, previousRooms);
  return answerFromGuide(match) || fallbackGuideAnswer(match);
}

test("找房间时兼容旧称，给向导的提示统一说房间号", () => {
  for (const term of ["房间号", "房号", "门牌号", "门牌"]) {
    const { rooms } = askLocal(term + "东6207在哪儿？");
    assert.deepEqual(
      rooms.map((room) => room.code),
      ["东6207"],
    );
    const { reply } = askLocal(term + "和地图上写的不一样");
    assert.match(reply, /房间号/);
    assert.doesNotMatch(reply, /门牌/);
  }
});

test("问路时只带入明确的起点，区分乘电梯和不坐电梯", () => {
  const entry = { floor: 1, id: "main-entry" };
  assert.deepEqual(assistantRouteHint("从主入口坐电梯去东6207"), {
    ...entry,
    travelMode: "lift",
  });
  assert.deepEqual(assistantRouteHint("从一楼主入口不坐电梯去东6207怎么走？"), {
    ...entry,
    travelMode: "stairs",
  });
  assert.deepEqual(assistantRouteHint("离西6102最近的厕所"), {
    floor: 1,
    id: "room:西6102",
    travelMode: "",
  });
  assert.equal(assistantRouteHint("从6102去东6207"), null);
  assert.equal(assistantRouteHint("东6207在哪里"), null);
});

test("问答题库覆盖至少一百种不同场景", () => {
  assert(assistantQuestions.length >= 100);
  assert.equal(
    new Set(assistantQuestions.map((item) => item.intent)).size,
    assistantQuestions.length,
  );
  assert.equal(
    new Set(assistantQuestions.map((item) => item.question)).size,
    assistantQuestions.length,
  );
});

for (const { group, intent, question, needs, roomKeys, context } of assistantQuestions) {
  test(`知楼问答｜${group}｜${intent}`, () => {
    const previous = context ? askLocal(context).rooms : [];
    const { reply, rooms, source } = askLocal(question, previous);
    assert(source);
    const shown = [
      reply,
      ...rooms.flatMap((room) => [room.code, room.name, room.zoneName]),
    ].join(" ");
    for (const term of needs) assert(shown.includes(term), `缺少「${term}」：${shown}`);
    if (roomKeys) {
      assert.deepEqual(
        rooms.map((room) => `${room.floor}:${room.id}`).sort(),
        [...roomKeys].sort(),
      );
    }
  });
}

test("没有可靠实时资料时，即使门牌能匹配，也不把房间用途当作实时状态", () => {
  const result = askLocal("东6210现在真的有人上课吗？");
  assert.match(result.reply, /查不到这间房现在有没有人用/);
  assert.deepEqual(result.rooms, []);
});

test("明确要求不乘电梯时，跨层回答使用已开放的楼梯", () => {
  const { reply } = askLocal("从一楼主入口不坐电梯去东6207怎么走？");
  assert.match(reply, /楼梯上至2F/);
  assert.doesNotMatch(reply, /经中央电梯/);
});

test("目的地先出现时，后面补充的当前位置只用作起点", () => {
  const { reply, rooms } = askLocal("老师在小会议室等我。我在西6215门口，往哪边走？");
  assert.match(reply, /从西6215门口.*到西6202门口/);
  assert.deepEqual(
    rooms.map(({ code }) => code),
    ["西6202"],
  );
});

test("再次追问路线时，沿用已经从同号候选中选出的房间", () => {
  const { rooms: candidates } = askLocal("6209");
  const { rooms: selected } = askLocal("是西边那间。", candidates);
  const lookup = lookupDestinationCatalog("从主入口过去呢？", candidates, selected);
  const { rooms, reply } = answerFromGuide(lookup);
  assert.deepEqual(
    rooms.map(({ code }) => code),
    ["西6209"],
  );
  assert.match(reply, /主入口.*楼梯.*西6209/);
});
