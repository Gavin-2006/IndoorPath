import { examplesIndex, groups } from "./scenes.js";
import { resolveTrip, tripDetails } from "./recovery.js";
import { paintWalk } from "./walk.js";
import { Model } from "./model.js";
import { displayFloors } from "./stack.js";
import {
  places,
  search,
  findRoom,
  origins,
  keyOf,
  nameOf,
  anchor,
  findFromRoom,
  buildRoute,
  guide,
} from "./journey.js";
const $ = (sel) => document.querySelector(sel);
const ui = $("#ui"),
  app = $("#app"),
  scene = $("#scene");
const icons = {
  cube: "M3 7 12 2l9 5v10l-9 5-9-5z M3 7l9 5 9-5M12 12v10",
  layers: "m2 7 10-5 10 5-10 5z M2 12l10 5 10-5 M2 17l10 5 10-5",
  search: "M18 10a7.5 7.5 0 1 0-15 0 7.5 7.5 0 0 0 15 0ZM16 16l5 5",
  star: "M12 2.8 15 9l6.9.8-5.1 4.9 1.3 6.7-6.1-3.3-6.1 3.3 1.3-6.7-5.1-4.9L9 9Z",
  save: "M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1Z",
  arrow: "M4 12h16m-7-7 7 7-7 7",
  forward: "m9 6 6 6-6 6",
  back: "M14.5 5 7.5 12l7 7",
  down: "m6 9 6 6 6-6",
  close: "M6 6l12 12M18 6 6 18",
  check: "m4 12 5 5 11-11",
  pin: "M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 0 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  locate:
    "M19.5 12a7.5 7.5 0 1 0-15 0 7.5 7.5 0 0 0 15 0ZM12 2v4m0 12v4M2 12h4m12 0h4M14 12a2 2 0 1 0-4 0 2 2 0 0 0 4 0",
  reset: "M3.7 9a8.6 8.6 0 1 1-.1 5M3 3.8v6h6",
  rotate:
    "M9 16H7c-3-.6-5-2-5-4 0-2.6 4.5-5 10-5s10 2.4 10 5c0 2.2-3.2 4.1-7.6 4.7M6 13l3.3 3.2L6 19.5",
  report: "M2.5 20h19M4 20V8l8-5 8 5v12M8 20v-8h8v8M12 12v8M10 8h4",
  room: "M4 21V4h12v17M2 21h20M16 7h4v14M12 12h1",
  toilet:
    "M7.7 5A1.7 1.7 0 1 1 4.3 5a1.7 1.7 0 1 1 3.4 0ZM20 5a1.7 1.7 0 1 1-3.4 0A1.7 1.7 0 1 1 20 5ZM2.5 14V11a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3M5 14v7M7.2 14v7M17 9h2.4l2.2 7h-6.8ZM18.2 16v5",
  class: "M2 4h20M4 4v12h16V4M12 16v5m-4 0h8M8 12l3-3 2 2 3-3",
  grid: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  plan: "m2 5 7-2 7 3 6-2v15l-6 2-7-3-7 2ZM9 3v15m7-12v15",
  lift: "M4 21V4h16v17zM2 21h20M12 4v17m-6-11 2-2 2 2m4 4 2 2 2-2",
  stairs: "M2 20h5v-5h5v-5h5V5h5M3 10l7-7M4 3h6v6",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v5l4 2",
  info: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 11v5M12 7.8v.4",
  go: "m3 11 18-8-8 18-2-8z",
  plus: "M4 12h16M12 4v16",
  swipe: "M12 3v18m-5-5 5 5 5-5M7 8l5-5 5 5",
  minus: "M4 12h16",
  route:
    "M7 6a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0ZM22 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0ZM8 6h9a3 3 0 0 1 0 6H7a3 3 0 1 0 0 6h10",
  edit: "M15 4 3 16l-.8 5L7 20 20 7q2-2 0-4t-5 1ZM14 6l4 4M12 21h10",
};
function icon(id, n = 20, fill = "none") {
  return (
    '<svg aria-hidden="true" width="' +
    n +
    '" height="' +
    n +
    '" viewBox="0 0 24 24" fill="' +
    fill +
    '" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' +
    icons[id] +
    '"/></svg>'
  );
}
const logo =
  '<svg viewBox="0 0 32 32" width="31" height="31" fill="#b9482a" aria-hidden="true"><path d="M16 1 31 8 16 15 1 8Z"/><path d="m1 12 15 7 15-7v5l-15 7L1 17Z" opacity=".72"/><path d="m1 20 15 7 15-7v4l-15 7L1 24Z" opacity=".4"/></svg><strong class="song">知楼</strong>';
const esc = (s) =>
  String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const btn = (action, content, cls = "", aria = "") =>
  '<button type="button" class="' +
  cls +
  '" data-do="' +
  esc(action) +
  '"' +
  (aria ? ' aria-label="' + aria + '"' : "") +
  ">" +
  content +
  "</button>";
const ico = (action, id, name, cls = "") =>
  btn(action, icon(id, 21), "square " + cls, name);
const title = (label, action = "back", right = "") =>
  '<div class="titlebar">' +
  ico(action, "back", "返回") +
  "<h1>" +
  label +
  '</h1><div class="right">' +
  right +
  "</div></div>";
const primary = (a, s, ic = "arrow") => btn(a, s + (ic ? icon(ic, 19) : ""), "primary");
const hero = (r, short = false) =>
  '<div class="roomTitle"><div><div class="over">' +
  r.floor +
  "F  ·  " +
  r.zoneName +
  "</div><h2>" +
  r.code +
  "<span>" +
  r.name.split("（")[0] +
  "</span></h2></div>" +
  saveBtn(r) +
  "</div>";
const fmtOrigin = (o) => o.floor + "F · " + nameOf(o);
const arrows = icon("forward", 16);
const quick = (level = 0) =>
  '<div class="quick">' +
  [
    ["report", "报告厅"],
    ["toilet", "卫生间"],
    level === 1 ? ["room", "办公室"] : ["class", "教室"],
    ["grid", level ? "本层目录" : "全部地点"],
  ]
    .map(([k, n]) =>
      btn(
        k === "grid"
          ? "list" + (level ? ":" + level : "")
          : "search:" + (level ? level + "楼" : "") + n,
        "<span>" + icon(k, 24) + "</span>" + n,
        "quickitem",
      ),
    )
    .join("") +
  "</div>";
const byId = (id) => places.find((q) => keyOf(q) === id);
function saveBtn(r) {
  let saved = memory.saved.includes(keyOf(r));
  return btn(
    "save:" + keyOf(r),
    icon("star", 23, saved ? "currentColor" : "none"),
    "square star " + (saved ? "on" : ""),
    saved ? "取消收藏" : "收藏地点",
  );
}
let toastTimer;
const tip = (s) => {
  let el = $("#toast");
  el.textContent = s;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2100);
};
let mode = "split",
  wing = "",
  sampleDoor = null,
  flat = false,
  dest = null,
  origin = null,
  travel = "stairs",
  route = null,
  steps = [],
  idx = 0,
  level = 0,
  stage = "home",
  expanded = false;
const model = new Model($("#map"), act);
let spaceWatch = new ResizeObserver(() => {
  if (scene.hidden) return;
  let el = $(".space");
  if (!el) return;
  const b = el.getBoundingClientRect(),
    root = app.getBoundingClientRect();
  scene.style.top = b.top - root.top + "px";
  scene.style.bottom = root.bottom - b.bottom + ($(".hint") ? 31 : 0) + "px";
});
function draw(spec) {
  const space = $(".space");
  spaceWatch.disconnect();
  if (space) {
    spaceWatch.observe(space);
    const box = space.getBoundingClientRect(),
      base = app.getBoundingClientRect();
    scene.style.top = box.top - base.top + "px";
    scene.style.bottom = base.bottom - box.bottom + ($(".hint") ? 31 : 0) + "px";
  }
  const prevH = model.h,
    prevW = model.w;
  if (prevH !== scene.clientHeight || prevW !== scene.clientWidth) model.resize(false);
  model.set(spec);
}
const choice = (action, label, active) =>
  btn(action, label, "choice" + (active ? " active" : ""));
const exampleLevels = displayFloors.filter((f) => f.example).map((f) => f.building.floor);
const exampleRange = exampleLevels.length
  ? (exampleLevels.length === 1
      ? exampleLevels[0]
      : exampleLevels.at(-1) - exampleLevels[0] + 1 === exampleLevels.length
        ? exampleLevels[0] + "–" + exampleLevels.at(-1)
        : exampleLevels.join("、")) + "F"
  : "";
function topHome() {
  return (
    '<header><div class="brand">' +
    logo +
    "</div>" +
    btn("info", "双理楼" + icon("down", 14), "where") +
    btn("saved", icon("save", 20) + "常用", "recent") +
    "</header>" +
    btn(
      "finder",
      icon("search", 22) +
        "<span>搜门牌、地点，或一句话问路</span><b>" +
        icon("arrow", 20) +
        "</b>",
      "search",
    )
  );
}
function pickFloor() {
  const inStack = mode === "split" && stage === "home";
  const active = inStack ? model.anchorFloor : Number(mode);
  const levels = displayFloors.map((f) => f.building.floor);
  const keys = [];
  for (let i = 0; i < levels.length; i += 4) keys.unshift(...levels.slice(i, i + 4));
  sheet(
    inStack ? "跳到指定楼层" : "选择楼层",
    '<div class="floorKeys">' +
      keys
        .map((n) =>
          btn(
            (inStack ? "jump:" : "view:") + n,
            n + "F",
            n === active ? "chosenLevel" : "",
            (inStack ? "跳到" : "查看") + n + "楼",
          ),
        )
        .join("") +
      "</div>" +
      (exampleRange
        ? "<small>" + exampleRange + " 的布局和门牌为示意，仅供体验。</small>"
        : ""),
    "",
  );
}
function home() {
  let floor = Number(mode) || 0;
  const split = mode === "split",
    focused = split && wing,
    example = displayFloors[floor - 1]?.example;
  const picker = btn(
    "pickFloor",
    '<span id="range">' + (floor ? floor + "F" : "选楼层") + "</span>" + icon("down", 15),
    "choice levelPick" + (floor ? " active" : ""),
    "选择楼层",
  );
  let modes = [
    ["whole", icon("cube", 17) + "整楼"],
    ["split", icon("layers", 17) + "分层"],
  ];
  let controls =
    '<div class="controls"><div class="switch">' +
    modes.map(([v, l]) => choice("view:" + v, l, mode === v)).join("") +
    picker +
    "</div>" +
    (floor
      ? btn(
          "flat",
          icon(flat ? "cube" : "plan", 17) + (flat ? "立体" : "平面"),
          "viewtype",
        )
      : ico("reset", "reset", "复位视角", "reset")) +
    "</div>";
  let tray =
    '<div class="tray homeTray">' +
    (example
      ? '<div class="demoFloor"><div><b>' +
        (sampleDoor?.floor === floor ? sampleDoor.code : floor + "F") +
        " · 示意布局</b><small>本层仅供查看</small></div>" +
        btn("view:split", icon("layers", 17) + "返回分层", "toSplit") +
        "</div>"
      : floor
        ? '<div class="listCap"><b>' +
          ("一二三四五六七八"[floor - 1] + "楼") +
          "</b>" +
          btn("list:" + floor, "本层 " + floorDataCount(floor) + " 个地点" + arrows) +
          "</div>"
        : "") +
    (memory.trip ? resumeCard() : example ? "" : quick(floor)) +
    "</div>" +
    nav("home");
  ui.innerHTML =
    '<div class="head">' +
    (focused
      ? title(
          (wing === "west" ? "西区" : "东区") + "门牌",
          "wing",
          picker + ico("reset", "reset", "复位视角"),
        )
      : (expanded ? title("楼层导览", "expand") : topHome()) + controls) +
    "</div>" +
    mapSpace(
      example && expanded
        ? "本层布局和门牌为示意"
        : floor
          ? flat
            ? "拖动平移 · 点选房间"
            : "拖动旋转 · 点选房间"
          : mode === "split"
            ? ""
            : "拖动旋转 · 点分层看内部",
      !!floor,
    ) +
    (split
      ? '<div class="stackNote">' +
        icon("swipe", 15) +
        '<span id="swipeHint"></span><span id="turnHint">左右旋转</span>' +
        (exampleRange ? "<span>" + exampleRange + " 为示意</span>" : "") +
        "</div>" +
        wingControls()
      : "") +
    (expanded || focused ? "" : tray);
  const label = $("#range"),
    hint = $("#swipeHint"),
    turn = $("#turnHint"),
    thumb = $(".scrollTrack i");
  draw({
    mode: floor ? "floor" : mode,
    levels: displayFloors,
    range: (low, high, offset) => {
      const text = low + "–" + high + "F";
      const direction = model.cam.zoom > 1.28 ? "左右平移" : "左右旋转";
      if (turn.textContent !== direction) turn.textContent = direction;
      if (label.textContent !== text) {
        label.textContent = text;
        label.parentElement.setAttribute(
          "aria-label",
          "选择楼层，当前显示" + low + "至" + high + "楼",
        );
        hint.textContent =
          low === 1
            ? "下拉看高层"
            : high === displayFloors.length
              ? "上推看低层"
              : "上下滑动看楼层";
        thumb.style.height = ((high - low + 1) / displayFloors.length) * 100 + "%";
      }
      thumb.style.bottom = (offset / displayFloors.length) * 100 + "%";
    },
    selected: example ? sampleDoor : null,
    wing: focused || "",
    flat,
    floor,
    mark: here()?.floor === floor ? here() : null,
  });
}
function wingControls() {
  const options = [
    ["", "全景"],
    ["west", "西区门牌"],
    ["east", "东区门牌"],
  ];
  return (
    '<div class="wingControls" role="group" aria-label="分层视图的门牌范围">' +
    options
      .map(
        ([id, label]) =>
          '<button type="button" data-do="wing:' +
          id +
          '" aria-pressed="' +
          (id === wing) +
          '">' +
          (id ? '<i class="' + id + '"></i>' : icon("layers", 16)) +
          label +
          "</button>",
      )
      .join("") +
    "</div>"
  );
}
const floorDataCount = (f) => places.filter((r) => r.floor === f).length;
function mapSpace(hint = "", tools = true) {
  return (
    '<div class="space">' +
    (stage === "home" && mode === "split"
      ? '<div class="scrollTrack" aria-hidden="true"><i></i></div>'
      : "") +
    (stage === "home" && !(mode === "split" && wing)
      ? '<div class="mapextras">' +
        ico("expand", "expand", expanded ? "收起地图" : "展开地图") +
        ico("here", "locate", "回到当前位置") +
        "</div>"
      : "") +
    (hint ? '<div class="hint">' + icon("rotate", 18) + hint + "</div>" : "") +
    (tools
      ? '<div class="tools">' +
        ico("plus", "plus", "放大") +
        ico("minus", "minus", "缩小") +
        ico("reset", "reset", "复位视角") +
        "</div>"
      : "") +
    "</div>"
  );
}
function detail() {
  let text =
    dest.id === "6207"
      ? "从二楼门厅经过东6209接待室，前往报告厅前厅。"
      : dest.id.startsWith("wc")
        ? dest.zone === "west"
          ? "靠近西端楼梯前厅，沿卫生间标识进入。"
          : "沿东区走廊前往东侧卫生间。"
        : "在" + dest.floor + "F" + dest.zoneName + "，请以现场门牌为准。";
  ui.innerHTML =
    title(
      "地点详情",
      "back",
      btn(
        "detailFlat",
        icon(flat ? "cube" : "plan", 17) + (flat ? "立体" : "平面"),
        "sideAction",
      ),
    ) +
    mapSpace(flat ? "拖动平移 · 双指缩放" : "拖动旋转 · 双指缩放") +
    '<div class="tray detail">' +
    hero(dest) +
    meta(dest) +
    '<p class="detailNote">' +
    text +
    '</p><div class="actions">' +
    primary("target", "导航去这里", "go") +
    btn("hereRoom", "我在这里", "secondary") +
    "</div></div>";
  draw({ mode: "room", selected: dest, floor: dest.floor, flat });
}
function planner() {
  route = buildRoute(origin, dest, travel);
  if (!route) return unavailable();
  let trans = route.transitions[0];
  if (!trans) level = 0;
  steps = guide(route);
  let toggle = trans
    ? '<div class="routeTabs switch">' +
      [0, 1, 2]
        .map((n) => choice("level:" + n, n ? n + "F" : "全程", level === n))
        .join("") +
      "</div>"
    : "";
  let summary =
    '<div class="plannerBox">' +
    btn(
      "origin",
      '<i class="dot"></i><span>' + fmtOrigin(origin) + "</span>" + icon("edit", 16),
      "stop",
    ) +
    btn(
      "search",
      '<i class="dot end"></i><span>' +
        dest.floor +
        "F · " +
        dest.code +
        " " +
        dest.name.split("（")[0] +
        "</span>" +
        icon("edit", 16),
      "stop",
    ) +
    "</div>";
  let bar = trans
    ? '<div class="prefs"><div class="switch">' +
      choice("mode:stairs", icon("stairs", 16) + "走楼梯", travel === "stairs") +
      choice("mode:lift", icon("lift", 16) + "乘电梯", travel === "lift") +
      "</div><span>经" +
      trans.name +
      "</span></div>"
    : '<div class="oneline">' +
      icon("route", 18) +
      (route.crossZone ? "经过中央门厅 · 跨区路线" : "同层路线 · " + dest.zoneName) +
      "</div>";
  ui.innerHTML =
    title("路线预览", "home", saveBtn(dest)) +
    '<div class="planhead">' +
    summary +
    "</div>" +
    mapSpace() +
    toggle +
    '<div class="tray planTray">' +
    bar +
    (travel === "lift" && trans
      ? '<div class="footnote">电梯运行和沿途有无台阶，请以现场为准。</div>'
      : "") +
    '<div class="actions">' +
    primary("start", memory.trip?.started ? "继续分步指引" : "开始分步指引", "go") +
    btn("roam", icon("cube", 17) + "漫游", "secondary") +
    "</div>" +
    btn("confirm", "我已到达，核对门牌", "plain checkDoor") +
    "</div>";
  draw({
    mode: "route",
    floor: level,
    selected: dest,
    originLabel: nameOf(origin),
    route,
  });
}
function guiding() {
  let leg = steps[idx],
    last = idx === steps.length - 1;
  const transferLabel = (t) =>
    t.kind === "lift" ? "电梯厅" : t.id === "hall-stairs" ? "弧形楼梯口" : "西端楼梯口";
  let header =
    title("去" + dest.code, "back", btn("exit", "结束", "exit")) +
    '<div class="stepMeta"><span>' +
    leg.floor +
    "F</span><span>第 " +
    (idx + 1) +
    " 步 / 共 " +
    steps.length +
    " 步</span>" +
    (idx ? btn("origin", icon("locate", 17) + "更换起点") : "") +
    "</div>";
  let next = last
    ? "核对门牌"
    : leg.transfer
      ? "已到 " + leg.goal + "，继续"
      : "已到" + leg.goal;
  ui.innerHTML =
    header +
    mapSpace() +
    '<div class="tray guideTray"><div class="progress">' +
    steps.map((q, i) => '<i class="' + (i <= idx ? "done" : "") + '"></i>').join("") +
    "</div>" +
    "<h2>" +
    leg.title +
    "</h2><p>" +
    leg.note +
    "</p>" +
    primary("next", next, last ? "check" : "arrow") +
    '<div class="guideNav">' +
    (idx ? btn("prev", icon("back", 14) + "上一步") : btn("origin", "更换起点")) +
    btn("back", "路线总览" + icon("plan", 16)) +
    "</div></div>";
  draw({
    mode: "go",
    floor: leg.floor,
    selected: dest,
    legName: leg.goal,
    currentLabel: leg.transfer
      ? leg.transfer.kind === "lift"
        ? "中央电梯"
        : transferLabel(leg.transfer)
      : idx === 0
        ? nameOf(origin)
        : steps[idx - 1].transfer
          ? transferLabel(steps[idx - 1].transfer)
          : steps[idx - 1].goal,
    focus: leg.seg,
    route,
  });
}
function endPage() {
  ui.innerHTML =
    '<div class="doneScreen">' +
    title("已确认到达", "home") +
    '<div class="doneContent"><svg class="arrivalArt" viewBox="0 0 260 156"><path d="M15 133h221" stroke="#c9c7bb"/><path d="M40 100V39l145-24 43 20v98H40" fill="#eae8e0"/><path d="M40 40 183 16v117H40" fill="#f4f2ea"/><path d="M79 133V53l74-9v89" fill="#c0ac94"/><path d="M85 133V57l61-7v83" fill="#fbf7ed"/><rect x="93" y="72" width="46" height="18" rx="3" fill="#392e29"/><text x="116" y="85" font-size="10.5" fill="white" text-anchor="middle">' +
    dest.code +
    '</text><path d="M131 104h8" stroke="#a5907c" stroke-width="3"/><path d="M12 148c1-45 55 36 95-20" stroke="#b95131" fill="none" stroke-width="2.5" stroke-dasharray="5 5"/><circle cx="182" cy="109" r="31" fill="#346454" stroke="white" stroke-width="4"/><path d="m168 110 10 9 19-21" stroke="white" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg><h2 class="song">' +
    dest.code +
    "</h2><p>" +
    dest.floor +
    "F · " +
    dest.zoneName +
    " · " +
    dest.name +
    "</p>" +
    btn("review", icon("route", 19) + "回看本次路线" + arrows, "review") +
    '</div><div class="endActions">' +
    primary("another", "找下一个地点") +
    btn("finish", "返回双理楼", "secondary") +
    "</div></div>";
}

Object.assign(icons, {
  me: "M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 1 0 0 9ZM4 21a8 7 0 0 1 16 0",
  wifi: "M2 8q10-9 20 0M5.5 12q6.5-6 13 0M9 16q3-3 6 0M12 19h.01",
  cam: "M3 7h4l2-3h6l2 3h4a1 1 0 0 1 1 1v11H2V8zM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0",
  sliders: "M4 6h7m4 0h5M4 12h3m4 0h9M4 18h10m4 0h2M11 4v4M7 10v4m7 2v4",
  expand: "M9 3H3v6m12-6h6v6M3 15v6h6m6 0h6v-6",
  copy: "M8 8h13v13H8zM4 17H3V3h14v1",
  play: "M7 4v16l13-8Z",
  pause: "M8 4v16M16 4v16",
  spark: "m11 4 2.6 6.4L20 13l-6.4 2.6L11 22l-2.6-6.4L2 13l6.4-2.6ZM19 2v6m-3-3h6",
  shield: "M12 2 3 6v6q1 7 9 10 8-3 9-10V6ZM8 12l3 3 5-6",
  list: "M8 6h13M8 12h13M8 18h13M3 6h.1M3 12h.1M3 18h.1",
  flag: "M5 21V4q3-3 8 0 4 2 7 0v10q-4 2-8 0-4-2-7 0",
});
const gallery = document.body.dataset.start === "gallery";
const names = examplesIndex.map((s) => s[0]);
let entry = gallery
  ? "gallery"
  : names.includes(document.body.dataset.start)
    ? document.body.dataset.start
    : "home";
const storeName = "zhilou-prototype-v2";
const read = (key, def) => {
  try {
    return JSON.parse(localStorage.getItem(storeName + key)) ?? def;
  } catch {
    return def;
  }
};
const write = (k, v) => {
  if (entry !== "home" || gallery) return;
  try {
    localStorage.setItem(storeName + k, JSON.stringify(v));
  } catch {
    tip("未能写入本机，本次仍可使用");
  }
};
const memory = {
  saved: [],
  recent: [],
  history: [],
  position: "",
  trip: null,
  reduced: false,
  haptics: true,
  ...(entry === "home" ? read("", {}) : {}),
};
const persist = () => write("", memory);
const here = () => origins.find((p) => keyOf(p) === memory.position);
const reduced = () =>
  memory.reduced || matchMedia("(prefers-reduced-motion: reduce)").matches;
function pulse() {
  if (memory.haptics && navigator.vibrate) {
    try {
      navigator.vibrate(10);
    } catch {}
  }
}
let stack = [],
  hintOrigin = null,
  hintMode = "stairs",
  chosen = null,
  placeFloor = 0,
  placeQuery = "",
  placeReason = "",
  walkPct = 0,
  walkFrame,
  walkFloor = 1,
  syncStep = 0,
  latestRecord = null,
  lastFinder = "ai";
const mainEntry = anchor(1, "main-entry");
const nav = (p) =>
  '<nav class="mainnav" aria-label="主导航">' +
  [
    ["home", "layers", "导航"],
    ["finder", "search", "寻路"],
    ["locate", "locate", "当前位置"],
    ["me", "me", "我的"],
  ]
    .map(([a, i, t]) =>
      btn("tab:" + a, icon(i, 22) + "<span>" + t + "</span>", p === a ? "current" : ""),
    )
    .join("") +
  "</nav>";
const side = (a, n) => btn(a, n, "sideAction");
const section = (t, right = "") =>
  '<div class="sect"><h3>' + t + "</h3>" + right + "</div>";
const row = (a, i, t, s = "", extra = "") =>
  btn(
    a,
    icon(i, 20) +
      "<span><b>" +
      t +
      "</b>" +
      (s ? "<small>" + s + "</small>" : "") +
      "</span>" +
      extra +
      arrows,
    "linkrow",
  );
const zoneStyle = (z) => (z === "east" ? "f2" : z === "west" ? "f1" : "neutral");
const floortag = (f, z) =>
  '<div class="floorblock ' + zoneStyle(z) + '">' + f + "F</div>";
const roomRow = (r, act = "room:" + keyOf(r)) =>
  btn(
    act,
    floortag(r.floor, r.zone) +
      "<div><b>" +
      r.code +
      "</b><small>" +
      r.zoneName +
      " · " +
      r.name +
      "</small></div>" +
      arrows,
    "result",
  );
const empty = (i, h, p, action) =>
  '<div class="empty">' +
  icon(i, 37) +
  "<h2>" +
  h +
  "</h2><p>" +
  p +
  "</p>" +
  action +
  "</div>";
const note = (text, i = "info") =>
  '<div class="note">' + icon(i, 17) + "<span>" + text + "</span></div>";
const meta = (r) =>
  '<div class="meta"><span>' +
  icon("class", 16) +
  (r.tags?.[0] || r.name) +
  "</span><span>" +
  icon("plan", 16) +
  (r.area ? "图载 " + r.area + " m²" : "面积待核实") +
  "</span></div>";
const phoneTitle = (text, extra = "") =>
  '<div class="phoneTitle"><h1>' + text + "</h1>" + extra + "</div>";
const safeText = (t, n = 180) => esc(String(t).slice(0, n));
function sheet(name, body, actions, cancel = "取消") {
  let d = document.createElement("dialog");
  d.innerHTML =
    "<h2>" + name + "</h2>" + body + actions + btn("dismiss", cancel, "plain");
  app.append(d);
  d.onclose = () => d.remove();
  d.showModal();
}
function getTrip(t = memory.trip) {
  if (!t) return null;
  const data = resolveTrip(t);
  return data.list ? data : null;
}
function restore(t = memory.trip) {
  let data = getTrip(t);
  if (!data) return false;
  origin = data.o;
  dest = data.d;
  travel = t.method;
  route = data.r;
  steps = data.list;
  idx = data.step;
  return true;
}
function saveTrip(started = false) {
  memory.trip = {
    ...tripDetails(dest, route),
    from: keyOf(origin),
    to: keyOf(dest),
    method: travel,
    step: idx,
    started,
    confirmed: true,
  };
  persist();
}
function plan(o, d, how) {
  let result = buildRoute(o, d, how);
  if (!result) {
    origin = o;
    dest = d;
    hintMode = how;
    return openPage("blocked");
  }
  origin = o;
  dest = d;
  travel = how;
  idx = 0;
  level = result.transitions.length ? o.floor : 0;
  route = result;
  steps = guide(route);
  memory.position = keyOf(o);
  saveTrip();
  pulse();
  openPage("plan", true);
}
function resume(planOnly = false) {
  if (needsReview()) return openPage("offline", true);
  if (!restore()) return openPage("home", true);
  level = 0;
  openPage(!planOnly && memory.trip.started ? "go" : "plan", true);
}
function resumeCard() {
  let t = getTrip();
  if (!t) return row("resume", "route", "核对上次行程", "查看需要确认的地点或路线");
  return btn(
    "resume",
    "<i>" +
      icon("go", 22) +
      "</i><span><b>去 " +
      t.d.code +
      " · " +
      t.d.name.split("（")[0] +
      "</b><small>" +
      t.list[t.step].title +
      " · 第 " +
      (t.step + 1) +
      " 步</small></span>" +
      arrows,
    "linkrow resume",
  );
}
function openPage(p, root = false, replace = false) {
  if (root) stack = [];
  else if (!replace && p !== stage)
    stack.push({ page: stage, scroll: $(".scroll")?.scrollTop || 0 });
  if (p === "locate") placeReason = "current";
  stage = p;
  render();
}
function back() {
  if (stage === "go") {
    level = 0;
    return openPage("plan", true);
  }
  if (stage === "plan" || stage === "done" || !stack.length)
    return openPage("home", true);
  let last = stack.pop();
  stage = last.page;
  if (["plan", "go", "roam"].includes(stage)) restore();
  render();
  if ($(".scroll") && stage !== "ai") $(".scroll").scrollTop = last.scroll;
}
function openRoom(r, o = here(), how = memory.trip?.method || "stairs") {
  if (!r) return tip("暂时无法确认该地点，请在房间目录中核对");
  if (stage === "map") return pick(findFromRoom(r));
  hintOrigin = o;
  hintMode = how;
  dest = r;
  flat = false;
  openPage("detail");
}
function confirmTarget() {
  let change = memory.trip && memory.trip.to !== keyOf(dest);
  sheet(
    "确认前往这里？",
    hero(dest) +
      "<p>" +
      (hintOrigin
        ? "从 " +
          fmtOrigin(hintOrigin) +
          " 出发" +
          (hintOrigin.floor !== dest.floor
            ? "，" + (hintMode === "lift" ? "乘电梯" : "走楼梯") + "换层"
            : "") +
          "。"
        : "请选择与你身边门牌或地标相符的起点。") +
      (change ? "确认起点后将替换当前路线。" : "") +
      "</p>",
    primary("targetOK", hintOrigin ? "确认并预览路线" : "选择起点", "go") +
      (hintOrigin
        ? btn("otherStart", "更换起点", "secondary")
        : btn("main", "从主入口出发", "secondary")),
    "返回详情",
  );
}
function verifyDoor() {
  sheet(
    "到门口了吗？",
    hero(dest) + "<p>请先核对现场门牌，再确认到达。</p>",
    primary("arrive", "已核对，确认到达", "check"),
    "继续看路线",
  );
}
function complete() {
  if (!memory.trip || memory.trip.to !== keyOf(dest)) return;
  latestRecord = { ...memory.trip, at: Date.now(), step: 0 };
  memory.history = [latestRecord, ...memory.history].slice(0, 30);
  memory.recent = [keyOf(dest), ...memory.recent.filter((k) => k !== keyOf(dest))].slice(
    0,
    8,
  );
  memory.position = keyOf(findFromRoom(dest));
  memory.trip = null;
  mode = String(dest.floor);
  persist();
  pulse();
  openPage("done", true);
}
function unavailable() {
  scene.hidden = true;
  const lift = hintMode === "lift";
  ui.innerHTML =
    title("路线暂时不可用") +
    '<div class="scroll">' +
    empty(
      "route",
      lift ? "电梯路线暂时不通" : "暂时找不到可通行的路线",
      "已保留目的地 " +
        dest.code +
        (lift ? "。如需使用电梯，可以更换起点或重新检查。" : "。请更换起点或重新检查。"),
      primary("recheck", "重新检查路线", "reset") +
        (lift ? btn("takeStairs", "改走楼梯", "secondary") : ""),
    ) +
    row("otherStart", "locate", "选择其他起点") +
    row("list", "search", "换一个目的地") +
    "</div>";
}
let review = null;
function needsReview() {
  if (!memory.trip) return false;
  if (entry === "offline" && review?.trip === memory.trip) return true;
  review = resolveTrip(memory.trip);
  if (review.kind === "deleted") {
    memory.trip = null;
    persist();
  }
  return review.kind !== "ok";
}

// Isolated before/after data for the prototype index. No changes to the live floor plan.
function sampleChange(kind) {
  const hall = findRoom(2, "6207");
  const same = kind === "updated";
  const removed = kind === "deleted";
  const from = same ? keyOf(hall) : "1:old-6116";
  const t = {
    from: keyOf(mainEntry),
    to: from,
    method: "lift",
    confirmed: true,
    started: true,
    step: same ? 2 : 0,
    code: same ? hall.code : "东6116",
    name: same ? "学术报告厅" : removed ? "临时咨询室" : hall.name,
  };
  memory.position = t.from;
  memory.trip = removed ? null : t;
  review = resolveTrip(t, [
    {
      revision: 1,
      kind,
      from,
      to: removed ? null : keyOf(hall),
      note: same
        ? "学术报告厅更名为报告厅，门牌和位置不变。"
        : removed
          ? "一楼东6116临时咨询室已撤销，请另选目的地。"
          : "报告厅已从一楼东6116迁至二楼东6207。请核对新址后再出发。",
    },
  ]);
}
function recoveryPage() {
  const { kind, d, previous, notes, list, step, trip } = review;
  const p = here(),
    same = kind === "updated";
  const heading = {
    updated: "目的地信息已更新",
    moved: "目的地已迁址",
    deleted: "原目的地已撤销",
    origin: "请重新确认起点",
    route: "请重新规划路线",
    check: "请核对原目的地",
  }[kind];
  const reason = {
    updated: previous
      ? "原记录为“" + previous + "”。位置未变。"
      : "位置和路线未变，可接着上次的步骤走。",
    moved: "目的地位置有变，请核对新址后重新规划路线。",
    deleted: "本次更新已移除该地点，请另选目的地。",
    origin: "原起点暂时无法确认。目的地已保留，请选取身边的门牌或地标。",
    route: "原路线已无法直接沿用。目的地已保留，请核对当前位置。",
    check: "暂时无法核对上次的目的地。请在房间目录中查找，核对门牌后再出发。",
  }[kind];
  const tabs =
    entry === "offline"
      ? '<div class="switch examples" aria-label="变更示例">' +
        [
          ["updated", "仅更名"],
          ["moved", "已迁址"],
          ["deleted", "已删除"],
        ]
          .map(([k, label]) => choice("sampleChange:" + k, label, k === kind))
          .join("") +
        "</div>"
      : "";
  let action = "list",
    label = kind === "deleted" ? "重新选择目的地" : "在房间目录中核对";
  if (same) {
    action = "continueUpdated";
    label = trip.started ? "继续导航" : "查看路线";
  } else if (d) {
    action = "newPlan";
    label = !p ? "选择起点" : kind === "moved" ? "确认新址并预览路线" : "重新规划路线";
  }
  ui.innerHTML =
    title("恢复导航", "back", tabs ? '<small class="mutedLabel">变更示例</small>' : "") +
    '<div class="scroll recovery">' +
    tabs +
    '<div class="changeTitle">' +
    icon(d ? "pin" : "flag", 21) +
    "<h2>" +
    heading +
    "</h2></div>" +
    "<p>" +
    esc(notes.join(" ") || reason) +
    "</p>" +
    '<div class="ticket"><small>' +
    (d
      ? d.floor + "F · " + d.zoneName + " · " + (kind === "moved" ? "新址" : "目的地")
      : "上次的目的地") +
    "</small><h2>" +
    esc(d ? d.code + " · " + d.name.split("（")[0] : previous || "待核对") +
    "</h2>" +
    (same
      ? "<div>" +
        icon("go", 18) +
        (trip.started
          ? "第 " + (step + 1) + " 步 / 共 " + list.length + " 步　" + list[step].title
          : "路线已保留") +
        "</div>"
      : "") +
    "</div>" +
    (same ? note("原路线和进度已保留。", "check") : "") +
    primary(action, label, d ? "go" : "search") +
    row(
      d ? "changeOrigin" : "locate",
      "locate",
      p ? "更新当前位置" : "确认当前位置",
      p ? "上次确认在 " + fmtOrigin(p) : "按身边的门牌或地标选点",
    ) +
    (d ? row("list", "search", "换一个目的地") : "") +
    "</div>";
}

function continueUpdated() {
  if (review?.kind !== "updated") return;
  const { d, r, trip } = review;
  memory.trip = { ...trip, to: keyOf(d), ...tripDetails(d, r) };
  persist();
  return resume();
}

// Directory and favourites use independent filters.
const filters = {
  directory: { q: "", floor: 0, zone: "" },
  saved: { q: "", floor: 0, zone: "" },
};
const finderHead = () =>
  '<div class="finderBar">' +
  ico("back", "back", "返回") +
  '<div class="switch">' +
  choice("switch:ai", icon("spark", 16) + "AI 寻路", stage === "ai") +
  choice("switch:directory", "房间目录", stage === "directory") +
  "</div>" +
  (stage === "ai" ? ico("fresh", "edit", "新对话") : ico("saved", "save", "常用地点")) +
  "</div>";
function inputBar(text, hint) {
  return (
    '<div class="inputRow">' +
    icon("search", 21) +
    '<input type="search" enterkeyhint="search" maxlength="180" aria-label="' +
    hint +
    '" placeholder="' +
    hint +
    '" value="' +
    esc(text) +
    '">' +
    ico("clear", "close", "清除关键词", "clear") +
    "</div>"
  );
}
function directory() {
  let saved = stage === "saved",
    f = filters[stage];
  if (!saved) lastFinder = "directory";
  ui.innerHTML =
    (saved ? title("常用地点", "back", side("list", "找房间")) : finderHead()) +
    inputBar(f.q, saved ? "搜索我的收藏" : "搜门牌、用途或分区") +
    '<div class="facets"></div><div class="scroll" id="matches"></div>' +
    (saved ? "" : nav("finder"));
  const input = $("input");
  input.oninput = () => {
    f.q = input.value;
    showRooms();
  };
  input.onkeydown = (e) => {
    if (e.key === "Enter" && !e.isComposing) input.blur();
  };
  showRooms();
}
function showRooms() {
  const f = filters[stage],
    saved = stage === "saved";
  $(".clear").style.visibility = f.q ? "visible" : "hidden";
  $(".facets").innerHTML =
    '<div class="filter">' +
    [0, 1, 2]
      .map((x) => choice("floor:" + x, x ? x + "F" : "全部楼层", x === f.floor))
      .join("") +
    '<label class="area"><select aria-label="分区筛选">' +
    [
      ["", "全部分区"],
      ["east", "东区"],
      ["west", "西区"],
    ]
      .map(
        ([v, t]) =>
          '<option value="' +
          v +
          '" ' +
          (f.zone === v ? "selected" : "") +
          ">" +
          t +
          "</option>",
      )
      .join("") +
    "</select>" +
    icon("down", 14) +
    "</label></div>";
  $(".area select").onchange = (e) => {
    f.zone = e.target.value;
    showRooms();
  };
  let result = search(f.q, here(), memory.trip?.method || "stairs", f.floor);
  let records = result.list.filter(
    (r) => (!f.zone || r.zone === f.zone) && (!saved || memory.saved.includes(keyOf(r))),
  );
  if (saved)
    records.sort(
      (a, b) => memory.saved.indexOf(keyOf(a)) - memory.saved.indexOf(keyOf(b)),
    );
  let wc = result.term.includes("卫生间"),
    marked = f.q || f.floor || f.zone;
  let intro =
    wc && !saved
      ? result.origin
        ? note(fmtOrigin(result.origin) + " · 同层较近的排在前面", "locate")
        : btn("near", icon("locate", 18) + "选起点，按距离查找" + arrows, "near")
      : "";
  let cap = section(
    (saved ? "收藏" : "匹配地点") + " <em>" + records.length + "</em>",
    marked ? side("resetFilter", "重置筛选") : "",
  );
  let rows = records
    .map((r) => '<div class="favrow">' + roomRow(r) + saveBtn(r) + "</div>")
    .join("");
  $("#matches").innerHTML =
    saved && !memory.saved.length
      ? empty(
          "star",
          "还没有收藏",
          "在地点旁点星标，下次可以直接找到它。",
          primary("list", "浏览全部地点"),
        )
      : !records.length
        ? empty(
            "search",
            result.outside ? "该楼层暂未收录" : "没有找到匹配地点",
            result.outside ? "目前可查一楼和二楼。" : "换个门牌，或放宽楼层和分区条件。",
            primary("resetFilter", "清除全部条件", "reset") +
              btn("switch:ai", "向知楼向导提问", "plain"),
          )
        : intro + cap + rows;
  $("#matches").scrollTop = 0;
}
const examples = [
  "从主入口坐电梯去东6207",
  "离西6102最近的厕所",
  "6102 在哪里？",
  "二楼报告厅怎么走？",
];
let chat = entry === "home" ? read("-chat", []) : [],
  qText = "",
  photo = "",
  waiting = false,
  replyTimer,
  effort = "低",
  lastAsk = "",
  photoError = "";
if (!Array.isArray(chat) || Date.now() - chat.at(-1)?.at > 28800000) chat = [];
const plaque = (n = "东6207", label = "报告厅") =>
  `<div class="plaque"><b>${n}</b><span>${label}</span></div>`;
const miniArt = `<svg class="doorArt" viewBox="0 0 144 108" fill="none" aria-hidden="true"><path d="M3 89L72 69l65 21-73 17z" fill="#f0ede7"/><path d="M22 87V23L85 6l37 14v66l-37-6-63 12" fill="#e5dfd3"/><path d="M22 23L85 6v74L22 92z" fill="#f3f0e7"/><path d="M35 90V33l35-8v59" fill="#cfab82"/><path d="M41 89V38l26-6v53" fill="#fcf8ef"/><path d="M61 65h4" stroke="#ac4328" stroke-width="3"/><rect x="70" y="37" width="52" height="22" rx="3" fill="#38332d"/><text x="96" y="52" fill="white" font-weight="600" font-size="12" text-anchor="middle">东6207</text><path d="M9 99q-4-13 18-11t26-4" stroke="#af4225" stroke-dasharray="3 3" stroke-width="2"/><circle cx="8" cy="98" r="4" fill="#b04124"/><path d="M113 20c0-17 25-17 25 0 0 7-12 15-12 15s-13-8-13-15z" fill="#285d50"/><circle cx="125.5" cy="19" r="4" fill="white"/></svg>`;
function ai() {
  lastFinder = "ai";
  const step = waiting ? "stopAsk" : "send";
  const heroChat =
    '<div class="intro"><div><div class="guideLabel">' +
    icon("spark", 18) +
    "知楼向导</div><h2>你想去哪儿？</h2></div>" +
    miniArt +
    '</div><p class="introNote">说说门牌或用途，也可以点下方相机试用示例门牌照。</p>' +
    section("试试这样问") +
    examples
      .map((t, i) => btn("example:" + i, t + icon("arrow", 17), "question"))
      .join("");
  const messages = chat
    .map(
      (item, i) =>
        '<div class="sent">' +
        (item.sample ? plaque() : "") +
        safeText(item.q) +
        '</div><div class="response"><div class="guideLabel">' +
        icon("spark", 16) +
        "知楼向导</div><p>" +
        safeText(item.text, 380) +
        "</p>" +
        (item.ids || [])
          .map((k) => byId(k))
          .filter(Boolean)
          .map((r) => roomRow(r, "answerRoom:" + i + ":" + keyOf(r)))
          .join("") +
        (item.failed
          ? btn("retryAsk:" + i, icon("reset", 16) + "重试", "retryAsk")
          : "") +
        btn(
          "aiDir:" + i,
          (item.ids?.length >= 4 ? "查看全部匹配地点" : "查房间目录") + arrows,
          "more",
        ) +
        "</div>",
    )
    .join("");
  const inFlight = waiting
    ? '<div class="sent">' +
      safeText(lastAsk) +
      '</div><div class="response"><div class="guideLabel">' +
      icon("spark", 16) +
      "正在核对双理楼目录…</div></div>"
    : "";
  ui.innerHTML =
    finderHead() +
    '<div class="scroll talk">' +
    (messages || inFlight ? messages + inFlight : heroChat) +
    '</div><div class="compose">' +
    (photo
      ? '<div class="attachment">' +
        (photo === "demo" ? plaque() : '<img src="' + photo + '" alt="已选门牌照">') +
        "<small>" +
        (photo === "demo" ? "示例门牌" : "仅本次预览") +
        "</small>" +
        ico("removePhoto", "close", "移除照片") +
        "</div>"
      : "") +
    '<div class="composeBar">' +
    ico("photo", "cam", "添加门牌照") +
    '<input placeholder="问地点或补充线索" aria-label="向知楼向导提问" enterkeyhint="send" maxlength="180" ' +
    (waiting ? "disabled" : "") +
    ' value="' +
    esc(qText) +
    '">' +
    (waiting ? btn(step, "停止", "send") : ico(step, "arrow", "发送问题", "send")) +
    '</div><div class="composeFoot">' +
    btn("effort", icon("sliders", 16) + "思考强度 · " + effort + icon("down", 13)) +
    "<small>本地演示 · 不上传照片</small></div></div>" +
    nav("finder");
  let q = $(".composeBar input");
  q.oninput = () => (qText = q.value);
  q.onkeydown = (e) => {
    if (e.key === "Enter" && !e.isComposing) act("send");
  };
  if (messages || inFlight) $(".talk").scrollTop = $(".talk").scrollHeight;
}
function ask(
  raw,
  sample = photo === "demo",
  attached = !!photo,
  error = false,
  immediate = false,
) {
  if (waiting) return;
  const q =
    raw.trim().slice(0, 180) ||
    (sample ? "这间房在哪里？" : attached ? "帮我看看这张门牌" : "");
  if (!q) {
    tip("请输入问题或选择门牌照");
    $(".composeBar input")?.focus();
    return;
  }
  let lookup = sample ? "东6207" : q;
  let prev = chat.at(-1),
    followup = false;
  if (
    prev &&
    /^(东区|西区|东边|西边|一楼|二楼|[12]F|乘电梯|坐电梯|走楼梯)(的|那间|那个)?[？?。]?$/i.test(
      q,
    )
  ) {
    followup = true;
    let term = prev.term || prev.lookup;
    lookup = term + q.replace("东边", "东区").replace("西边", "西区");
  }
  const r = search(
    lookup,
    followup ? origins.find((o) => keyOf(o) === prev.from) || here() : here(),
    (followup && prev.method) || memory.trip?.method || "stairs",
  );
  const matched = r.list.slice(0, 4);
  let text = r.outside
    ? "目前只收录了一楼和二楼。你可以先查看已开放的楼层。"
    : !r.list.length
      ? "没有匹配的门牌。可以补充房间用途、分区，或换用目录筛选。"
      : r.list.length === 1
        ? "找到了，" +
          matched[0].code +
          " 在 " +
          matched[0].floor +
          "F " +
          matched[0].zoneName +
          "。点开门牌可以核对用途和位置。"
        : r.term.includes("卫生间") && r.origin
          ? "从" + nameOf(r.origin) + "出发，以下按同层路线由近到远排列。"
          : r.term === "6102"
            ? "一楼有两间 6102。西区是心理咨询室，东区是配电间。你要去哪一间？"
            : "查到 " +
              r.list.length +
              " 个地点。" +
              (r.list.length > 4 ? "先列出其中 4 个。" : "") +
              "可以补充楼层或分区。";
  if (r.mode === "lift" && matched.length) text += "已保留乘电梯偏好。";
  if (sample) text = "示例门牌是东6207，在二楼东区，报告厅前厅旁。";
  if (attached && !sample)
    text =
      "此原型只预览照片。" +
      (matched.length ? "以下结果来自文字线索。" : "请补充门牌数字，或改用示例照片。");
  if (error) text = "向导暂时没有响应。可以重试，也可以直接查本机目录。";
  const item = {
    q,
    lookup,
    text,
    from: r.origin ? keyOf(r.origin) : "",
    method: r.mode,
    term: r.term,
    at: Date.now(),
    ids: error ? [] : matched.map(keyOf),
    sample,
    failed: error,
  };
  qText = "";
  photo = "";
  lastAsk = q;
  function receive() {
    waiting = false;
    chat = [...chat, item].slice(-10);
    write("-chat", chat);
    if (stage === "ai") render();
  }
  if (immediate) return receive();
  waiting = true;
  render();
  replyTimer = setTimeout(receive, reduced() ? 200 : effort === "高" ? 1650 : 820);
}
function photoPage() {
  ui.innerHTML =
    title("添加门牌照") +
    '<div class="scroll photoPage"><div class="cameraView"><span>示例取景</span><div class="signwall">' +
    plaque() +
    "</div><i></i></div><h2>让门牌文字清晰入框</h2><p>只拍门牌，避开人脸和个人信息。每次可选一张，大小不超过 2 MB。</p>" +
    note("照片只在本次预览显示。示例门牌可演示识别流程。", "shield") +
    (photoError ? '<p role="alert">' + photoError + "</p>" : "") +
    '<input id="localFile" type="file" accept="image/jpeg,image/png,image/gif,image/webp" hidden></div><div class="bottomAct">' +
    primary("samplePhoto", "试用示例门牌", "cam") +
    btn("uploadPhoto", "拍照或从相册选择", "secondary") +
    "</div>";
  $("#localFile").onchange = async (e) => {
    let f = e.target.files[0];
    if (!f) return;
    if (f.size > 2097152 || !/^image\/(png|jpeg|gif|webp)$/.test(f.type)) {
      photoError = "请选择 2 MB 以内的 JPG、PNG、GIF 或 WebP 图片。";
      return render();
    }
    try {
      let url = URL.createObjectURL(f),
        pic = new Image();
      pic.src = url;
      await pic.decode();
      if (stage !== "photo") return URL.revokeObjectURL(url);
      photo = url;
      photoError = "";
      back();
    } catch {
      photoError = "图片无法读取，换一张再试。";
      render();
    }
  };
}

// Confirming a position is separate from merely browsing the map.
function locate() {
  const p = here();
  ui.innerHTML =
    phoneTitle("当前位置", side("info", "楼宇信息")) +
    '<div class="scroll"><section class="positionHero' +
    (p ? "" : " notSet") +
    '">' +
    icon("locate", 27) +
    "<div><small>双理楼 · " +
    (p ? "已确认" : "手动定位") +
    "</small><h2>" +
    (p ? fmtOrigin(p) : "当前位置未确认") +
    "</h2></div></section>" +
    section(p ? "更新位置" : "我在哪里？") +
    row("mapPick", "plan", "在地图上选点", "点身边的房间或地标") +
    row("listPick", "list", "按门牌或地标查找", "输入门牌号或选择入口、楼梯、电梯") +
    section("常用地标") +
    [mainEntry, anchor(1, "hall-center"), anchor(2, "lift-start")]
      .map(placeRow)
      .join("") +
    section("现场工具") +
    row("wifi", "wifi", "Wi-Fi 现场采集", "仅用于标注样本，不会改变当前位置") +
    "</div>" +
    nav("locate");
}
const placeRow = (p) =>
  btn(
    "origin:" + keyOf(p),
    floortag(p.floor, p.zone) +
      "<div><b>" +
      nameOf(p) +
      "</b>" +
      (p.roomId
        ? "<small>" + findRoom(p.floor, p.roomId).name + "</small>"
        : p.id === "main-entry"
          ? "<small>人工智能学院</small>"
          : "") +
      "</div>" +
      arrows,
    "result",
  );
function selectPoint(reason, onMap = false) {
  placeReason = reason;
  placeFloor = onMap ? here()?.floor || 1 : 0;
  placeQuery = "";
  chosen = null;
  openPage(onMap ? "map" : "origin");
}
function placeHead() {
  return (
    title(
      placeReason === "trip" || placeReason === "target" ? "选择起点" : "确认当前位置",
      "back",
      side("pickView", stage === "map" ? "列表选点" : "地图选点"),
    ) +
    (dest && ["target", "trip"].includes(placeReason)
      ? '<div class="context target">' +
        icon("pin", 17) +
        "去 " +
        dest.code +
        " · " +
        dest.name.split("（")[0] +
        "</div>"
      : "")
  );
}
function positionList() {
  ui.innerHTML =
    placeHead() +
    inputBar(placeQuery, "输入门牌或附近地标") +
    '<div class="scroll"><div class="filter">' +
    [0, 1, 2]
      .map((f) => choice("placeFloor:" + f, f ? f + "F" : "全部楼层", f === placeFloor))
      .join("") +
    '</div><div id="points"></div></div>';
  const inp = $("input");
  inp.oninput = () => {
    placeQuery = inp.value;
    pointsList();
  };
  pointsList();
}
function pointsList() {
  $(".clear").style.visibility = placeQuery ? "visible" : "hidden";
  const p = placeQuery,
    query = p
      .replace(/一楼|1楼|1F|2楼|2F|二楼|我在|门口|\s/gi, "")
      .replace(/厕所|洗手间/g, "卫生间");
  const floor = /1楼|1f|一楼/i.test(p) ? 1 : /2楼|2f|二楼/i.test(p) ? 2 : 0;
  const rank = [
    "main-entry",
    "hall-center",
    "lift-start",
    "hall-stair-start",
    "west-entry",
    "east-entry",
    "west-stair-start",
    "hall-report",
  ];
  let pts = origins.filter(
    (o) =>
      (!floor || o.floor === floor) &&
      (!placeFloor || o.floor === placeFloor) &&
      (!query ||
        (o.name + (o.roomId ? findRoom(o.floor, o.roomId).name : "")).includes(query)),
  );
  const priority = (p) => (rank.includes(p.id) ? rank.indexOf(p.id) : 99);
  pts.sort((a, b) => priority(a) - priority(b));
  $("#points").innerHTML = pts.length
    ? section(query ? "匹配位置" : "地标与门牌") + pts.map(placeRow).join("")
    : empty(
        "locate",
        "没找到这个位置",
        "试试门牌上的数字或“主入口”。",
        btn("pickView", "改用地图选点", "secondary"),
      );
  $(".scroll").scrollTop = 0;
}
function pointMap() {
  let fallback = stage === "fallback";
  ui.innerHTML =
    (fallback ? title("楼层导览") : placeHead()) +
    '<div class="mapBar"><div class="switch">' +
    [1, 2].map((f) => choice("placeFloor:" + f, f + "F", f === placeFloor)).join("") +
    "</div>" +
    (fallback ? side("list", "房间目录") : "<small>红色禁行标记不可选</small>") +
    "</div>" +
    mapSpace("拖动或缩放地图 · 点选门牌") +
    '<div class="tray pointTray">' +
    (fallback
      ? "<h2>已切换到本层平面图</h2><p>三维视图加载失败，可继续查找房间或重试。</p>" +
        primary("retry3d", "重试三维", "cube")
      : chosen
        ? "<h2>" +
          fmtOrigin(chosen) +
          "</h2><p>对照现场门牌，确认你在这个位置。</p>" +
          primary("setPoint", "确认当前位置", "check")
        : "<h2>点选身边的房门或地标</h2><p>请先核对楼层，确认后再从这里出发。</p>" +
          btn(
            "origin:" +
              placeFloor +
              ":" +
              (placeFloor === 1 ? "main-entry" : "hall-center"),
            placeFloor === 1 ? "我在一楼主入口" : "我在二楼门厅",
            "secondary",
          )) +
    "</div>";
  draw({ mode: "floor", floor: placeFloor, flat: true, mark: chosen });
}
function pick(o) {
  if (!o) return tip("此位置不能作为起点");
  chosen = o;
  if (stage === "map") return render();
  if (!["origin", "detail"].includes(stage)) placeReason = "current";
  sheet(
    "你现在在这里吗？",
    '<div class="pinChoice">' +
      icon("locate", 26) +
      fmtOrigin(o) +
      "</div><p>" +
      (memory.trip && placeReason !== "target"
        ? "确认后将按新起点重新规划路线。"
        : "核对附近的楼层标识和门牌后再确认。") +
      "</p>",
    primary("setPoint", "确认当前位置", "check"),
    "重新选择",
  );
}
function setPoint() {
  if (!chosen) return;
  const o = chosen;
  chosen = null;
  if (placeReason === "target") return plan(o, dest, hintMode);
  const trip = getTrip();
  if (trip && placeReason !== "near") return plan(o, trip.d, memory.trip.method);
  memory.position = keyOf(o);
  persist();
  pulse();
  if (placeReason === "near") return openPage("directory", true);
  mode = String(o.floor);
  expanded = false;
  flat = true;
  openPage("home", true);
  tip("位置已确认 · " + nameOf(o));
}
function time(at, detail = false) {
  let d = new Date(at),
    pad = (n) => String(n).padStart(2, "0");
  return (
    (detail ? d.getMonth() + 1 + "月" + d.getDate() + "日 " : "") +
    pad(d.getHours()) +
    ":" +
    pad(d.getMinutes()) +
    (!detail ? ":" + pad(d.getSeconds()) : "")
  );
}
const historyRow = (t, i) => {
  let r = getTrip(t);
  return btn(
    "record:" + i,
    (r ? floortag(r.d.floor, r.d.zone) : icon("flag")) +
      "<div><b>" +
      (r
        ? r.d.code + " · " + r.d.name.split("（")[0]
        : esc(t.code || "原路线暂时无法回看")) +
      "</b><small>" +
      (r ? nameOf(r.o) + "出发 · " : "") +
      time(t.at, true) +
      "</small></div>" +
      arrows,
    "result",
  );
};
function me() {
  let p = here(),
    tr = getTrip(),
    saved = memory.saved.map(byId).filter(Boolean),
    list = memory.history;
  let headline = tr ? "去 " + tr.d.code : "准备去哪儿？";
  ui.innerHTML =
    phoneTitle("我的", ico("prefs", "sliders", "使用偏好")) +
    '<div class="scroll personal"><div class="travel">' +
    miniArt +
    "<small>" +
    (tr ? "导航中 · 第 " + (tr.step + 1) + " 步" : "双理楼 · 当前出行") +
    "</small><h2>" +
    headline +
    "</h2>" +
    btn(
      "locate",
      icon("locate", 16) + (p ? fmtOrigin(p) : "当前位置未确认") + arrows,
      "myPlace",
    ) +
    "<div>" +
    btn(
      memory.trip ? "resume" : "finder",
      (tr ? "继续导航" : memory.trip ? "核对行程" : "去寻路") + icon("arrow", 17),
      "myGo",
    ) +
    btn("locate", p ? "更新位置" : "确认位置", "myAlt") +
    "</div></div>" +
    section(
      "常用地点",
      side("saved", (saved.length ? "全部 " + saved.length : "管理") + arrows),
    ) +
    (saved.length
      ? '<div class="myGrid">' +
        saved
          .slice(0, 4)
          .map((r) =>
            btn(
              "room:" + keyOf(r),
              "<b>" +
                r.code +
                "</b><small>" +
                r.floor +
                "F · " +
                r.name.split("（")[0] +
                "</small>" +
                icon("star", 15, true),
              "tile " + zoneStyle(r.zone),
            ),
          )
          .join("") +
        "</div>"
      : row("list", "star", "收藏常去的房间", "在目录或详情点星标，方便下次查找")) +
    section("最近导航", side("history", "查看全部" + arrows)) +
    (list.length
      ? list.slice(0, 3).map(historyRow).join("")
      : '<p class="subtle">确认到达后，可在这里回看走过的路线。</p>') +
    '<div class="myLinks">' +
    row("prefs", "sliders", "使用偏好") +
    row("info", "layers", "楼宇信息") +
    row("permissions", "shield", "权限与本机数据") +
    "</div></div>" +
    nav("me");
}
function historyPage() {
  const list = memory.history;
  ui.innerHTML =
    title("导航历史", "back", list.length ? side("askErase", "清空") : "") +
    '<div class="scroll">' +
    (list.length
      ? note("仅保留本机最近 30 条已完成的路线。", "clock") +
        list.map(historyRow).join("")
      : empty(
          "clock",
          "还没有导航记录",
          "走到目的地并核对门牌后，路线会保存在这里。",
          primary("finder", "去寻路"),
        )) +
    "</div>";
}
function record() {
  const t = latestRecord,
    r = getTrip(t);
  if (!r) {
    ui.innerHTML =
      title("路线回看") +
      '<div class="scroll">' +
      empty(
        "clock",
        "原路线暂时无法回看",
        "当前地图无法还原这段路线。历史记录仍然保留。",
        primary("back", "返回"),
      ) +
      "</div>";
    return;
  }
  ui.innerHTML =
    title("路线回看", "back", '<small class="mutedLabel">只读</small>') +
    '<div class="scroll"><div class="ticket"><small>' +
    time(t.at, true) +
    " 确认到达</small><h2>" +
    r.d.code +
    " · " +
    r.d.name.split("（")[0] +
    "</h2><div>" +
    icon("locate", 17) +
    fmtOrigin(r.o) +
    "出发</div></div>" +
    section("当次路线") +
    '<div class="timeline">' +
    r.list
      .map(
        (l, i) =>
          "<div><i>" +
          (i + 1) +
          "</i><b>" +
          l.floor +
          "F · " +
          l.title +
          "</b><small>" +
          l.note +
          "</small></div>",
      )
      .join("") +
    "</div>" +
    note("按当前路网重建，回看不会改变正在进行的导航。") +
    "</div>";
}
function prefs() {
  const options = [
    ["reduced", "减少动态", "关闭地图转场，手动拖动预览路线。"],
    ["haptics", "触感反馈", "确认位置、分步和到达时轻振提醒。"],
  ];
  ui.innerHTML =
    title("使用偏好") +
    '<div class="scroll">' +
    section("显示与操作") +
    options
      .map(
        ([k, n, t]) =>
          `<button type="button" class="prefRow" data-do="pref:${k}" role="switch" aria-label="${n}" aria-checked="${memory[k]}"><span>${n}<small>${t}</small></span><i></i></button>`,
      )
      .join("") +
    note("偏好仅保存在当前设备。触感反馈需要设备支持。", "shield") +
    section("我的数据") +
    row("saved", "star", "常用地点") +
    row("history", "clock", "导航历史") +
    row("permissions", "shield", "权限与本机数据") +
    "</div>";
}
function permissions() {
  ui.innerHTML =
    title("权限与本机数据") +
    '<div class="scroll">' +
    section("照片与相机") +
    "<p>原型不调用摄像头。选择的照片只用于预览，不上传，也不保存到历史对话。相机同步使用示例信号。</p>" +
    section("网络和位置") +
    "<p>定位由你手动确认。Wi-Fi 样本使用演示数据，不读取设备的网络信息。</p>" +
    section("保留的记录") +
    "<p>主画板在本机保留收藏、偏好、导航进度和最近 30 条完成记录。向导在 8 小时内可续接问题。其他画板使用独立的演示状态。</p>" +
    row("history", "clock", "管理导航历史") +
    row("freshAsk", "spark", "清除向导对话") +
    row("wifi", "wifi", "查看采集工具") +
    "</div>";
}
function building() {
  ui.innerHTML =
    title("楼宇信息") +
    '<div class="scroll building"><div class="buildingTop"><div><small>知楼 · 楼层导览</small><h2 class="song">双理楼</h2><span>共 8 层 · 61 个地点</span></div>' +
    miniArt +
    "</div>" +
    section("楼层与分区") +
    [1, 2]
      .map((f) =>
        btn(
          "view:" + f,
          floortag(f) +
            "<div><b>" +
            floorDataCount(f) +
            " 个地点 · 东西区</b><small>" +
            (f === 1 ? "主入口、心理咨询室、教务办公室" : "报告厅、教室、学院办公室") +
            "</small></div>" +
            arrows,
          "result",
        ),
      )
      .join("") +
    (exampleRange
      ? btn(
          "pickFloor",
          "<b>" + exampleRange + "</b><span>示意布局与门牌</span>" + arrows,
          "higher",
        )
      : "") +
    section("楼梯与电梯") +
    note("西端楼梯、门厅弧形楼梯和中央电梯连接一、二楼。", "stairs") +
    "<p>红色禁行标记表示不可用于导航。东端楼梯全楼禁用，中部直楼梯一、二楼间锁闭。二楼外侧平台仍可作为地标。</p>" +
    section("地图与位置") +
    "<p>按疏散图和现场视频重绘，尺寸待实测。暖黄表示西区，雾蓝表示东区，绿色表示卫生间。请以现场通行标志为准。</p><p>尚未登记 Wi-Fi 接入点，请根据门牌或地标手动确认位置。</p>" +
    row("locate", "locate", "确认当前位置") +
    "</div>";
}

// The prototype never requests network or camera permissions.
let samples = entry === "home" ? read("-samples", []) : [],
  collector,
  systemError = "",
  sampleFloor = 1,
  sampleZone = "中央",
  landmark = "",
  running = false;
function sample(error = "", at = Date.now()) {
  const i = samples.length,
    n = (Math.floor(i / 2) % 2) + 1,
    ssid = "ZhiLou_Demo",
    ap = "02:00:00:00:00:0" + n;
  const item = {
    simulated: true,
    time: new Date(at).toISOString(),
    floor: sampleFloor,
    zone: sampleZone,
    landmark: landmark.trim() || "未标注",
    ssid: error ? null : ssid,
    bssid: error ? null : ap,
    rawBssid: error ? null : ap,
    changed: !!(!error && samples[0]?.bssid && ap !== samples[0].bssid),
    signal: error ? null : [67, 72, 58, 64, 0][i % 5],
    frequency: error ? null : 5180,
    error,
  };
  samples = [item, ...samples].slice(0, 300);
  write("-samples", samples);
  if ($("#reading")) $("#reading").innerHTML = signal();
}
const signal = () => {
  let t = samples[0];
  return (
    '<div class="sigHead"><b>' +
    icon("wifi", 20) +
    (running ? "模拟采集中" : "模拟采集已停止") +
    "</b><span>" +
    (t ? time(t.time) : "尚无读数") +
    "</span></div>" +
    (t && !t.error
      ? "<h2>" +
        t.ssid +
        "</h2><small>" +
        t.bssid +
        " · " +
        (t.changed ? "接入点变化" : "未登记") +
        '</small><div class="sig"><span>信号 ' +
        (t.signal ?? "未返回") +
        "</span><span>" +
        t.frequency +
        " MHz</span><span>" +
        samples.length +
        " 条</span></div>"
      : "<p>" + (t?.error || "开始后展示接入点标识、信号和频率。") + "</p>")
  );
};
function stopSample() {
  running = false;
  clearInterval(collector);
}
function wifi() {
  const select = (id, name, arr, v) =>
    "<label>" +
    name +
    '<select id="' +
    id +
    '">' +
    arr
      .map(
        (e) =>
          '<option value="' +
          e +
          '" ' +
          (v === e ? "selected" : "") +
          ">" +
          e +
          (id === "wf" ? "F" : "") +
          "</option>",
      )
      .join("") +
    "</select></label>";
  ui.innerHTML =
    title("Wi-Fi 现场采集", "back", side("samples", "记录")) +
    '<div class="scroll">' +
    note("模拟数据 · 真机采集需使用微信。标注不会更改你的导航位置。", "shield") +
    '<div class="signal" id="reading">' +
    signal() +
    "</div>" +
    section("现场标注") +
    '<div class="fields">' +
    select("wf", "所在楼层", [1, 2, 3, 4, 5, 6, 7, 8], sampleFloor) +
    select("wz", "所在分区", ["东区", "中央", "西区"], sampleZone) +
    '</div><label class="landmark">附近地标<input value="' +
    esc(landmark) +
    '" maxlength="80" placeholder="例如，电梯厅东侧"></label>' +
    row("samples", "list", "采集记录", "查看最近 5 条，复制全部 JSON") +
    (running ? btn("sampleError", "模拟读取失败", "plain") : "") +
    '</div><div class="bottomAct">' +
    primary(
      "sample",
      running ? "停止模拟采集" : "开始模拟采集",
      running ? "pause" : "wifi",
    ) +
    "</div>";
  $("#wf").onchange = (e) => (sampleFloor = +e.target.value);
  $("#wz").onchange = (e) => (sampleZone = e.target.value);
  $(".landmark input").oninput = (e) => (landmark = e.target.value);
}
function records() {
  ui.innerHTML =
    title("采集记录") +
    '<div class="scroll">' +
    note("模拟数据 · 共 " + samples.length + " 条，最多保留最近 300 条。") +
    (samples.length
      ? section("最近 5 条") +
        samples
          .slice(0, 5)
          .map(
            (t) =>
              '<div class="sample"><div><b>' +
              t.floor +
              "F " +
              t.zone +
              " · " +
              esc(t.landmark) +
              "</b><small>" +
              time(t.time) +
              "</small></div><small>" +
              (t.error ||
                t.bssid +
                  " · 信号 " +
                  (t.signal ?? "未返回") +
                  " · " +
                  (t.changed ? "已变化" : "未登记")) +
              "</small></div>",
          )
          .join("")
      : empty(
          "wifi",
          "还没有记录",
          "返回采集页，开始一轮模拟采集。",
          btn("back", "返回采集", "secondary"),
        )) +
    "</div>" +
    (samples.length
      ? '<div class="bottomAct">' + primary("export", "复制全部 JSON", "copy") + "</div>"
      : "");
}
async function copyLog() {
  const value = JSON.stringify(samples, null, 2);
  try {
    await navigator.clipboard.writeText(value);
    tip("模拟记录已复制");
  } catch {
    sheet(
      "手动复制 JSON",
      "<p>当前环境无法直接写入剪贴板，可长按复制。</p><textarea readonly>" +
        esc(value) +
        "</textarea>",
      btn("selectJson", "全选记录", "secondary"),
      "完成",
    );
    $("textarea").select();
  }
}
const walkPart = () =>
  route.segments.find((s) => s.floor === walkFloor) || route.segments[0];
function walkthrough() {
  let s = walkPart(),
    eligible = walkFloor === 1 && s.points[0]?.id === "main-entry";
  let floorButtons = route.segments
    .map((k) => choice("walkFloor:" + k.floor, k.floor + "F", k.floor === walkFloor))
    .join("");
  let sync = stage === "camera";
  let body = sync
    ? '<div class="tray walkControls"><div class="guideLabel">' +
      icon("cam", 17) +
      "模拟相机同步</div><h2>" +
      ["先在主入口校准", "再到入口门厅校准", "两点校准完成", "信号已中断"][syncStep] +
      "</h2><p>" +
      [
        "仅演示一楼主入口到入口门厅。原型不调用摄像头，实测需支持 VisionKit v2 的微信真机。",
        "站到入口门厅，核对地标后完成第二次校准。",
        "蓝点为模拟位置，不更改当前位置。",
        "保留上次有效位置。可以重新校准或返回普通漫游。",
      ][syncStep] +
      "</p>" +
      primary(
        "calibrate",
        ["记录主入口", "记录入口门厅", "模拟信号中断", "重新校准"][syncStep],
        "locate",
      ) +
      btn("cameraOff", "返回普通漫游", "plain") +
      "</div>"
    : '<div class="tray walkControls"><div class="walkTitle"><b id="walkName"></b><span id="percent"></span></div><div class="playbar">' +
      (reduced() ? "" : ico("play", "play", "播放漫游")) +
      '<input aria-label="漫游进度" type="range" min="0" max="100" value="' +
      walkPct +
      '">' +
      ico("rewind", "reset", "重播") +
      "</div><small>" +
      (reduced()
        ? "已减少动态，请拖动进度条查看。"
        : "预览不会改变当前位置或导航进度。") +
      "</small>" +
      row(
        "camera",
        "cam",
        "相机同步试验",
        eligible ? "一楼主入口到入口门厅" : "仅一楼主入口出发的路线可试用",
      ) +
      "</div>";
  ui.innerHTML =
    title(sync ? "相机同步" : "三维漫游", "back") +
    (sync
      ? ""
      : '<div class="mapBar"><div class="switch">' +
        floorButtons +
        "</div><small>去 " +
        dest.code +
        " · 本层预览</small></div>") +
    '<div class="walking"><canvas id="walk" aria-label="沿路线的第一人称示意"></canvas><span class="walkBadge">' +
    (sync ? "校准演示" : s.floor + "F · 路线示意") +
    "</span></div>" +
    body;
  let slider = $(".playbar input");
  if (slider)
    slider.oninput = (e) => {
      pauseWalk();
      walkPct = +e.target.value;
      paint();
    };
  paint();
}
function paint() {
  let cv = $("#walk");
  if (!cv) return;
  let name = paintWalk(cv, walkPart(), walkPct, stage === "camera" ? syncStep : -1);
  if ($("#walkName")) {
    $("#walkName").textContent = name;
    $("#percent").textContent = Math.round(walkPct) + "%";
    $(".playbar input").value = walkPct;
  }
}
function pauseWalk() {
  cancelAnimationFrame(walkFrame);
  walkFrame = 0;
  let button = $('[data-do="play"]');
  if (button) {
    button.innerHTML = icon("play", 21);
    button.setAttribute("aria-label", "播放漫游");
  }
}
function autoplay() {
  if (walkFrame) return pauseWalk();
  if (reduced()) return;
  if (walkPct >= 100) walkPct = 0;
  const button = $('[data-do="play"]');
  button.innerHTML = icon("pause", 21);
  button.setAttribute("aria-label", "暂停漫游");
  let last = performance.now();
  function tick(t) {
    walkPct = Math.min(100, walkPct + (t - last) / 135);
    last = t;
    paint();
    if (walkPct < 100) walkFrame = requestAnimationFrame(tick);
    else pauseWalk();
  }
  walkFrame = requestAnimationFrame(tick);
}
window.addEventListener("resize", paint);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    stopSample();
    pauseWalk();
    if (stage === "wifi") wifi();
    if (stage === "camera") back();
  }
});
window.addEventListener("pagehide", () => {
  stopSample();
  pauseWalk();
});

const screens = {
  home,
  detail,
  plan: planner,
  go: guiding,
  done: endPage,
  ai,
  photo: photoPage,
  directory,
  saved: directory,
  origin: positionList,
  locate,
  map: pointMap,
  me,
  history: historyPage,
  record,
  prefs,
  info: building,
  permissions,
  wifi,
  samples: records,
  roam: walkthrough,
  camera: walkthrough,
  blocked: unavailable,
  fallback: pointMap,
  offline: recoveryPage,
};
function render() {
  if (stage !== "wifi") stopSample();
  if (stage !== "ai") {
    clearTimeout(replyTimer);
    waiting = false;
  }
  pauseWalk();
  document.documentElement.classList.toggle("still", memory.reduced);
  app.className = "stage-" + stage;
  scene.hidden = !["home", "detail", "map", "fallback", "plan", "go"].includes(stage);
  if (scene.hidden) {
    spaceWatch.disconnect();
    cancelAnimationFrame(model.af);
    model.stopScroll();
  }
  screens[stage]();
}
function act(action) {
  const [a, b, c, d] = action.split(":");
  const dialog = $("dialog");
  if (dialog && !["save", "selectJson"].includes(a)) {
    dialog.close();
    dialog.remove();
  }
  switch (a) {
    case "dismiss":
      return;
    case "back":
      return back();
    case "home":
    case "finish":
      wing = "";
      expanded = false;
      return openPage("home", true);
    case "tab":
      expanded = false;
      if (b === "locate") placeReason = "current";
      return openPage(b === "finder" ? lastFinder : b, true);
    case "another":
      return openPage(lastFinder, true);
    case "finder":
      return openPage(lastFinder);
    case "switch":
      return openPage(b, false, ["ai", "directory"].includes(stage));
    case "saved":
    case "history":
    case "me":
    case "info":
    case "locate":
    case "prefs":
    case "permissions":
    case "wifi":
    case "samples":
      return openPage(a);
    case "flat":
    case "detailFlat":
      flat = !flat;
      return render();
    case "reset":
      return model.set(model.spec, false, true);
    case "minus":
    case "plus":
      return model.zoom(a === "plus" ? 1.3 : 1 / 1.3);
    case "expand":
      if (stage === "home") {
        if (mode === "split" && wing) return;
        expanded = !expanded;
        render();
      }
      return;
    case "here":
      if (!here())
        return sheet(
          "当前位置未确认",
          "<p>选择附近的门牌或地标，确认后就能在楼层图上找到自己。</p>",
          primary("locate", "确认当前位置", "locate"),
        );
      mode = String(here().floor);
      model.anchorFloor = here().floor;
      flat = true;
      render();
      return tip(fmtOrigin(here()));
    case "markPoint":
      return stage === "map" ? act("setPoint") : act("locate");
    case "closed":
      return tip("此楼梯不参与导航");
    case "wing":
      wing = b || "";
      return render();
    case "pickFloor":
      return pickFloor();
    case "jump":
      return model.selectLevel(+b);
    case "sampleDoor":
      sampleDoor = displayFloors[+b - 1].rooms.find((r) => r.id === c && r.example);
      if (!sampleDoor) return;
      if (mode === b && stage === "home") {
        model.spec.selected = sampleDoor;
        model.draw();
        const caption = $(".demoFloor b");
        if (caption) caption.textContent = sampleDoor.code + " · 示意布局";
        return;
      }
      wing = "";
      mode = b;
      flat = false;
      return openPage("home", true);
    case "view":
      if (+b && (mode !== "split" || stage !== "home")) model.anchorFloor = +b;
      sampleDoor = null;
      wing = "";
      mode = b;
      flat = false;
      return openPage("home", true);
    case "retry3d":
      mode = String(placeFloor);
      flat = false;
      return openPage("home", true);
    case "list":
    case "search":
      if (stage === "map") {
        placeQuery = "卫生间";
        return openPage("origin", false, true);
      }
      filters.directory = {
        q: a === "list" ? "" : b || "",
        floor: a === "list" ? +b || 0 : 0,
        zone: "",
      };
      return openPage("directory");
    case "clear": {
      let inp = $("input");
      inp.value = "";
      inp.dispatchEvent(new Event("input"));
      inp.focus();
      return;
    }
    case "resetFilter":
      filters[stage] = { q: "", floor: 0, zone: "" };
      return directory();
    case "floor":
      filters[stage].floor = +b;
      return showRooms();
    case "near":
      return selectPoint("near");
    case "room": {
      if (stage === "directory") {
        const match = search(
          filters.directory.q,
          here(),
          memory.trip?.method || "stairs",
        );
        return openRoom(findRoom(+b, c), match.origin, match.mode);
      }
      return openRoom(findRoom(+b, c));
    }
    case "answerRoom": {
      let it = chat[+b];
      return openRoom(
        findRoom(+c, d),
        origins.find((t) => keyOf(t) === it.from) || here(),
        it.method,
      );
    }
    case "save": {
      const id = b + ":" + c,
        has = memory.saved.includes(id);
      memory.saved = has ? memory.saved.filter((k) => k !== id) : [id, ...memory.saved];
      persist();
      if (stage === "saved") showRooms();
      else
        document.querySelectorAll("button.star").forEach((el) => {
          if (el.dataset.do === action) el.outerHTML = saveBtn(byId(id));
        });
      return tip(has ? "已取消收藏" : "已加入常用地点");
    }
    case "photo":
      if (waiting) return;
      photoError = "";
      return openPage("photo");
    case "samplePhoto":
      photo = "demo";
      qText = qText || "这间房在哪里？";
      return back();
    case "uploadPhoto":
      return $("#localFile").click();
    case "removePhoto":
      if (photo.startsWith("blob:")) URL.revokeObjectURL(photo);
      photo = "";
      return render();
    case "example":
      return ask(examples[b]);
    case "send":
      return ask(qText);
    case "stopAsk":
      clearTimeout(replyTimer);
      waiting = false;
      qText = lastAsk;
      render();
      return tip("已停止查找");
    case "retryAsk":
      return ask(chat[b].q, chat[b].sample);
    case "aiDir":
      filters.directory = { q: chat[b].lookup, floor: 0, zone: "" };
      return openPage("directory");
    case "effort":
      return sheet(
        "思考强度",
        "<p>低档适合门牌快查，高档适合多条线索。此处使用本机目录演示。</p>",
        btn("effortSet:低", "低 · 快速查找", "secondary") +
          btn("effortSet:高", "高 · 综合线索", "secondary"),
      );
    case "effortSet":
      effort = b;
      return render();
    case "fresh":
    case "freshAsk":
      if (!chat.length && !qText && !waiting && !photo) return tip("当前没有对话");
      return sheet(
        "清除当前对话？",
        "<p>将移除本机的向导问答，收藏和导航记录不受影响。</p>",
        primary("clearChat", "确认清除", ""),
      );
    case "clearChat":
      chat = [];
      photo = qText = "";
      waiting = false;
      clearTimeout(replyTimer);
      write("-chat", chat);
      render();
      return tip("已清除对话");
    case "target":
    case "selected":
      return confirmTarget();
    case "targetOK":
      return hintOrigin ? plan(hintOrigin, dest, hintMode) : selectPoint("target");
    case "otherStart":
      return selectPoint("target");
    case "main":
      return plan(mainEntry, dest, hintMode);
    case "hereRoom":
      placeReason = "current";
      return pick(findFromRoom(dest));
    case "origin":
      if (!b) {
        hintMode = travel;
        return selectPoint("trip");
      }
      return pick(anchor(+b, action.slice(9)));
    case "pickView":
    case "listPick":
      if (stage === "map" || stage === "origin") {
        placeFloor = placeFloor || 1;
        chosen = null;
        return openPage(stage === "map" ? "origin" : "map", false, true);
      }
      return selectPoint("current");
    case "mapPick":
      return selectPoint("current", true);
    case "placeFloor":
      placeFloor = +b;
      chosen = null;
      return render();
    case "setPoint":
      return setPoint();
    case "level":
      level = +b;
      return render();
    case "mode":
      if (travel === b) return;
      return plan(origin, dest, b);
    case "resume":
      return resume();
    case "sampleChange":
      sampleChange(b);
      return render();
    case "continueUpdated":
      return continueUpdated();
    case "newPlan":
    case "changeOrigin":
      dest = review.d;
      hintMode = review.trip.method;
      if (a === "changeOrigin" || !dest) {
        if (!dest) return openPage("locate");
        return selectPoint("target");
      }
      return here() ? plan(here(), dest, hintMode) : selectPoint("target");
    case "start":
      stage = "go";
      saveTrip(true);
      pulse();
      return render();
    case "next":
      if (idx === steps.length - 1) return verifyDoor();
      if (steps[idx].transfer) {
        const start = route.segments.find((r) => r.floor === steps[idx].transfer.toFloor)
          ?.points[0];
        const position = origins.find(
          (p) => p.id === start?.id && p.floor === steps[idx].transfer.toFloor,
        );
        if (position) memory.position = keyOf(position);
      }
      idx++;
      saveTrip(true);
      pulse();
      return render();
    case "prev":
      idx = Math.max(0, idx - 1);
      saveTrip(true);
      return render();
    case "confirm":
      return verifyDoor();
    case "arrive":
      return complete();
    case "exit":
      return sheet(
        "结束这次指引？",
        "<p>会保留当前确认的位置。本次路线不会写入导航历史。</p>",
        primary("quit", "结束指引", ""),
        "继续看路线",
      );
    case "quit":
      memory.trip = null;
      persist();
      return openPage("home", true);
    case "review":
      return openPage("record");
    case "record":
      latestRecord = memory.history[b];
      return openPage("record");
    case "pref":
      memory[b] = !memory[b];
      persist();
      if (b === "haptics") pulse();
      return render();
    case "askErase":
      return sheet(
        "清空导航历史？",
        "<p>将移除本机的 " +
          memory.history.length +
          " 条完成记录。当前路线、收藏和偏好会保留。</p>",
        primary("erase", "确认清空", ""),
      );
    case "erase":
      memory.history = [];
      memory.recent = [];
      persist();
      render();
      return tip("已清空导航历史");
    case "takeStairs":
    case "recheck":
      return plan(origin || mainEntry, dest, a === "recheck" ? hintMode : "stairs");
    case "sample":
      if (running) stopSample();
      else {
        running = true;
        sample();
        collector = setInterval(() => sample(), 3000);
      }
      return render();
    case "sampleError":
      stopSample();
      sample("模拟读取超时，采集已停止");
      return render();
    case "export":
      return copyLog();
    case "selectJson":
      return $("textarea").select();
    case "roam":
      walkFloor = level || origin.floor;
      walkPct = 0;
      return openPage("roam");
    case "walkFloor":
      walkFloor = +b;
      walkPct = 0;
      return render();
    case "play":
      return autoplay();
    case "rewind":
      pauseWalk();
      walkPct = 0;
      paint();
      return autoplay();
    case "camera":
      pauseWalk();
      if (walkFloor !== 1 || walkPart().points[0].id !== "main-entry")
        return sheet(
          "这段路线暂不支持同步",
          "<p>仅支持一楼主入口至入口门厅。仍然可以拖动进度查看本层路线。</p>",
          primary("dismiss", "继续普通漫游", ""),
          "取消",
        );
      return sheet(
        "体验相机同步？",
        "<p>原型使用模拟信号，不请求相机权限。实测时需在支持 VisionKit v2 的微信真机上授权。</p>",
        primary("trial", "进入模拟校准", "cam"),
        "暂不使用",
      );
    case "trial":
      syncStep = 0;
      return openPage("camera");
    case "calibrate":
      syncStep = (syncStep + 1) % 4;
      return render();
    case "cameraOff":
      return back();
  }
}
app.addEventListener("click", (e) => {
  let b = e.target.closest("[data-do]");
  if (b) act(b.dataset.do);
});
document.addEventListener("keydown", (e) => {
  if (stage === "home" && mode === "split" && !$("dialog") && model.layout) {
    const keys = {
      ArrowUp: 1,
      ArrowDown: -1,
      PageUp: model.layout.rows,
      PageDown: -model.layout.rows,
      Home: displayFloors.length,
      End: -displayFloors.length,
    };
    if (Object.hasOwn(keys, e.key)) {
      e.preventDefault();
      model.settle(model.cam.offset + keys[e.key]);
    }
  }
  if (e.key === "Escape" && !$("dialog") && stage !== "home") back();
});
function init() {
  const hall = findRoom(2, "6207"),
    other = findRoom(1, "西6102");
  const preset = {
    from: keyOf(mainEntry),
    to: keyOf(hall),
    step: 0,
    started: false,
    method: "lift",
    confirmed: true,
  };
  if (entry === "home") {
    if (needsReview()) stage = "offline";
  } else if (entry === "offline") {
    sampleChange("updated");
    stage = "offline";
  } else if (["whole", "1", "2"].includes(entry)) {
    mode = entry;
    model.anchorFloor = +entry || 1;
  } else if (
    ["plan", "go", "transfer", "same", "roam", "camera", "confirm", "me"].includes(entry)
  ) {
    if (entry === "same") {
      preset.from = keyOf(findFromRoom(hall));
      preset.to = keyOf(findRoom(2, "wc-men"));
    }
    preset.started = ["go", "transfer", "same", "confirm", "me"].includes(entry);
    memory.position = preset.from;
    memory.trip = preset;
    restore();
    if (entry === "transfer" || entry === "me") idx = steps.findIndex((s) => s.transfer);
    if (entry === "confirm") idx = steps.length - 1;
    memory.trip.step = idx;
    stage = ["same", "confirm", "transfer"].includes(entry) ? "go" : entry;
    if (stage === "roam" || stage === "camera") {
      stack = [{ page: "plan" }];
      walkPct = 11;
    }
    if (stage === "camera") stack.push({ page: "roam" });
  } else if (["search", "empty", "directory"].includes(entry)) {
    stage = "directory";
    filters.directory.q =
      entry === "search" ? "离西6102最近的厕所" : entry === "empty" ? "东6999" : "";
  } else if (entry === "origin" || entry === "detail" || entry === "blocked") {
    dest = hall;
    origin = mainEntry;
    if (entry === "blocked") hintMode = "lift";
    placeReason = "target";
    stage = entry;
  } else if (entry === "answer" || entry === "retry") {
    stage = "ai";
    ask(
      entry === "answer" ? "6102 在哪里？" : "二楼报告厅",
      false,
      false,
      entry === "retry",
      true,
    );
    return;
  } else if (entry === "map" || entry === "selected" || entry === "fallback") {
    stage = entry === "fallback" ? "fallback" : "map";
    placeFloor = 1;
    placeReason = "current";
    if (entry === "selected") chosen = mainEntry;
  } else if (entry === "photo") {
    stage = "photo";
    stack = [{ page: "ai" }];
  } else stage = entry;
  if (["samples", "wifi"].includes(entry)) {
    sampleFloor = 7;
    sampleZone = "东区";
    landmark = "电梯厅东侧";
    for (let i = 0; i < 5; i++) sample("", Date.now() - 3000 * (5 - i));
    if (entry === "samples") stack = [{ page: "wifi" }];
  }
  if (["saved", "me", "record", "history", "done", "prefs"].includes(entry)) {
    memory.saved = [
      hall,
      other,
      findRoom(2, "6214"),
      findRoom(1, "6107"),
      findRoom(2, "6209"),
    ]
      .filter(Boolean)
      .map(keyOf);
    memory.history = memory.saved.map((to, i) => ({
      ...preset,
      step: 0,
      to,
      at: Date.now() - i * 86500000,
    }));
    latestRecord = memory.history[0];
    dest = hall;
    if (entry === "done") memory.position = keyOf(findFromRoom(hall));
    if (["history", "prefs", "saved"].includes(entry)) stack = [{ page: "me" }];
    if (entry === "record") stack = [{ page: "me" }, { page: "history" }];
  }
  render();
  if (entry === "confirm") verifyDoor();
}

// The review index lives only in its own artboard. Opening a case resets mock state
// without touching the user session on the main artboard.
function setupIndex() {
  document.body.classList.add("gallery");
  const catalog = document.createElement("aside");
  catalog.className = "indexPage";
  catalog.innerHTML =
    '<div class="guideHead"><div class="brand">' +
    logo +
    '</div><b>功能索引</b><small>36 个状态</small></div><div class="cases">' +
    groups
      .map(
        ([label, i, rows]) =>
          "<section><h3>" +
          icon(i, 17) +
          label +
          "</h3><div>" +
          rows
            .map(
              (n) =>
                '<button data-case="' +
                n +
                '"><small>' +
                String(n).padStart(2, "0") +
                "</small>" +
                examplesIndex[n - 1][2] +
                "</button>",
            )
            .join("") +
          "</div></section>",
      )
      .join("") +
    "</div>";
  const preview = document.createElement("div");
  preview.className = "indexPreview";
  const head = document.createElement("div");
  head.className = "caseHead";
  preview.append(head, app);
  document.body.append(catalog, preview);
  let selected = 1;
  function run(n) {
    stopSample();
    pauseWalk();
    clearTimeout(replyTimer);
    clearTimeout(toastTimer);
    if (photo.startsWith("blob:")) URL.revokeObjectURL(photo);
    $("dialog")?.remove();
    $("#toast").classList.remove("show");
    document.body.classList.add("inCase");
    selected = +n;
    entry = names[selected - 1];
    head.innerHTML =
      btn("returnIndex", icon("back", 15) + "索引") +
      "<b>" +
      String(selected).padStart(2, "0") +
      " " +
      examplesIndex[selected - 1][1] +
      "</b><div>" +
      ico("earlier", "back", "上一页") +
      ico("later", "forward", "下一页") +
      "</div>";
    for (let el of catalog.querySelectorAll("button"))
      el.classList.toggle("open", Number(el.dataset.case) === selected);
    Object.assign(memory, {
      saved: [],
      recent: [],
      history: [],
      position: "",
      trip: null,
      reduced: false,
      haptics: true,
    });
    Object.assign(filters, {
      directory: { q: "", floor: 0, zone: "" },
      saved: { q: "", floor: 0, zone: "" },
    });
    stack = [];
    stage = "home";
    flat = expanded = waiting = running = false;
    wing = "";
    mode = "split";
    lastFinder = "ai";
    dest = origin = route = hintOrigin = latestRecord = chosen = null;
    travel = hintMode = "stairs";
    idx = level = placeFloor = walkPct = syncStep = 0;
    walkFloor = sampleFloor = 1;
    sampleZone = "中央";
    effort = "低";
    chat = [];
    samples = [];
    steps = [];
    placeQuery = placeReason = photo = photoError = lastAsk = qText = landmark = "";
    model.cam = null;
    model.resetStack();
    sampleDoor = null;
    init();
  }
  catalog.addEventListener("click", (e) => {
    let item = e.target.closest("button");
    if (item) run(item.dataset.case);
  });
  head.addEventListener("click", (e) => {
    let key = e.target.closest("button")?.dataset.do;
    if (key === "returnIndex") {
      stopSample();
      pauseWalk();
      clearTimeout(replyTimer);
      waiting = false;
      document.body.classList.remove("inCase");
      catalog.querySelector(".open")?.focus();
      if (matchMedia("(min-width:860px)").matches) render();
    } else if (key) run(((selected - 1 + (key === "earlier" ? 35 : 1)) % 36) + 1);
  });
  if (matchMedia("(min-width:860px)").matches) run(1);
}
if (gallery) setupIndex();
else init();
