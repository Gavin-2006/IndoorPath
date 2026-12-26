import { bindCatalog } from "../data/catalogSnapshot.js";
import {
  destinationRooms,
  getFloor,
  destinationFor,
  floorOptions,
} from "../data/building.js";
import { localGuideAnswer, pointForKey, resolvePlan } from "./guideRecommendations.js";
import { readSession } from "./session.js";
import { getOrigin } from "./navigationOrigin.js";
import { routeBetweenFloors } from "./routing.js";
import { mapOutdated, versionInfo, syncPassages, status } from "./passages.js";
import { refreshCatalog } from "./catalogSync.js";
export let samplePlace;
bindCatalog(() => {
  samplePlace =
    destinationRooms.find((r) => r.name === "报告厅") ||
    destinationRooms.find((r) => r.numbered) ||
    destinationRooms[0];
});
const key = (r) => r.floor + ":" + r.id;
export function prepareAssistantRequest(turn, past, selected, session = {}) {
  const history = past.filter((t) => t.phase === "done" && !t.error && !t.hasPhoto);
  const previous = history.at(-1);
  const candidates = selected || previous?.rooms || [];
  const local = !turn.hasPhoto && localGuideAnswer(turn.question, previous, session);
  const context = {
    previousRooms: candidates.map(key),
    // A local reply may mention the user's saved doorway or the departure turn.
    previousReply: previous?.meta?.plan ? undefined : previous?.reply?.slice(0, 320),
    hasPosition: Boolean(session.position),
  };
  if (turn.sample)
    Object.assign(context, {
      sample: true,
      sampleText: samplePlace.code + " " + samplePlace.name,
    });
  return {
    local,
    lookup: {},
    candidates,
    payload: {
      ...versionInfo(),
      questions: [...history.slice(-3).map((t) => t.question), turn.question],
      effort: turn.effort,
      context,
    },
  };
}
export async function validateModelAnswer(answer) {
  const { buildingId, snapshotId, passageRevision, route, inventory, rooms, reply } =
    answer;
  if (
    !reply?.trim() ||
    buildingId !== versionInfo().buildingId ||
    !snapshotId ||
    !Number.isSafeInteger(passageRevision)
  )
    throw Error("没收到完整回答，请重试。");
  if (snapshotId !== versionInfo().snapshotId) void refreshCatalog();
  else if (
    route ||
    answer.recommendation ||
    status.value?.passageRevision !== passageRevision
  )
    await syncPassages();
  const source = "DeepSeek · AI 生成";
  const hint = answer.recommendation || route;
  if (hint && snapshotId === versionInfo().snapshotId && !mapOutdated()) {
    const origin = hint.from ? pointForKey(hint.from) : null;
    const plan = answer.recommendation
      ? {
          kind: hint.kind,
          floor: hint.floor || null,
          zone: hint.zone || "all",
          gender: hint.gender || "",
        }
      : { kind: "room", target: route.to };
    if (hint.from && !origin) plan.unresolved = hint.from;
    if (origin) plan.origin = origin;
    if (hint.mode) plan.mode = hint.mode;
    if (passageRevision > versionInfo().passageRevision)
      throw Error("通行情况有变化，请联网后重试。");
    return resolvePlan(plan, readSession(), "AI 理解 · 地图推荐");
  }
  return {
    reply,
    rooms,
    inventory,
    source,
    meta: { buildingId, snapshotId, passageRevision, route },
  };
}
export function staleCard(turn) {
  if (mapOutdated()) return true;
  if (!turn.meta) return false;
  const v = versionInfo();
  return (
    (turn.meta.plan && turn.meta.snapshotId !== v.snapshotId) ||
    turn.meta.buildingId !== v.buildingId ||
    (turn.meta.snapshotId !== v.snapshotId && turn.meta.checkedSnapshot !== v.snapshotId)
  );
}
function parse(value) {
  if (!value) return;
  const i = value.indexOf(":"),
    floor = Number(value.slice(0, i)),
    id = value.slice(i + 1);
  if (!floorOptions.some((o) => o.floor === floor)) return;
  return { floor, id };
}
export function routeCard(turn) {
  if (staleCard(turn)) return null;
  const hint = turn.meta?.route;
  const start = parse(hint?.from),
    target = parse(hint?.to);
  if (!target || !start) return null;
  const room = destinationFor(getFloor(target.floor), target.id);
  const id = start.id.startsWith("@") ? start.id.slice(1) : "room:" + start.id;
  const point = getOrigin(getFloor(start.floor), id);
  if (!point || !room) return null;
  if ((status.value?.passageRevision ?? -1) < turn.meta.passageRevision)
    return { error: "还没核对最新通行情况，请联网后重试。" };
  for (const travelMode of hint.mode ? [hint.mode] : ["stairs", "lift"]) {
    const path = routeBetweenFloors(start.floor, id, room.floor, room.id, travelMode);
    if (path)
      return {
        room,
        from: { floor: start.floor, id, travelMode },
        label: point.name + " → " + room.code,
        steps: path.steps,
      };
  }
  return {
    error: hint.mode === "lift" ? "目前没有可用的电梯路线。" : "这条路线暂时走不通。",
  };
}
