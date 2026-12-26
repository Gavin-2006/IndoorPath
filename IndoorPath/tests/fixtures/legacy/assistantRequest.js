import { findInventory } from "./assistantInventory.js";
import {
  answerFromGuide,
  lookupDestinationCatalog,
  nearbyToilets,
  roomMatchesScope,
} from "./assistantKnowledge.js";

export const modelSource = "DeepSeek · AI 生成";
const roomKey = (room) => room.floor + ":" + room.id;

// References help the model distinguish destinations. They never become a chat reply.
export function prepareAssistantRequest(turn, past, selectedRooms, session) {
  const history = past.filter((item) => item.phase === "done" && !item.error);
  const previous = history.at(-1);
  const candidates = selectedRooms || previous?.candidateRooms || [];
  const active = selectedRooms || previous?.rooms || [];
  const lookup = lookupDestinationCatalog(
    turn.sample ? "东6207" : turn.question,
    candidates,
    active,
  );
  const context = {};
  if (previous?.source === modelSource)
    context.previousReply = previous.reply.slice(0, 320);
  if (active.length) context.previousRooms = active.map(roomKey);
  const inventory =
    !turn.hasPhoto && !turn.sample && findInventory(lookup, previous?.inventory);
  let ranked = false;
  if (turn.sample) {
    context.sample = true;
  } else if (inventory) {
    context.inventory = true;
    context.matches = inventory.rooms.map(roomKey);
    // Keep the scope explicit when a follow-up has no matches.
    const { floor, zone, purpose } = inventory.filter;
    context.note = [
      floor ? floor + "楼" : "已收录楼层",
      zone === "all" ? "全部分区" : zone === "west" ? "西区" : "东区",
      purpose || "全部房间与设施",
    ].join(" · ");
  } else if (!turn.hasPhoto) {
    const nearby = /最近|较近|附近|离我近|旁边/.test(turn.question)
      ? nearbyToilets(turn.question, session)
      : null;
    if (nearby) {
      // Send the public facility order only. The saved origin stays on the device.
      ranked = Boolean(nearby.origin);
      context.matches = nearby.rooms.map(roomKey);
      context.note = ranked
        ? "先列同一层的卫生间，再按走过去的远近排序。没有结果时说暂时没找到可以走的路线。"
        : "起点尚未确定。请先问附近的房间号、楼梯或电梯，不能判断哪一间最近。";
    } else {
      const reference = answerFromGuide(lookup);
      if (reference) {
        context.matches = reference.rooms.map(roomKey);
        context.note = reference.reply.slice(0, 640);
      }
    }
  }
  const questions = history
    .filter((item) => !item.hasPhoto && item.source === modelSource)
    .slice(-3)
    .map((item) => item.question);
  questions.push(turn.question);
  return {
    lookup,
    candidates,
    ranked,
    inventory,
    payload: { questions, effort: turn.effort, context },
  };
}

export function validateModelAnswer(answer, request) {
  const reply = typeof answer?.reply === "string" ? answer.reply.trim() : "";
  if (!reply) throw new Error("这次没收到回答，请重试。");
  let rooms = answer.rooms;
  if (request.inventory) {
    rooms = request.inventory.rooms;
  } else if (request.ranked) {
    const order = request.payload.context.matches;
    rooms = rooms
      .filter((room) => order.includes(roomKey(room)))
      .sort((a, b) => order.indexOf(roomKey(a)) - order.indexOf(roomKey(b)));
  } else {
    rooms = rooms.filter((room) => roomMatchesScope(room, request.lookup.scope));
  }
  return { rooms, reply, source: modelSource, inventory: request.inventory?.filter };
}
