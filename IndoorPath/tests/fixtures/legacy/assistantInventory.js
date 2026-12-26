import { allRooms } from "../../../src/data/building.js";
import { roomMatchesScope } from "./assistantKnowledge.js";

const listIntent =
  /介绍|概览|概况|一览|汇总|列出|列举|全[部楼]|整[栋层楼]|所有|每[间个]|哪些|有什么|有啥|多少间|几间|清单|分别|都[有是]|房间列表/;
const broad = /房间|各室|门牌|房号|场所|地点|功能区|布局|房屋/;
const purposePattern =
  /办公室|教室|报告厅|会议室|接待室|茶水间|(?:男|女)?卫生间|洗手间|厕所|科创中心|活动室/;
const purposes = [
  ...new Set(
    allRooms
      .filter((room) => !room.purposeUncertain)
      .map((room) => room.name.split("（")[0]),
  ),
].sort((a, b) => b.length - a.length);
function requestedPurpose(text) {
  if (/(?:所有|全部)房间.*(?:包括|包含|含)/.test(text)) return "";
  const named = purposes.find((name) => text.includes(name));
  return named || text.match(purposePattern)?.[0]?.replace(/厕所|洗手间/, "卫生间") || "";
}
const scopeOnly =
  /^(?:那|换成|换到|再看|只看|看看|再介绍一下)?(?:[一二\d]+[楼层f])?(?:[东西][区边侧])?(?:的呢|呢|呢怎么样|怎么样|有什么|有哪些)?$/;
const facility = (room) => room.id.startsWith("wc-");

// Preserve the omitted dimension in "那西区呢" or "只看教室" after an overview.
export function findInventory(lookup, previous) {
  const { text, scope, kind } = lookup;
  if (
    lookup.from ||
    kind === "outside" ||
    kind === "code" ||
    /\d{4}|最近|附近|怎么走|怎么去|导航|预约|开放|空闲|几楼|怎么查|如何查|怎么找|怎么切换/.test(
      text,
    )
  )
    return null;
  const scoped = scope.floor !== null || scope.zone !== "all";
  const purpose = requestedPurpose(text);
  // An introduction to one named destination is a detail request.
  if (
    purpose &&
    lookup.rooms.length <= 1 &&
    !/(所有|全部|列出|哪些|只看|只要|几间)/.test(text)
  )
    return null;
  const refine =
    previous &&
    ((scoped && scopeOnly.test(text)) ||
      (purpose && !scoped && /(?:有哪些|哪几间|呢|只看|只要)/.test(text)) ||
      (/^(?:那|只看|只要|其中的|看看|这些|那些)/.test(text) &&
        (purpose || broad.test(text))));
  const overview =
    listIntent.test(text) &&
    (broad.test(text) ||
      purpose ||
      /(?:双理楼|整楼|全楼|整栋楼|这栋楼|[东西][区边侧]|[楼层f])(?:的?情况|都有啥|都有些什么|有哪些|有什么|有啥|怎么样|概览|概况|一览|吧|呢)?$/.test(
        text,
      ));
  if (
    !refine &&
    !overview &&
    !(scoped && /^(?:双理楼)?(?:[一二\d]+[楼层f])?(?:[东西][区侧])?的?房间$/.test(text))
  )
    return null;
  const filter = {
    floor: scope.floor ?? (refine ? previous.floor : null),
    zone: scope.zone === "all" && refine ? previous.zone : scope.zone,
    purpose: purpose || (refine && !broad.test(text) ? previous.purpose : ""),
  };
  const rooms = allRooms.filter(
    (room) =>
      roomMatchesScope(room, filter) &&
      (!filter.purpose || room.name.includes(filter.purpose)),
  );
  rooms.sort(compareRooms);
  return { filter, rooms };
}

function compareRooms(a, b) {
  return (
    a.floor - b.floor ||
    a.zone.localeCompare(b.zone) ||
    Number(facility(a)) - Number(facility(b)) ||
    a.code.localeCompare(b.code)
  );
}
