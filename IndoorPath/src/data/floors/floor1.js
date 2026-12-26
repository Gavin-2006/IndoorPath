// Reconstructed from the user's two 1F evacuation-plan photos and corridor videos.
// Coordinates describe relative plan proportions, NOT measured metres or a survey.
import { isNavigationDisabled } from "../navigationRestrictions.js";
import { exitFacility, exitNode } from "../shuangliExit.js";
import { verifyWashroomSigns } from "./washroomSigns.js";
export const building = {
  id: "shuangli-1f",
  name: "双理楼",
  subtitle: "一楼 · 东西区实景导览",
  isDemo: false,
  floor: 1,
  floorLabel: "1F",
  units: "按平面图比例重绘，尺寸未实测",
  status: "一楼疏散图与门厅、东西走廊实拍",
  bounds: { minX: -70, maxX: 64, minZ: -27, maxZ: 29 },
  zones: [
    { id: "west", name: "西区", color: "#d8e4d1", x: -36, z: -24 },
    { id: "east", name: "东区", color: "#c6ded7", x: 26, z: -6 },
  ],
  corridors: [
    { x: -38, z: -8, width: 60, depth: 3.4 },
    { x: -62, z: -8, width: 12, depth: 18 },
    { x: -57.5, z: -17, width: 3, depth: 6 },
    { x: -60, z: -18.25, width: 9, depth: 2.5 },
    { x: -13, z: -0.25, width: 10, depth: 18.9 },
    { id: "entrance-hall", x: -14.5, z: 18, width: 13, depth: 18 },
    { x: 23.25, z: 7.5, width: 72.5, depth: 3.4 },
    { x: 56.5, z: 4.65, width: 5, depth: 2.3 },
  ],
  labels: [
    { id: "hall-label", text: "门厅", kind: "bridge", x: -13, z: 5 },
    { id: "college-label", text: "学院展示墙", kind: "landmark", x: -13.95, z: 13.6 },
    { id: "entry-label", text: "主入口", kind: "landmark", x: -13, z: 29 },
  ],
};

export const facilities = [
  {
    id: "west-stair",
    name: "西端楼梯",
    label: "西区楼梯 · 1–5F",
    kind: "stairs",
    axis: "x",
    zone: "west",
    x: -64.5,
    z: -13,
    width: 8,
    depth: 5,
  },
  {
    ...exitFacility,
    axis: "x",
    zone: "link",
    x: -4.5,
    z: -9,
    width: 7,
    depth: 5,
  },
  {
    id: "hall-stair",
    name: "门厅弧形楼梯",
    label: "弧形楼梯",
    kind: "curved-stairs",
    zone: "link",
    x: -18,
    z: 16,
    width: 5,
    depth: 8,
    landing: "lower",
    treadWidth: 2.54,
    // Centre of the stair in the entrance plan, from the lower end towards the hall.
    curve: [
      { x: -19.3, z: 20 },
      { x: -19.3, z: 15.65 },
      { x: -19.55, z: 12.1 },
      { x: -16.35, z: 11.5 },
    ],
  },
  {
    id: "east-stair",
    name: "东端楼梯",
    label: "楼梯（不可通行）",
    navigationDisabled: true,
    disabledReason: "每层的东端楼梯都不能走",
    kind: "stairs",
    zone: "east",
    x: 56.5,
    z: 0,
    width: 4.5,
    depth: 7,
  },
  {
    id: "lift-a",
    name: "电梯",
    kind: "lift",
    zone: "link",
    x: -5,
    z: -1.9,
    width: 5,
    depth: 3.4,
  },
  {
    id: "lift-b",
    name: "电梯",
    kind: "lift",
    zone: "link",
    x: -5,
    z: 2,
    width: 5,
    depth: 3.4,
  },
];
export const nodes = [],
  edges = [],
  rooms = [];
const addNode = (n) => {
  nodes.push(n);
  return n.id;
};
const connect = (a, b) => edges.push([a, b]);
// The east lab plaques use three digits. Keep the plan IDs and route anchors
// stable. The two door numbers can be seen together on 6106 at 00:27.92.
const plates = {
  西6102: ["IMG_1756 01:12 抽帧，心理咨询室，按西端最后一间的位置对照图号"],
  西6108: ["IMG_2174 01:52.45、IMG_1756 00:46 抽帧，学工会议室，按走廊位置对照图号"],
  西6113: ["IMG_1756 00:34 抽帧"],
  6101: ["IMG_1755 00:55 抽帧，实验室墙牌外侧的物业用房，按入口顺序对照图号"],
  6102: ["IMG_1755 01:05 抽帧"],
  6103: ["IMG_1755 01:08 抽帧，玻璃门旁的物业用房，按入口顺序对照图号"],
  6104: ["IMG_2174 00:23.76、01:14.57", "104"],
  6105: ["IMG_1755 01:17 抽帧、IMG_2174 00:23.78", "105"],
  6106: ["IMG_2174 00:27.92、00:28.70", "106"],
  6107: ["IMG_1755 01:38 抽帧、IMG_2174 00:31.82", "107"],
  6108: [
    "IMG_2174 00:31.49、01:07.57，已确认 108，名称只读清元宇宙和实验室",
    "108",
    false,
  ],
  6109: ["IMG_2174 00:34.00、01:05.59", "109"],
  6110: ["IMG_2174 00:43.96", "110"],
  6111: ["IMG_2174 00:41.94、IMG_1755 02:01 抽帧", "111"],
  6113: ["IMG_1755 02:10 抽帧、IMG_2174 00:44.30", "113"],
};
function addRoom({
  code,
  name,
  zone,
  left,
  width,
  row,
  doorFraction = 0.15,
  area,
  tags,
}) {
  const displayCode = zone === "east" ? `东${code}` : code;
  const [evidence, plateCode, complete = true] = plates[code] || [];
  const z =
    zone === "west" ? (row === "north" ? -13.7 : -2.3) : row === "north" ? 1.8 : 13.2;
  const corridorZ = zone === "west" ? -8 : 7.5;
  const depth = 8;
  const doorX = left + width * doorFraction,
    doorZ = z + ((row === "north" ? 1 : -1) * depth) / 2;
  const anchor = `${code}-approach`;
  addNode({ id: anchor, x: doorX, z: corridorZ, zone, name: `${displayCode}前走廊` });
  rooms.push({
    id: code,
    code: displayCode,
    ...(plateCode ? { plateCode } : {}),
    originalCode: code,
    name,
    zone,
    zoneName: zone === "west" ? "西区" : "东区",
    floor: 1,
    x: left + width / 2,
    z,
    width,
    depth,
    doorX,
    doorZ,
    doorSide: row === "north" ? "south" : "north",
    anchor,
    area,
    tags: tags || [
      name.includes("物业")
        ? "管理用房"
        : plateCode
          ? "教学与科研"
          : name.includes("办公室") || name.includes("档案")
            ? "办公服务"
            : "学生服务",
    ],
    verified: !!evidence && complete,
    source: evidence ? "双理楼现场门牌 · " + evidence : "一楼平面消防疏散图",
  });
}
function row(zone, side, left, totalWidth, entries) {
  const unit = totalWidth / entries.reduce((sum, e) => sum + e[2], 0);
  for (const [suffix, name, weight, fraction = 0.15, area] of entries) {
    const width = unit * weight;
    addRoom({
      code: `${zone === "west" ? "西" : ""}61${suffix}`,
      name,
      zone,
      left,
      width,
      row: side,
      doorFraction: fraction,
      area,
    });
    left += width;
  }
}
row("west", "north", -56, 48, [
  ["02", "心理咨询室", 1, 0.12, 19.38],
  ["04", "学生党员档案室", 3, 0.58, 58.14],
  ["06", "学工档案室", 1, 0.15, 19.38],
  ["08", "学工会议室", 3, 0.78, 58.14],
  ["10", "党员服务站办公室", 1, 0.15, 19.38],
  ["12", "学生会办公室", 1, 0.15, 19.38],
  ["14", "水泵房（物业使用）", 2, 0.12, 38.76],
]);
row("west", "south", -56, 38, [
  ["03", "咨询接待室", 1, 0.15, 19.38],
  ["05", "学生生活室", 1, 0.15, 19.38],
  ["07", "辅导员办公室", 1, 0.15, 19.38],
  ["09", "辅导员办公室", 1, 0.85, 19.38],
  ["11", "辅导员办公室", 1, 0.15, 19.38],
  ["13", "辅导员办公室", 1, 0.15, 19.38],
  ["15", "新媒体中心", 1, 0.15, 19.38],
  ["17", "社团活动室", 1, 0.85, 19.38],
  ["19", "学生活动室", 2, 0.85, 38.76],
]);
row("east", "north", 0, 52, [
  ["02", "物业用房", 1.4, 0.15, 26.25],
  ["04", "校企联合实验室", 2, 0.12, 38.76],
  ["06", "综合服务中心", 1, 0.15, 19.38],
  ["08", "元宇宙实验室", 3, 0.12, 58.14],
  ["10", "算力中心", 3, 0.9, 58.14],
]);
row("east", "south", -8, 60, [
  ["01", "物业用房", 1, 0.15, 19.38],
  ["03", "物业用房", 1, 0.15, 19.38],
  ["05", "产教融合实验室", 2, 0.12, 38.76],
  ["07", "学术报告厅", 2, 0.85, 38.76],
  ["09", "智能感知实验室", 2, 0.15, 38.76],
  ["11", "联合技术研发中心", 2, 0.85, 38.76],
  ["13", "智能信息处理实验室", 1, 0.15, 19.38],
]);
// West 6101 opens into the end landing, rather than directly into the main corridor.
rooms.push({
  id: "西6101",
  code: "西6101",
  name: "综合库房",
  zone: "west",
  zoneName: "西区",
  floor: 1,
  x: -61,
  z: 3,
  width: 10,
  depth: 4,
  doorX: -57,
  doorZ: 1,
  doorSide: "north",
  anchor: "west-landing",
  area: 18.36,
  tags: ["管理用房"],
  verified: true,
  source: "双理楼现场门牌 · IMG_2174 02:06.65，西端楼梯平台独立门，编号沿用疏散图",
});
for (const [id, name, x, width] of [
  ["wc-men", "男卫生间", -62, 5.5],
  ["wc-women", "女卫生间", -57.5, 3.5],
]) {
  rooms.push({
    id,
    code: id === "wc-men" ? "西男厕" : "西女厕",
    name,
    zone: "west",
    zoneName: "西区",
    floor: 1,
    x,
    z: -22,
    width,
    depth: 5,
    doorX: id === "wc-men" ? -59.7 : -57.5,
    doorZ: -19.5,
    doorSide: "south",
    anchor: id === "wc-men" ? "west-men-doorway" : "west-wc",
    tags: ["公共设施"],
    verified: false,
    source: "一楼平面消防疏散图",
  });
}
// User confirmed the toilets are beyond East 6113, towards the east stairs.
// The men's room shares the side nearest East 6113; the women's room is outside it.
for (const [id, code, name, x] of [
  ["wc-east-men", "东男厕", "男卫生间", 54.25],
  ["wc-east-women", "东女厕", "女卫生间", 58.75],
]) {
  const anchor = `${id}-approach`;
  addNode({ id: anchor, x, z: 7.5, zone: "east", name: `${code}前走廊` });
  rooms.push({
    id,
    code,
    name,
    zone: "east",
    zoneName: "东区",
    floor: 1,
    x,
    z: 13.2,
    width: 4.5,
    depth: 8,
    doorX: x,
    doorZ: 9.2,
    doorSide: "north",
    anchor,
    tags: ["公共设施"],
    verified: false,
    source: "用户确认：东6113靠东端楼梯一侧，男厕紧邻东6113",
  });
}
for (const point of [
  {
    id: "main-entry",
    x: -13,
    z: 26,
    name: "主入口（人工智能学院）",
    zone: "link",
    kind: "entry",
  },
  { id: "hall-south", x: -13, z: 17, name: "入口门厅", zone: "link" },
  {
    id: "hall-east",
    x: -13,
    z: 7.5,
    name: "门厅东区连接口",
    zone: "link",
    kind: "junction",
  },
  { id: "hall-center", x: -13, z: 0, name: "中央门厅", zone: "link", kind: "junction" },
  {
    id: "hall-west",
    x: -13,
    z: -8,
    name: "门厅西区连接口",
    zone: "link",
    kind: "junction",
  },
  { id: "west-entry", x: -68, z: -8, name: "西端出口内侧", zone: "west", kind: "entry" },
  {
    id: "west-landing",
    x: -57,
    z: -8,
    name: "西端楼梯前厅",
    zone: "west",
    kind: "junction",
  },
  { id: "west-men-doorway", x: -59.7, z: -18.2, zone: "west", name: "西男厕前" },
  { id: "west-wc", x: -57.5, z: -18.2, name: "西端卫生间前", zone: "west" },
  {
    id: "west-stair-start",
    x: -59,
    z: -12.8,
    name: "西端楼梯口",
    zone: "west",
    kind: "stairs",
  },
  {
    ...exitNode,
    x: -8.5,
    z: -8,
    zone: "link",
  },
  { id: "lift-start", x: -9.5, z: 0, name: "电梯厅", zone: "link", kind: "lift" },
  { id: "hall-stair-approach", x: -19.3, z: 22.5, zone: "link", name: "弧形楼梯前" },
  {
    id: "hall-stair-start",
    x: -19.3,
    z: 21.1,
    name: "门厅弧形楼梯口",
    zone: "link",
    kind: "stairs",
  },
  { id: "east-entry", x: 59, z: 7.5, name: "东端出口内侧", zone: "east", kind: "entry" },
  {
    id: "east-stair-start",
    navigationDisabled: true,
    x: 56.5,
    z: 7.5,
    name: "东端楼梯口",
    zone: "east",
    kind: "stairs",
  },
])
  addNode(point);
function corridorChain(zone, extra) {
  const ids = [
    ...nodes
      .filter((n) => n.zone === zone && n.id.endsWith("-approach"))
      .map((n) => n.id),
    ...extra,
  ];
  ids.sort((a, b) => nodes.find((n) => n.id === a).x - nodes.find((n) => n.id === b).x);
  for (let i = 1; i < ids.length; i++) connect(ids[i - 1], ids[i]);
}
corridorChain("west", ["west-entry", "west-landing", "hall-west", "central-stair-start"]);
corridorChain("east", ["hall-east", "east-entry", "east-stair-start"]);
for (const [a, b] of [
  ["main-entry", "hall-south"],
  ["hall-south", "hall-east"],
  ["hall-east", "hall-center"],
  ["hall-center", "hall-west"],
  ["hall-center", "lift-start"],
  ["main-entry", "hall-stair-approach"],
  ["hall-south", "hall-stair-approach"],
  ["hall-stair-approach", "hall-stair-start"],
  ["west-landing", "west-wc"],
  ["west-wc", "west-men-doorway"],
  ["west-landing", "west-stair-start"],
])
  connect(a, b);
// Door-front nodes may still connect the adjacent corridor; disabling a staircase
// removes its origin/transfer use, without cutting off nearby classrooms or toilets.
export const startPoints = nodes.filter(
  (n) =>
    !isNavigationDisabled(n) && ["entry", "stairs", "junction", "lift"].includes(n.kind),
);
verifyWashroomSigns(rooms);
export const numberedRooms = rooms.filter((r) => /^[东西]?61\d\d$/.test(r.code));
// Register only after a real-device survey; no fictional BSSID or automatic position.
export const accessPoints = [];
