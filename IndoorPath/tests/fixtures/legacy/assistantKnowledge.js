import { allRooms, floors } from "../../../src/data/building.js";
import { catalogSource, guideTopics, mapSource, routeSource } from "./assistantGuide.js";
import { getOrigin } from "../../../src/services/navigationOrigin.js";
import { isNavigationDisabled } from "../../../src/data/navigationRestrictions.js";
import { routeBetweenFloors, searchRooms } from "../../../src/services/routing.js";

const floorLabel =
  /(第|地下|负|-)?([一二三四五六七八九]?十[一二三四五六七八九]?|[一二三四五六七八九]|\d+)(?:楼|层|f)|b(\d+)(?!\d)/g;
const zoneLabel =
  /([东西])(?:区|边|侧|翼|头|端|(?=[男女](?:厕|卫生间|洗手间)))|east|west/g;
const supportedFloors = floors.map(({ building }) => building.floor);
const scopeLabel = `${supportedFloors[0]}–${supportedFloors.at(-1)} 层`;
const toiletWords = /卫生间|厕所|[男女]厕|洗手间|盥洗室|restroom|bathroom|^wc$/;
const stairsOnly =
  /(?:不(?:想|要|能|用|必|打算)?|别)(?:乘|坐|搭|用)(?:中央)?(?:电梯|升降机)/;

const specificAliases = [
  [/咨询接待/, "咨询接待室"],
  [/心理(?:咨询|辅导)/, "心理咨询"],
  [/党政办/, "党政办公室"],
  [/学科建设办/, "学科建设办公室"],
  [/研究生(?:培养|事务)/, "研究生培养"],
  [/副院长.*科研|科研.*副院长/, "副院长及科研助理办公室"],
  [/副院长.*教学|教学.*副院长/, "副院长及教学助理办公室"],
  [/副院长.*行政|行政.*副院长/, "副院长及行政助理办公室"],
  [/副书记/, "副书记"],
  [/书记/, "书记办公室", true],
  [/院长自己|^院长.*办公室|^院长.*哪间/, "院长办公室", true],
  [/学生党员.*档案/, "学生党员档案"],
  [/学工档案/, "学工档案室"],
  [/竞赛指导/, "竞赛指导室"],
  [/物业.*值班室/, "值班室"],
  [
    /(?:学生)?科创中心(?:.*?(?:第|约的是))?([123一二三])(?:号|号室)?/,
    (match) => `学生科创中心${floorNumber(match[1])}`,
  ],
  [/小型综合报告厅|小报告厅/, "小型综合报告厅"],
];
const generalAliases = [
  [/辅导员/, "辅导员办公室"],
  [/学生会/, "学生会办公室"],
  [/社团.*(?:活动|场地)/, "社团活动室"],
  [/科创中心|做科创/, "学生科创中心"],
  [/活动室/, "活动室"],
  [/(?:小会议室|开小会|小型会议)/, "小会议室"],
  [/报告厅|演讲厅|听讲座|听报告/, "报告厅"],
  [/会议|开会/, "会议室"],
  [/女(?:厕|洗手间|卫生间)|女士洗手间|女生用的|women(?:'s)?restroom/, "女卫生间"],
  [
    /男(?:厕|洗手间|卫生间)|男士洗手间|男生用的|(?:^|[^a-z])men(?:'s)?restroom/,
    "男卫生间",
  ],
  [toiletWords, "卫生间"],
  [/接待室|会客室/, "接待室"],
  [/茶水间|茶水房/, "茶水间"],
  [/教务/, "教务办公室"],
  [/教室|上课的地方/, "教室"],
];
const namedPurposes = [...new Set(allRooms.map((room) => room.name))]
  .filter((name) => name !== "用途待核实" && name !== "办公室" && name.length > 2)
  .sort((a, b) => b.length - a.length);

function normalize(value) {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s，,。.!！？?：:、；;]/g, "");
}

function floorNumber(label) {
  if (/^\d+$/.test(label)) return Number(label);
  const digits = "一二三四五六七八九";
  if (!label.includes("十")) return digits.indexOf(label) + 1;
  const [tens, units] = label.split("十");
  return (
    (tens ? digits.indexOf(tens) + 1 : 1) * 10 + (units ? digits.indexOf(units) + 1 : 0)
  );
}

function scopeFor(text) {
  const levels = [
    ...new Set(
      [...text.matchAll(floorLabel)].map(([, prefix, floor, basement]) =>
        basement
          ? -Number(basement)
          : (prefix && prefix !== "第" ? -1 : 1) * floorNumber(floor),
      ),
    ),
  ];
  const zones = [
    ...new Set(
      [...text.matchAll(zoneLabel)].map(([word, zone]) =>
        zone === "东" || word === "east" ? "east" : "west",
      ),
    ),
  ];
  const known = /两层|两楼/.test(text)
    ? supportedFloors
    : levels.filter((floor) => supportedFloors.includes(floor));
  return {
    levels,
    floor: known.length === 1 ? known[0] : null,
    zone: zones.length === 1 ? zones[0] : "all",
  };
}

export function roomMatchesScope(room, { floor, zone }) {
  return (
    (floor === null || room.floor === floor) && (zone === "all" || room.zone === zone)
  );
}

function splitJourney(question, text) {
  const clauses = question
    .split(/[，,。！？?!；;]+/)
    .map(normalize)
    .filter(Boolean);
  const leading =
    /^(?:请问|请|帮我)?(?:我?从|我?(?:已经|现在|就)?[人站]?在|.+?把我送到|我被送到)/;
  const originIndex = clauses.findIndex((clause) => leading.test(clause));
  if (originIndex === -1) return { from: "", target: text };

  const [place, destination] = clauses[originIndex]
    .replace(leading, "")
    .split(/(?:出发)?(?:怎么去|想(?:上楼|下楼)?(?:去|找)|要去|前往|到|去)(?=.+)/, 2);
  clauses[originIndex] = destination || "";
  const target = clauses.join("");
  if (!place || !target) return { from: "", target: text };
  const from = place
    .replace(/(?:不(?:想|要|能)?|别)?(?:乘|坐|搭|用|走)(?:中央)?电梯.*$|走.*楼梯.*$/, "")
    .replace(/(?:出发|进来|门口)?了$|(?:出发|进来|门口)$/, "");
  return { from, target };
}

function compactKeyword(text) {
  return text
    .replace(floorLabel, "")
    .replace(zoneLabel, "")
    .replace(
      /^(?:请问|请|帮我|我想|我要|想|怎么去|就看|去|查一下|查找|找一下|找|只看|查看|只输入|门牌号?|房间号|房号|的)+/,
      "",
    )
    .replace(
      /(?:在哪里|在哪儿|在哪|怎么走|怎么去|有哪些|有什么|有吗|是做什么的|呢|的)+$/,
      "",
    );
}

function requestedCodes(text) {
  return [
    ...new Set(
      [...text.matchAll(/(?:^|[^\d])([东西]?\d{4})(?!\d)/g)].map(([, code]) => code),
    ),
  ];
}

function matchingCodeRooms(codes, candidates = allRooms) {
  return candidates.filter((room) => codes.some((code) => room.code.endsWith(code)));
}

function matchPurpose(keyword, candidates) {
  const specific = specificAliases.find(([pattern]) => pattern.test(keyword));
  const named = namedPurposes.find((name) => keyword.includes(normalize(name)));
  const alias =
    specific || (!named && generalAliases.find(([pattern]) => pattern.test(keyword)));
  const term = alias
    ? typeof alias[1] === "function"
      ? alias[1](keyword.match(alias[0]))
      : alias[1]
    : named || keyword;
  if (alias?.[2]) return candidates.filter((room) => room.name === term);
  return term.length >= 2 ? searchRooms(term, "all", { rooms: candidates }) : [];
}

function isScopedFollowUp(target, scope) {
  if (scope.floor === null && scope.zone === "all") return false;
  const rest = target.replace(floorLabel, "").replace(zoneLabel, "");
  return /^(?:只看|就看|只输入|我想看|我选|是|我在|哪个在|哪间在)?(?:的?(?:那个|那间|就行|也有吗|有吗|呢|啊|可以吗|能.*吗)?)$/.test(
    rest,
  );
}

export function lookupDestinationCatalog(
  question,
  previousRooms = [],
  activeRooms = previousRooms,
) {
  const text = normalize(question);
  const { from, target } = splitJourney(question, text);
  const scope = scopeFor(
    target
      .replace(/(?:不想|不要|别|不必)(?:绕到|绕去|走到|经过|去)[东西]区/g, "")
      .split(/不是(?=(?:第)?[一二两\d]+(?:楼|层|f))/)[0],
  );
  if (from && toiletWords.test(target)) {
    const origin = scopeFor(from);
    if (!scope.levels.length)
      scope.floor = origin.floor ?? findOrigin(from)?.floor ?? null;
    if (scope.zone === "all" && (scope.floor === origin.floor || scope.floor === null))
      scope.zone = origin.zone;
  }
  const meta = { text, from, target, scope };
  const roomsInScope = (rooms) => rooms.filter((room) => roomMatchesScope(room, scope));
  if (
    scope.levels.length &&
    scope.levels.every((floor) => !supportedFloors.includes(floor))
  )
    return { ...meta, kind: "outside", rooms: [] };

  if (isScopedFollowUp(target, scope)) {
    const names = new Set(previousRooms.map((room) => room.name));
    const matchingActive = roomsInScope(activeRooms);
    const rooms =
      /也有吗$/.test(target) && names.size === 1
        ? roomsInScope(allRooms.filter((room) => names.has(room.name)))
        : matchingActive.length
          ? matchingActive
          : roomsInScope(previousRooms);
    return {
      ...meta,
      kind: "refine",
      rooms,
      hadCandidates: previousRooms.length > 0,
    };
  }

  if (activeRooms.length > 0) {
    const origin = text.match(/^从(.+?)(?:过去|出发)(?:呢|怎么走|怎么过去)?$/)?.[1];
    if (
      origin ||
      /^(?:(?:面积)?(?:有)?多大|多少平|几平|(?:是)?用来做什么的?|有什么用)(?:呢|啊|呀)?$/.test(
        target,
      )
    )
      return { ...meta, from: origin || "", kind: "refine", rooms: activeRooms };
    if (stairsOnly.test(text) && /^(?:不|别).*(?:行|可以|能到)(?:吗|么)?$/.test(text))
      return { ...meta, kind: "refine", rooms: activeRooms, stairsOnly: true };
    if (/^(?:就是|找|要|去)?(?:.+?的)?(?:那个|那间)$/.test(target)) {
      const rooms = matchPurpose(compactKeyword(target), activeRooms);
      if (rooms.length) return { ...meta, kind: "refine", rooms };
    }
  }

  const codes = requestedCodes(target);
  if (codes.length) {
    const matched = matchingCodeRooms(codes);
    const compareSameCode =
      codes.every((code) => /^\d+$/.test(code)) && /也是|同号/.test(target);
    return {
      ...meta,
      kind: "code",
      rooms: compareSameCode
        ? matched.filter((room) => roomMatchesScope(room, { ...scope, zone: "all" }))
        : roomsInScope(matched),
      codes,
      knownCode: matched.length > 0,
    };
  }

  const keyword = compactKeyword(target);
  let rooms = matchPurpose(keyword, roomsInScope(allRooms));
  if (
    !rooms.length &&
    scope.floor !== null &&
    /(?:是|是不是)在.+(?:吗|么)$/.test(target)
  ) {
    const otherFloors = matchPurpose(keyword, allRooms);
    if (otherFloors.length === 1) rooms = otherFloors;
  }
  return { ...meta, kind: "keyword", rooms };
}

function answer(rooms, reply, source = catalogSource) {
  return { rooms, reply, source };
}

function roomDescription(room) {
  return `${room.code}（${room.floor}F · ${room.zoneName} · ${room.name}）`;
}

function findOrigin(text) {
  const scope = scopeFor(text);
  if (
    scope.levels.length &&
    scope.levels.every((floor) => !supportedFloors.includes(floor))
  )
    return null;
  const code = requestedCodes(text);
  if (code.length) {
    const rooms = matchingCodeRooms(code).filter((room) => roomMatchesScope(room, scope));
    if (rooms.length === 1) {
      const [room] = rooms;
      return { floor: room.floor, id: "room:" + room.id };
    }
    return null;
  }
  const place = text.replace(floorLabel, "").replace(/^(?:的|在)/, "");
  const choices = floors.flatMap(({ building, startPoints }) =>
    scope.floor !== null && building.floor !== scope.floor
      ? []
      : startPoints
          .filter(
            (point) =>
              !isNavigationDisabled(point) &&
              (normalize(point.name).replace(floorLabel, "") === place ||
                (point.id === "main-entry" &&
                  /^(?:主入口|主大门|入口|大门|人工智能学院入口)$/.test(place))),
          )
          .map((point) => ({ floor: building.floor, id: point.id })),
  );
  return choices.length === 1 ? choices[0] : null;
}

// Only explicit origins become proposed route starts. A question never
// changes the visitor's confirmed position.
export function assistantRouteHint(question) {
  const text = normalize(question);
  const from =
    splitJourney(question, text).from ||
    text.match(/离(.+?)(?:最近|较近|更近|近的)/)?.[1];
  const start = from && findOrigin(from.replace(/门口$/, ""));
  if (!start) return null;
  const travelMode =
    stairsOnly.test(text) || /走.*楼梯/.test(text)
      ? "stairs"
      : /(?:乘|坐|搭|用)(?:中央)?(?:电梯|升降机)/.test(text)
        ? "lift"
        : "";
  return { ...start, travelMode };
}

import { nearbyToilets } from "../../../src/services/nearby.js";
export { nearbyToilets };

export function nearbyAnswer(question, session) {
  if (!/最近|较近|附近|离我近|旁边/.test(question)) return null;
  const result = nearbyToilets(question, session);
  if (!result) return null;
  if (!result.origin)
    return answer(
      result.rooms,
      result.explicit
        ? "请核对起点的楼层和房间号，别漏掉前面的「东」或「西」。"
        : "你附近有什么房间、楼梯或电梯？知道起点后才能看哪间卫生间最近。",
      routeSource,
    );
  if (!result.rooms.length) return answer([], "暂时没找到从这里过去的路。", routeSource);
  const first = result.rooms[0];
  return answer(
    result.rooms,
    "从" +
      result.origin +
      "出发，最近的是 " +
      first.floor +
      "F " +
      first.zoneName +
      first.name +
      "。先列同一层的卫生间，走过去越近，排得越靠前。",
    routeSource,
  );
}

function directionsFor(lookup, room) {
  const originScope = scopeFor(lookup.from);
  if (
    originScope.levels.length &&
    originScope.levels.every((floor) => !supportedFloors.includes(floor))
  ) {
    const label = originScope.levels.some((floor) => floor < 0)
      ? "地下楼层"
      : `${originScope.levels.join("、")} 层`;
    return `${label}还没有地图。到了双理楼 ${scopeLabel}，再确认当前位置就能导航。`;
  }
  const place = findOrigin(lookup.from);
  if (!place)
    return `${roomDescription(room)}。你附近的房间号是多少？确认当前位置后，就能从这里规划路线。`;
  if (place.floor === room.floor && place.id === `room:${room.id}`)
    return `你已经在${room.code}门口，可以确认到达了。`;
  const mode =
    /(?:乘|坐|搭|用)(?:中央)?(?:电梯|升降机)/.test(lookup.text) &&
    !stairsOnly.test(lookup.text)
      ? "lift"
      : "stairs";
  const route = routeBetweenFloors(place.floor, place.id, room.floor, room.id, mode);
  if (!route) return `地图上没找到从这里到${room.code}的路线。请先确认起点。`;
  const [start] = route.segments[0].points;
  const startInstruction =
    place.id === "main-entry" && !/主入口|人工智能学院/.test(lookup.from)
      ? `如果你在${start.name}`
      : `从${start.name}出发`;
  const passesEntranceSteps = route.segments.some(
    ({ floor, points }) => floor === 1 && points.some(({ id }) => id === "hall-south"),
  );
  const accessNote =
    passesEntranceSteps && /腿不方便|行动不便|轮椅|推车|台阶/.test(lookup.text)
      ? "一楼进门后有台阶，请先问问现场工作人员哪里可以通行。"
      : "";
  // Give the model the same ordered landmarks and turns as the route screen.
  const instructions = route.segments.flatMap((segment, index) =>
    segment.directions.map((step) => {
      if (step.kind !== "transfer") return step.summary;
      const transfer = route.transitions[index];
      const direction =
        transfer.kind === "lift"
          ? "乘至"
          : transfer.toFloor > transfer.fromFloor
            ? "上至"
            : "下至";
      return `经${transfer.name}${direction}${transfer.toFloor}F。`;
    }),
  );
  return `${startInstruction}，到${room.code}门口。${instructions.join("")}${accessNote}`;
}

export function fallbackGuideAnswer(lookup) {
  const { kind, rooms, target, scope } = lookup;
  if (kind === "outside")
    return answer(
      [],
      `${scope.levels.some((floor) => floor < 0) ? "地下楼层" : `${scope.levels.join("、")} 层`}还没有地图，目前能导航的是双理楼 ${scopeLabel}。`,
      mapSource,
    );
  if (lookup.stairsOnly)
    return answer(
      rooms,
      "上下楼可以选「走楼梯」。选好起点后，导航会带你走门厅弧形楼梯或西端楼梯。",
      routeSource,
    );
  if (rooms.length > 1 && toiletWords.test(target)) {
    if (/最近|离我近/.test(target))
      return answer(
        rooms,
        "把附近的房间、楼梯或电梯选为当前位置，就能看去卫生间的路线。",
        routeSource,
      );
    if (
      scope.floor === null &&
      /^(?:急|请问|我想找|找)?(?:卫生间|厕所|洗手间)(?:在哪|怎么走)/.test(target)
    )
      return answer(rooms, "你在几楼？告诉我附近的房间号也行。");
  }
  if (rooms.length === 1) {
    const [room] = rooms;
    const currentFloor = lookup.from ? scopeFor(lookup.from).floor : null;
    if (
      currentFloor !== null &&
      currentFloor !== room.floor &&
      /走错楼|楼层.*走错/.test(target)
    )
      return answer(
        rooms,
        `${roomDescription(room)}。要去 ${room.floor}F，先看看附近的房间号，确认一下起点。`,
        routeSource,
      );
    if (lookup.from || /不知道.*(?:在哪|哪儿|位置)/.test(lookup.text))
      return answer(rooms, directionsFor(lookup, room), routeSource);
    if (/面积|几平|多少平|多大|平米/.test(target))
      return answer(
        rooms,
        room.area
          ? `${room.code} 在图上标的是 ${room.area} 平方米，还没到现场量过。`
          : `图上没标 ${room.code} 的面积。`,
      );
    if (
      room.floor === 2 &&
      room.id === "6209" &&
      /从哪一侧|哪侧.*门|入口.*朝|门.*朝向|门.*朝哪边/.test(target)
    )
      return answer(
        rooms,
        "东6209 接待室的门开向二楼门厅一侧。在门厅找东6209就行。",
        routeSource,
      );
    if (/听讲座|听报告/.test(target))
      return answer(
        rooms,
        `${roomDescription(room)}。先确认活动通知上的房间号，再选你所在的入口作为起点。`,
      );
    return answer(rooms, `${roomDescription(room)}。`);
  }
  if (rooms.length > 1) {
    if (/面积|多大|多少平|几平/.test(target) && !/有多远|路程/.test(target)) {
      const byArea = [...rooms].sort((a, b) => (b.area ?? 0) - (a.area ?? 0));
      const entries = byArea
        .slice(0, 3)
        .map(
          (room) => `${room.code}${room.area ? ` ${room.area} 平方米` : " 图上没标面积"}`,
        );
      return answer(
        rooms,
        `找到 ${rooms.length} 间。图上面积分别是${entries.join("、")}${rooms.length > 3 ? "等" : ""}，还没到现场量过。`,
      );
    }
    if (lookup.from && scopeFor(lookup.from).levels.some((floor) => floor < 0))
      return answer(
        rooms,
        `还没有地下楼层的地图。到了双理楼 ${scopeLabel}，可以再选起点。`,
        routeSource,
      );
    if (
      kind === "code" &&
      rooms.length === 2 &&
      rooms[0].floor === rooms[1].floor &&
      rooms[0].code.slice(1) === rooms[1].code.slice(1) &&
      rooms[0].zone !== rooms[1].zone
    ) {
      const names = rooms.map(
        (r) =>
          r.code +
          " 是" +
          (r.purposeUncertain ? "用途待核实的房间" : r.name.split("（")[0]),
      );
      return answer(
        rooms,
        "东西两区都有这个号。" + names.join("，") + "。你要找哪一间？",
      );
    }
    const examples = rooms.slice(0, 3).map(roomDescription).join("、");
    return answer(
      rooms,
      kind === "code"
        ? `找到 ${rooms.length} 间：${examples}。看一下房间号前面的「东」或「西」，再核对一下用途。`
        : `有 ${rooms.length} 个地方符合你的描述，包括${examples}。能确认一下是几楼、哪一边吗？`,
    );
  }
  if (kind === "code")
    return answer(
      [],
      lookup.knownCode
        ? "房间号和你说的楼层或区域对不上，请核对一下。"
        : `双理楼 ${scopeLabel} 没找到 ${lookup.codes.join("、")}。请核对一下房间号。`,
    );
  if (kind === "refine")
    return answer(
      [],
      lookup.hadCandidates
        ? "刚才找到的房间里，没有符合这个范围的。你想找哪一层、哪一边的房间？"
        : "还需要房间号或用途，比如「二楼的报告厅」。",
    );
  return answer(
    [],
    `双理楼 ${scopeLabel} 没找到这个地方。能告诉我完整的房间号、楼层或用途吗？`,
  );
}

export function answerFromGuide(lookup) {
  if (/地下|^b\d+/.test(lookup.from) && lookup.rooms.length) {
    return answer(
      lookup.rooms,
      lookup.rooms.map(roomDescription).join("、") +
        "。还没有地下停车场的地图，请到一楼或二楼再确认位置。",
      routeSource,
    );
  }
  if (
    lookup.rooms.length === 1 &&
    /能(?:否|不能)?进|可以进|让进|进去等|能进去/.test(lookup.text)
  ) {
    return answer(
      lookup.rooms,
      roomDescription(lookup.rooms[0]) +
        "。目前无法确认是否开放，请先看门口的通知或询问管理人员。",
      mapSource,
    );
  }
  if (/原图|重复|两个.*(?:东6212|6212)/.test(lookup.text) && /6212/.test(lookup.text)) {
    const corrected = allRooms.filter(
      (room) => room.floor === 2 && room.code === "东6214",
    );
    return answer(
      corrected,
      "二楼原图把两间房都写成了东6212。现场核对过，靠楼梯的那间是东6214，另一间才是东6212。",
      mapSource,
    );
  }
  const topic = guideTopics.find(({ pattern }) => pattern.test(lookup.text));
  if (topic) {
    const rooms = topic.keepDestination && lookup.from ? lookup.rooms : [];
    return answer(rooms, topic.reply, topic.source);
  }
  return lookup.kind !== "keyword" || lookup.rooms.length
    ? fallbackGuideAnswer(lookup)
    : null;
}
