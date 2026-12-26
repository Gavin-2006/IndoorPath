import test from "node:test";
import assert from "node:assert/strict";
import {
  localGuideAnswer,
  resolvePlan,
  placeKey,
} from "../src/services/guideRecommendations.js";
import { prepareAssistantRequest } from "../src/services/guideRequest.js";
import { status, versionInfo, edgeKey } from "../src/services/passages.js";
const east = { position: { floor: 1, id: "room:6107" } };
const ask = (q, session = east, previous) => localGuideAnswer(q, previous, session);
const keys = (answer) => answer.rooms.map(placeKey);

test("重复口语和明确起点直接按地图回答，问句里的起点优先", () => {
  for (const question of [
    "我想上厕所，厕所在哪？",
    "卫生间在什么地方",
    "我想找一下距离我最近的洗手间",
    "我现在很急，想上厕所！",
  ]) {
    assert.deepEqual(keys(ask(question)), ["1:wc-east-men", "1:wc-east-women"], question);
  }
  assert.deepEqual(keys(ask("从主入口到卫生间怎么走")), ["1:wc-east-men", "1:wc-women"]);
  assert.deepEqual(keys(ask("我在西6102，想去离我最近的厕所")).sort(), [
    "1:wc-men",
    "1:wc-women",
  ]);
  assert.doesNotMatch(ask("离9999最近的厕所").reply, /东9999|西9999/);
});

test("同向只说一次起步动作，主入口男女厕不同向就分别显示", () => {
  const shared = ask("你好，你好我要去厕所，请问在哪里");
  assert.deepEqual(keys(shared), ["1:wc-east-men", "1:wc-east-women"]);
  assert.match(shared.reply, /一楼东区。背对东6107，右转/);
  assert(shared.meta.routes.every((r) => !r.cue));
  const split = ask("附近的卫生间", { position: { floor: 1, id: "main-entry" } });
  assert.deepEqual(keys(split), ["1:wc-east-men", "1:wc-women"]);
  assert.doesNotMatch(split.reply, /左转|右转/);
  assert.match(split.meta.routes[0].cue, /右转/);
  assert.match(split.meta.routes[1].cue, /左转/);
  assert.doesNotMatch(JSON.stringify(split.meta.routes), /米|分钟/);
  assert.deepEqual(keys(ask("我在西6102，厕所在哪儿")).sort(), [
    "1:wc-men",
    "1:wc-women",
  ]);
  const next = ask("女厕呢", east, shared);
  assert.deepEqual(keys(next), ["1:wc-east-women"]);
  assert.deepEqual(keys(ask("还有其他的吗", east, next)), ["1:wc-women"]);
  assert.deepEqual(keys(ask("二楼西区女厕在哪")), ["2:wc-women"]);
  const atDoor = ask("男厕在哪", { position: { floor: 1, id: "room:wc-east-men" } });
  assert(atDoor.meta.routes[0].here);
});

test("缺起点、同号房间都先澄清，不偷用上一个起点", () => {
  const missing = ask("卫生间在哪", {});
  assert(missing.meta.needsOrigin);
  assert.deepEqual(keys(missing), []);
  const unclear = ask("离6102最近的厕所");
  assert(unclear.meta.needsOrigin);
  assert.match(unclear.reply, /东6102还是西6102/);
  assert.match(ask("西6102", east, unclear).reply, /一楼西区/);
  const ambiguous = ask("6102在哪里");
  assert.deepEqual(keys(ask("只看西区", east, ambiguous)), ["1:西6102"]);
  assert.equal(ask("附近有教室吗").rooms.length, 1);
  assert.match(ask("怎么查看所有房间号").reply, /看整层房间号/);
});

test("封路重算，同层无路才换层，限定楼层时不会改去别层", (t) => {
  const saved = status.value;
  t.after(() => {
    status.value = saved;
  });
  const plan = ask("厕所在哪").meta.plan;
  const closed = { [edgeKey(1, "6110-approach", "wc-east-men-approach")]: "检修" };
  status.value = { ...versionInfo(), closed, targets: {} };
  assert.deepEqual(keys(resolvePlan(plan, east)).sort(), ["1:wc-men", "1:wc-women"]);
  status.value = {
    ...status.value,
    closed: { ...closed, [edgeKey(1, "west-landing", "west-wc")]: "检修" },
  };
  assert(resolvePlan(plan, east).rooms.every((r) => r.floor === 2));
  assert.equal(resolvePlan(plan, east).rooms.length, 2);
  assert.equal(ask("一楼厕所在哪").meta.routes, undefined);
});

test("多条件、清单和照片交给模型理解，起点与本机起步提示留在设备", () => {
  const previous = { ...ask("厕所在哪"), phase: "done", question: "厕所在哪" };
  for (const question of [
    "我在东6107不想走楼梯去厕所",
    "亲子卫生间",
    "厕所和教室都在哪",
    "所有卫生间",
    "无障碍厕所",
    "卫生间开放吗",
  ]) {
    const request = prepareAssistantRequest({ question }, [previous], null, east);
    assert(!request.local, question);
    assert(request.payload.context.hasPosition);
    assert(!request.payload.context.previousReply);
    assert.doesNotMatch(JSON.stringify(request.payload.context), /6107|右转/);
  }
  assert(
    !prepareAssistantRequest({ question: "厕所在哪", hasPhoto: true }, [], null, east)
      .local,
  );
});
