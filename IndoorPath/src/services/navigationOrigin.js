// A selected room represents its mapped doorway, not the phone's live position.
import { isNavigationDisabled } from "../data/navigationRestrictions.js";
export function getOrigin(floorData, id = "") {
  if (typeof id !== "string") return null;
  if (id.startsWith("room:")) {
    const room = floorData.rooms.find((r) => `room:${r.id}` === id);
    return room
      ? {
          id,
          roomId: room.id,
          anchor: room.anchor,
          x: room.doorX,
          z: room.doorZ,
          name: `${room.code}门口`,
          zone: room.zone,
          kind: "junction",
        }
      : null;
  }
  return (
    floorData.startPoints.find((p) => p.id === id && !isNavigationDisabled(p)) || null
  );
}

const landmarkOrder = [
  "main-entry",
  "hall-center",
  "lift-start",
  "hall-stair-start",
  "west-entry",
  "east-entry",
  "west-stair-start",
  "hall-report",
];
const priority = ({ id }) => {
  const rank = landmarkOrder.indexOf(id);
  return rank < 0 ? landmarkOrder.length : rank;
};
export function searchOrigins(points, query, floor = 0) {
  const raw = query.replace(/\s+/g, "");
  const floorPattern = /(\d+|[一二三四五六七八九十])(?:楼|层|F)/i;
  const number = raw.match(floorPattern)?.[1];
  const requested = number
    ? Number(number) || "一二三四五六七八九十".indexOf(number) + 1
    : 0;
  const term = raw
    .replace(floorPattern, "")
    .replace(/我在|门口/g, "")
    .replace(/厕所|洗手间|盥洗室|^wc$/gi, "卫生间");
  return points
    .filter((p) => {
      if ((floor && p.floor !== floor) || (requested && p.floor !== requested))
        return false;
      return (p.label + (p.hint || "")).replace(/\s+/g, "").includes(term);
    })
    .sort((a, b) => priority(a) - priority(b));
}
