import { floors } from "../../src/data/building.js";
import { routeBetweenFloors } from "../../src/services/routing.js";
import { getOrigin } from "../../src/services/navigationOrigin.js";
export const places = floors.flatMap((f) => f.rooms);
export const floorData = (f) => floors[f - 1];
export const findRoom = (f, id) => floorData(f)?.rooms.find((r) => r.id === id);
export const nameOf = (p) =>
  p.id === "main-entry"
    ? "主入口"
    : p.name.replace("（人工智能学院）", "").replace("门厅弧形楼梯口", "弧形楼梯口");
export const keyOf = (q) => q.floor + ":" + q.id;
export const anchor = (f, id) => {
  let pt = getOrigin(floorData(f), id);
  return pt ? { ...pt, floor: Number(f) } : null;
};
export const findFromRoom = (r) => anchor(r.floor, "room:" + r.id);
export const buildRoute = (o, d, travel) =>
  o && d ? routeBetweenFloors(o.floor, o.id, d.floor, d.id, travel) : null;
const cost = (o, d, mode) => {
  if (o.floor !== d.floor) return 1e5;
  const rt = buildRoute(o, d, mode);
  if (!rt) return Infinity;
  return rt.segments.reduce(
    (sum, s) =>
      sum +
      s.points
        .slice(1)
        .reduce((t, p, i) => t + Math.hypot(p.x - s.points[i].x, p.z - s.points[i].z), 0),
    0,
  );
};
export const origins = [
  ...floors.flatMap((f) =>
    f.startPoints.map((p) => anchor(f.building.floor, p.id)).filter(Boolean),
  ),
  ...places.map(findFromRoom),
];
const decode = (s) =>
  s
    .replace(/\s|[，。？?!、]/g, "")
    .replace(/１/g, "1")
    .replace(/２/g, "2")
    .replace(/一(层|楼)/g, "1楼")
    .replace(/二(层|楼)/g, "2楼")
    .toLowerCase();
export function search(raw, known, travel, fil = 0) {
  let q = decode(raw);
  let near = /附近|最近|身边|就近|旁边/.test(q);
  let mode = /电梯|轮椅|无障碍|行李|推车|不走楼梯/.test(q)
    ? "lift"
    : /楼梯|走楼梯/.test(q)
      ? "stairs"
      : travel;
  let o = known,
    from = "",
    query = q;
  const roomTokens = q.match(/[东西]?6[12]\d{2}/g) || [];
  if (
    roomTokens.length &&
    (near ||
      roomTokens.length > 1 ||
      (/^(从|我在|现在在)/.test(q) &&
        /(去|到|找|前往)/.test(q.slice(q.indexOf(roomTokens[0]) + roomTokens[0].length))))
  ) {
    let arr = places.filter((p) => p.code.endsWith(roomTokens[0]));
    if (arr.length === 1) {
      o = findFromRoom(arr[0]);
      from = roomTokens[0];
    }
  } else if (/主入口|正门|大门/.test(q)) {
    o = anchor(1, "main-entry");
    from = "主入口";
  } else if (/从(1楼|2楼)?(中央)?(门厅|电梯厅)/.test(q)) {
    o = anchor(
      q.startsWith("从2楼") ? 2 : 1,
      q.includes("电梯厅") ? "lift-start" : "hall-center",
    );
    from = nameOf(o);
  }
  if (from)
    query = q.replace(from, "").replace(/^(从|我在)([12]楼)?(中央)?(电梯厅|门厅)/, "");
  let floor = /1楼|1层|1f/.test(query) ? 1 : /2楼|2层|2f/.test(query) ? 2 : 0;
  let tag = query.match(/[东西]?6[12]\d{2}/)?.[0];
  let usage = (query.match(/女厕|女卫生间|女洗手间/) || []).length
    ? "女卫生间"
    : /男厕|男卫生间|男洗手间/.test(query)
      ? "男卫生间"
      : /厕所|卫生间|洗手间|洗漱间|厕|wc|洗手|洗漱/.test(query)
        ? "卫生间"
        : /报告厅|讲座|演讲|报告会|开大会/.test(query)
          ? "报告厅"
          : /教室|上课/.test(query)
            ? "教室"
            : /心理|咨询室/.test(query)
              ? "心理"
              : /辅导员/.test(query)
                ? "辅导员"
                : "";
  const zone = /西区|西男|西女/.test(query)
    ? "west"
    : /东区|东男|东女/.test(query)
      ? "east"
      : "";
  const short = query.replace(
    /(想要|我想|请问|哪里|在哪|怎么走|我要|怎么|房间|查找|主入口|坐电梯|走楼梯|[12](楼|层|f)|西区|东区|去|找|从|到|的|在|号|想|我|问)/g,
    "",
  );
  let term = tag || usage || short;
  if (q && !term && !floor && !zone) term = q;
  const outside = /[3-8三四五六七八](楼|层|f)/.test(query);
  let list = outside
    ? []
    : places.filter(
        (r) =>
          (!floor || floor === r.floor) &&
          (!fil || fil === r.floor) &&
          (!zone || zone === r.zone) &&
          (!term || (r.code + r.name).toLowerCase().includes(term)),
      );
  if (o && (usage || near))
    list = list
      .map((r) => [r, cost(o, r, mode)])
      .sort((a, b) => a[1] - b[1])
      .map((r) => r[0]);
  else if (term) list.sort((a, b) => Number(b.name === term) - Number(a.name === term));
  return {
    list,
    mode,
    near,
    origin: o,
    from,
    term,
    outside,
    needsLift: /轮椅|无障碍/.test(q),
  };
}
const cleanFirst = (s) =>
  s
    .replace("（人工智能学院）", "")
    .replace("门厅弧形楼梯口", "弧形楼梯口")
    .replace("弧形楼梯二楼出口", "弧形楼梯口")
    .replace("二楼电梯厅", "电梯厅")
    .replace("二楼门厅", "门厅");
const distances = (pp) =>
  pp.slice(1).reduce((t, p, i) => t + Math.hypot(p.x - pp[i].x, p.z - pp[i].z), 0);
// Walking instructions follow visible decision points. A transfer is a separate manual confirmation.
export function guide(route) {
  let legs = [],
    dest = route.room;
  route.segments.forEach((s, i) => {
    let points = s.points,
      transfer = route.transitions[i],
      previous = route.transitions[i - 1];
    let start = 0;
    const leg = (end, title, note, goal) => {
      let seg = points.slice(start, end + 1);
      if (seg.length > 1) legs.push({ floor: s.floor, seg, title, note, goal });
      start = end;
    };
    for (let j = 1; j < points.length - 1; j++) {
      let p = points[j],
        next = points[j + 1];
      let toEnd = distances(points.slice(j)),
        soFar = distances(points.slice(start, j + 1));
      if (soFar < 5 || toEnd < 4) continue;
      if (p.id === "hall-center") {
        if (next.id === "lift-start")
          leg(
            j,
            "前往中央门厅",
            "从" +
              cleanFirst(points[start].name) +
              "出发，沿通道走到中央门厅，留意电梯标识。",
            "中央门厅",
          );
        else if (!["hall-west", "hall-east"].includes(next.id))
          leg(
            j,
            "前往" + p.name,
            "沿通道走到门厅，先找到电梯或楼梯标识。",
            cleanFirst(p.name),
          );
      } else if (
        (p.id === "hall-west" && next.x < p.x - 2) ||
        (p.id === "hall-east" && next.x > p.x + 2)
      ) {
        let wing = p.id === "hall-west" ? "西区" : "东区";
        leg(
          j,
          "经门厅转入" + wing + "走廊",
          "从" +
            cleanFirst(points[start].name) +
            "出发，跟随“" +
            wing +
            "”标识找到走廊入口。",
          wing + "走廊",
        );
      } else if (p.id === "west-landing" && next.id === "west-wc") {
        leg(
          j,
          "沿西区走廊到西端楼梯",
          "留意楼梯前厅。卫生间在旁边的短通道内。",
          "楼梯前厅",
        );
      } else if (p.id === "reception-approach" && dest.id === "6207") {
        const exit =
          previous?.id === "hall-stairs"
            ? "从弧形楼梯出口走到东区走廊口，"
            : previous?.kind === "lift"
              ? "从电梯厅走到中央门厅，在门厅转弯，"
              : "沿二楼门厅通道，";
        leg(j, "经过东6209接待室", exit + "往报告厅方向找东6209门牌。", "东6209");
      } else if (p.id === "hall-report" && next.id !== "6207-door" && soFar > 8) {
        leg(j, "走到报告厅前厅", "沿门厅一侧的通道前行，留意报告厅标识。", "报告厅前厅");
      }
    }
    if (transfer) {
      let short = transfer.name.replace("门厅", "");
      if (distances(points.slice(start)) > 0.5)
        leg(
          points.length - 1,
          "前往" + transfer.name,
          transfer.kind === "lift"
            ? "找到中央电梯标识，沿箭头走到电梯门前。"
            : transfer.id === "hall-stairs"
              ? "留意门厅内弧形的楼梯扶手，沿箭头走到楼梯口。"
              : "沿西区走廊到西端楼梯入口。",
          short,
        );
      legs.push({
        floor: s.floor,
        seg: points.slice(-1),
        title:
          (transfer.kind === "lift"
            ? "乘电梯"
            : transfer.toFloor > s.floor
              ? "上楼"
              : "下楼") +
          "到 " +
          transfer.toFloor +
          "F",
        note: transfer.name + " · 先核对楼层标识，到达后再切换地图。",
        goal: transfer.toFloor + "F",
        transfer,
      });
    } else {
      let isWC = dest.id.startsWith("wc-");
      let note = isWC
        ? "沿卫生间标识进入短通道，核对" + dest.code + "标识。"
        : dest.id === "6207"
          ? "走到报告厅前厅，核对入口旁的东6207门牌。"
          : "沿" + dest.zoneName + "通道走到" + dest.code + "门口，核对现场门牌。";
      if (previous && previous.kind === "lift" && start === 0)
        note = "从电梯厅出来，" + note;
      if (points.length > 1)
        leg(
          points.length - 1,
          "找到" + dest.code + (isWC ? "" : "门口"),
          note,
          dest.code,
        );
      else
        legs.push({
          floor: s.floor,
          seg: points,
          title: "核对" + dest.code,
          note,
          goal: dest.code,
        });
    }
  });
  return legs;
}
