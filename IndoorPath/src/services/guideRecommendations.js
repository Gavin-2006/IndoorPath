import {
  destinationRooms,
  destinationFor,
  floorOptions,
  getFloor,
} from "../data/building.js";
import {
  findOrigin,
  normalize,
  rankDestinations,
  roomMatchesScope,
  scopeFor,
  toiletWords,
} from "./nearby.js";
import { getOrigin } from "./navigationOrigin.js";
import { canUse, mapOutdated, status, versionInfo } from "./passages.js";

export const placeKey = (room) => room.floor + ":" + room.id;
const area = (room) =>
  (floorOptions.find((f) => f.floor === room.floor)?.name || room.floor + "楼") +
  room.zoneName;
const genderOf = (room) => room.name.match(/[男女]/)?.[0] || "";
const validLevel = (n) => floorOptions.some((f) => f.floor === n);
const blankScope = { floor: null, zone: "all" };
const roomPlan = (room) => ({ kind: "room", target: placeKey(room) });

export function pointForKey(key) {
  const i = key.indexOf(":");
  const floor = Number(key.slice(0, i)),
    id = key.slice(i + 1);
  if (!validLevel(floor)) return null;
  const start = id.startsWith("@") ? id.slice(1) : "room:" + id;
  return getOrigin(getFloor(floor), start) ? { floor, id: start } : null;
}

function targetRoom(key) {
  const i = key.indexOf(":"),
    floor = Number(key.slice(0, i));
  return validLevel(floor) && destinationFor(getFloor(floor), key.slice(i + 1));
}

function originText(value) {
  return value
    .replace(/^(?:我?(?:现在|就|已经)?[人站]?在|我?从)/, "")
    .replace(/(?:门口|出发|旁边|附近)?(?:了)?$/, "");
}

// Accept a small vocabulary only when it accounts for the entire request.
// Constraints, comparisons, negative statements and multiple goals need interpretation first.
function simpleFacility(text) {
  const kind = toiletWords.test(text)
    ? "toilet"
    : text.includes("教室")
      ? "classroom"
      : "";
  if (
    !kind ||
    /不|别|无障碍|亲子|所有|全部|都在|几个|几间|哪些|楼梯|电梯|轮椅|母婴/.test(text)
  )
    return;
  // “我在西6102，离我最近的厕所” names a door. Keep it ahead of the saved position.
  text = text
    .replace(/距离/g, "离")
    .replace(/离(?:我|我这里|这里|当前位置)(?=最近|较近|更近|近的)/g, "");
  let from = "";
  const near = text.match(/离(.+?)(?:最近|较近|更近|近的)/);
  const byDoor = text.match(
    /([东西]?\d{4}|主入口|大门|报告厅)(?:门口)?(?:附近|旁边|周围)/,
  );
  const start = text.match(
    /^(?:我?从|我?(?:现在|已经|就)?[人站]?在)(?!哪|何处|什么地方)(.+?)(?:门口|出发|进来|(?=我?想|我?要|请问|到|去|找|怎么去|上厕所|附近|最近|[男女]?(?:卫生间|厕所|洗手间|教室)))/,
  );
  const match = near || byDoor || start;
  if (match) {
    from = originText(match[1]);
    text = text.replace(match[0], "");
  }
  if (kind === "toilet")
    text = text.replace(/([东西])(?=[男女](?:厕|卫生间|洗手间))/, "$1区");
  const scope = scopeFor(text);
  if (scope.levels.length > 1 || (scope.levels.length && scope.floor === null)) return;
  const gender =
    text.includes("男") && text.includes("女") ? "" : text.match(/[男女]/)?.[0] || "";
  if (kind === "classroom" && gender) return;
  const rest = text
    .replace(
      kind === "toilet"
        ? /[男女]*(?:卫生间|厕所|洗手间|盥洗室|公厕|茅厕|厕|bathroom|restroom|wc)/g
        : /教室/,
      "",
    )
    .replace(/(?:[一二三四五六七八九十\d]+(?:楼|层|f)|[东西](?:区|边|侧|头|翼|端))/g, "")
    .replace(
      /(?:你好|您好|请问|请|麻烦|谢谢|帮我|可以|有点急|很急|急|现在|我|想要|需要|想|要|去|上|找|寻|带|导航|到|离|这儿|这里|附近|旁边|周围|最近|较近|更近|哪里|哪儿|哪边|哪|何处|什么地方|有没有|有|在|怎么|走|个|间|一下|一|的|是|能|吗|呢|呀|啊|吧|了)/g,
      "",
    );
  if (rest) return;
  const plan = { kind, floor: scope.floor, zone: scope.zone, gender };
  if (from && !/^(我|这里|我这里|这儿|目前位置|当前位置)$/.test(from)) {
    if (
      /\d{4}/.test(from) &&
      !/^(?:[一二三四五六七八1-8][楼层f])?[东西]?\d{4}$/.test(from)
    )
      return;
    const origin = findOrigin(from);
    if (!origin) {
      // An ambiguous stated origin must never fall back to the saved one.
      if (
        !/^(?:[东西]?\d{4}|[一二三四五六七八九十\d]+(?:楼|层|f)(?:[东西][区边侧])?|[东西][区边侧]|电梯口|门厅)$/.test(
          from,
        )
      )
        return;
      plan.unresolved = from;
    } else plan.origin = origin;
  }
  return plan;
}

function followUp(text, previous) {
  const plan = previous?.meta?.plan;
  if (!plan) return;
  if (previous.meta.needsOrigin || /^(?:我在|从)/.test(text)) {
    const from = originText(text);
    if (
      /^(?:[东西]?\d{4}|主入口|入口|大门|报告厅|(?:[一二三四五六七八\d](?:楼|层|f))?(?:中央门厅|电梯厅))$/.test(
        from,
      )
    ) {
      const origin = findOrigin(from);
      return { ...plan, origin, unresolved: origin ? "" : from };
    }
  }
  if (plan.kind === "room") return;
  if (
    /^(?:那|只看|换成?|要|只要|我想去)?(?:[男女](?:厕(?:所)?|卫生间|洗手间)?|[东西][边侧区]|[一二三四五六七八九十\d]+[楼层f])(?:的|那个|那间|就行|呢|吧)*$/.test(
      text,
    )
  ) {
    const scope = scopeFor(text);
    if (scope.levels.length && !scope.floor) return;
    const gender = text.match(/[男女]/)?.[0];
    if (gender && plan.kind !== "toilet") return;
    return {
      ...plan,
      gender: gender || plan.gender,
      floor: scope.floor ?? plan.floor,
      zone: scope.zone === "all" ? plan.zone : scope.zone,
      excluded: [],
    };
  }
  if (
    /^(?:还?有(?:没有)?(?:其他|其它|别的)|换一[个间处]|再推荐一[个间处])的?(?:吗|呢)?$/.test(
      text,
    )
  ) {
    return {
      ...plan,
      excluded: [...new Set([...(plan.excluded || []), ...previous.rooms.map(placeKey)])],
    };
  }
}

function localAnswer(reply, rooms = [], meta = {}) {
  return {
    reply,
    rooms,
    inventory: false,
    source: "地图推荐",
    meta: { ...versionInfo(), ...meta },
  };
}

export function localGuideAnswer(question, previous, session) {
  const text = normalize(question).replace(/^(?:你好|您好|请问|请|麻烦|帮我)+/, "");
  if (
    /^(?:地图上?)?(?:怎么|怎样|如何)(?:看|查看|显示|找)(?:全部|所有|整层的?)?(?:房间号|门牌号?)$/.test(
      text,
    )
  )
    return localAnswer("选楼层后点「显示房间号」。在地点详情里，点「看整层房间号」。");
  if (previous?.meta?.ambiguous && /^(?:只看)?[东西]区$/.test(text)) {
    const match = previous.rooms.find((r) => r.zone === scopeFor(text).zone);
    if (match) return resolvePlan(roomPlan(match), session);
  }
  const plan = followUp(text, previous) || simpleFacility(text);
  if (plan) return resolvePlan(plan, session);
  const code = text.match(
    /^(?:我要去|我想去|我想找|去|找|带我去|导航到|怎么去)?([东西]?\d{4})(?:在哪[儿里边]?|怎么走|怎么去|在几楼)?$/,
  )?.[1];
  if (!code) return;
  const rooms = destinationRooms.filter((r) => r.code.endsWith(code));
  if (rooms.length > 1)
    return localAnswer(
      rooms.map((r) => r.code + "是" + r.name).join("，") + "。你要找哪一间？",
      rooms,
      { ambiguous: true },
    );
  if (rooms.length === 1) return resolvePlan(roomPlan(rooms[0]), session);
}

// Only explicit origins are stored in a plan. The current position is read afresh on return.
export function resolvePlan(plan, session, source = "地图推荐") {
  const answer = (reply, rooms = [], extra = {}) => ({
    ...localAnswer(reply, rooms, { plan, ...extra }),
    source,
  });
  if (mapOutdated()) return answer("地图已更新，请重新打开后再问路。");
  const origin = plan.origin || session?.position;
  const target = plan.kind === "room" ? targetRoom(plan.target) : null;
  const candidates = target
    ? [target]
    : destinationRooms.filter((r) => {
        if (plan.kind === "room" || !roomMatchesScope(r, { ...blankScope, ...plan }))
          return false;
        if (plan.kind === "classroom") return r.name === "教室" && !r.purposeUncertain;
        return (
          plan.kind === "toilet" &&
          r.id.startsWith("wc-") &&
          (!plan.gender || genderOf(r) === plan.gender)
        );
      });
  if (!candidates.length) return answer("没找到符合条件的地点。");
  const places = candidates.filter(
    (r) =>
      canUse("floor:" + r.floor, status.value) && !plan.excluded?.includes(placeKey(r)),
  );
  if (!places.length)
    return answer(
      plan.excluded?.length ? "没有其他符合条件的地点了。" : "目的地所在楼层暂时封闭。",
    );
  const location = target
    ? target.isEntrance
      ? "主入口在一楼。"
      : target.code + "在" + area(target) + "。"
    : "";
  if (
    plan.unresolved ||
    !origin ||
    !validLevel(origin.floor) ||
    !getOrigin(getFloor(origin.floor), origin.id)
  ) {
    const prompt =
      plan.unresolved &&
      /^\d{4}$/.test(plan.unresolved) &&
      destinationRooms.filter((r) => r.code.endsWith(plan.unresolved)).length > 1
        ? "你在东" + plan.unresolved + "还是西" + plan.unresolved + "门口？"
        : "你旁边的房间号或地标是什么？";
    return answer(location + prompt, target ? [target] : [], { needsOrigin: true });
  }
  const ranked = rankDestinations(
    places,
    origin,
    plan.mode || session?.travelMode,
    !plan.mode,
  );
  if (!ranked.length)
    return answer(
      location +
        (plan.mode === "lift"
          ? "目前没有可用的电梯路线。"
          : "从这个起点暂时没有符合条件的路线。"),
    );
  const best =
    plan.kind === "toilet" && !plan.gender
      ? ranked.filter(
          ({ room }, i) =>
            ranked.findIndex((p) => genderOf(p.room) === genderOf(room)) === i,
        )
      : ranked.slice(0, 1);
  const rooms = best.map((p) => p.room);
  const first = rooms[0];
  const lead = plan.excluded?.length ? "另一处" : "最近的";
  const oneArea = rooms.every((r) => area(r) === area(first));
  const sameTurn = best.every(
    (p) =>
      p.route.segments[0].directions[0]?.title ===
      best[0].route.segments[0].directions[0]?.title,
  );
  let reply = location;
  if (!target) {
    if (rooms.length > 1 && oneArea && sameTurn)
      reply = lead + "卫生间在" + area(first) + "。";
    else if (rooms.length > 1)
      reply = rooms.map((r) => r.name + "在" + area(r)).join("，") + "。";
    else
      reply =
        lead +
        first.name +
        "在" +
        area(first) +
        (plan.kind === "classroom" ? "，房间号是" + first.code : "") +
        "。";
  }
  const routes = best.map(({ room, mode, route }) => {
    const step = route.segments[0].directions[0];
    const here =
      origin.floor === room.floor &&
      origin.id === (room.isEntrance ? "main-entry" : "room:" + room.id);
    const cue = here
      ? "你已在" + room.code + (room.isEntrance ? "" : "门口") + "。"
      : (step?.summary || "") +
        (route.transitions.length && !step?.summary.includes(route.transitions[0].name)
          ? "经" +
            route.transitions[0].name +
            "到" +
            route.transitions[0].toFloor +
            "楼。"
          : "");
    return {
      key: placeKey(room),
      mode,
      cue,
      here,
      action: room.id.startsWith("wc-") ? "去" + genderOf(room) + "厕" : "查看路线",
    };
  });
  // Use the shared, verified departure only. The two doors can have different final turns.
  if (oneArea && sameTurn && routes.length === 2 && !routes.some((r) => r.here)) {
    const title = best[0].route.segments[0].directions[0]?.title || "";
    const common =
      routes[0].cue === routes[1].cue
        ? routes[0].cue
        : !title || /[男女](?:卫生间|厕)/.test(title)
          ? ""
          : title + "。";
    if (common) {
      reply += common;
      for (const route of routes) route.cue = "";
    }
  }
  return answer(reply, rooms, { routes });
}
