import { destinationRooms, floors } from "../data/building.js";
import { getOrigin } from "./navigationOrigin.js";
import { isNavigationDisabled } from "../data/navigationRestrictions.js";
import { routeBetweenFloors } from "./routing.js";

const floorLabel =
  /(第|地下|负|-)?([一二三四五六七八九]?十[一二三四五六七八九]?|[一二三四五六七八九]|\d+)(?:楼|层|f)|b(\d+)(?!\d)/g;
const zoneLabel =
  /([东西])(?:区|边|侧|翼|头|端|(?=[男女](?:厕|卫生间|洗手间)))|east|west/g;

export const toiletWords =
  /卫生间|厕所|[男女]厕|洗手间|盥洗室|公厕|茅厕|restroom|bathroom|wc/;
export function normalize(value) {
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

export function scopeFor(text) {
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
  const supportedFloors = floors.map(({ building }) => building.floor);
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

export function splitJourney(question, text) {
  const clauses = question
    .split(/[，,。！？?!；;]+/)
    .map(normalize)
    .filter(Boolean);
  const leading =
    /^(?:请问|请|帮我)?(?:我?从|我?(?:已经|现在|就)?[人站]?在(?!哪|什么|何处)|.+?把我送到|我被送到)/;
  const originIndex = clauses.findIndex((clause) => leading.test(clause));
  if (originIndex === -1) return { from: "", target: text };

  const [place, destination] = clauses[originIndex]
    .replace(leading, "")
    .split(/(?:出发)?(?:怎么去|想(?:上楼|下楼)?(?:去|找|上)|要去|前往|到|去)(?=.+)/, 2);
  clauses[originIndex] = destination || "";
  const target = clauses.join("");
  if (!place || !target) return { from: "", target: text };
  const from = place
    .replace(/(?:不(?:想|要|能)?|别)?(?:乘|坐|搭|用|走)(?:中央)?电梯.*$|走.*楼梯.*$/, "")
    .replace(/(?:出发|进来|门口)?了$|(?:出发|进来|门口)$/, "");
  return { from, target };
}

function requestedCodes(text) {
  return [
    ...new Set(
      [...text.matchAll(/(?:^|[^\d])([东西]?\d{4})(?!\d)/g)].map(([, code]) => code),
    ),
  ];
}

function matchingCodeRooms(codes, candidates = destinationRooms) {
  return candidates.filter((room) => codes.some((code) => room.code.endsWith(code)));
}

export function findOrigin(text) {
  const scope = scopeFor(text);
  if (
    scope.levels.length &&
    scope.levels.every((floor) => !floors.some((f) => f.building.floor === floor))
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
  if (!place) return null;
  const named = destinationRooms.filter(
    (r) => roomMatchesScope(r, scope) && normalize(r.name) === place,
  );
  if (named.length === 1) return { floor: named[0].floor, id: "room:" + named[0].id };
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

// The plan uses drawing units. Rank by the length of a traversable path,
// without advertising distances in metres or walking times.
export function nearbyToilets(question, session = {}) {
  const text = normalize(question);
  if (!toiletWords.test(text)) return null;
  const explicit =
    text.match(/离(.+?)(?:最近|较近|更近|近的)/)?.[1] ||
    text.match(/([东西]?[0-9]{4})(?:门口)?(?:旁边|附近)/)?.[1] ||
    splitJourney(question, text).from;
  const origin =
    explicit && !/^(?:我|这里|我这里|目前位置|当前位置)$/.test(explicit)
      ? findOrigin(explicit.replace(/门口$/, ""))
      : session.position;
  const floor = floors.find((f) => f.building.floor === origin?.floor);
  const place = floor && getOrigin(floor, origin.id);
  const raw = destinationRooms.filter(
    (r) =>
      r.id.startsWith("wc-") &&
      (!/[男女]/.test(text) || r.name.includes(text.match(/[男女]/)[0])),
  );
  if (!place) return { rooms: raw, needsOrigin: true, explicit };
  const ranked = rankDestinations(raw, origin, session.travelMode);
  return { rooms: ranked.map((r) => r.room), origin: origin.floor + "F · " + place.name };
}

export function rankDestinations(raw, origin, travelMode, allowAlternative = false) {
  const ranked = [];
  for (const room of raw) {
    const path = (mode) =>
      routeBetweenFloors(origin.floor, origin.id, room.floor, room.id, mode);
    let mode = travelMode || "stairs";
    let route = path(mode);
    if (!route && allowAlternative && room.floor !== origin.floor) {
      mode = mode === "lift" ? "stairs" : "lift";
      route = path(mode);
    }
    if (!route) continue;
    let length = (route.transitions || []).reduce(
      (total, link) =>
        total + link.weight + 3 * (Math.abs(link.toFloor - link.fromFloor) - 1),
      0,
    );
    for (const { points } of route.segments) {
      for (let i = 1; i < points.length; i++)
        length += Math.hypot(
          points[i].x - points[i - 1].x,
          points[i].z - points[i - 1].z,
        );
    }
    if (origin.floor === room.floor && origin.id === "room:" + room.id) length = 0;
    ranked.push({
      room,
      route,
      mode,
      length,
      other: Number(room.floor !== origin.floor),
    });
  }
  ranked.sort((a, b) => a.other - b.other || a.length - b.length);
  return ranked;
}
