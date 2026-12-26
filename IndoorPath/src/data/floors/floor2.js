// 2F reconstructed from IMG_1762.HEIC; IMG_1761.MOV supplies visual references.
// Separate floor graph. Coordinates are plan proportions, not measured metres.
import { isNavigationDisabled } from "../navigationRestrictions.js";
import { verifyWashroomSigns } from "./washroomSigns.js";

import {
  gallery as g,
  gallerySlabs,
  galleryAxis,
  windowAxis,
  galleryZ,
  tableLine,
  aisle,
} from "./atrium.js";

export const building = {
  id: "shuangli-2f",
  name: "双理楼",
  subtitle: "二楼 · 东西区实景导览",
  isDemo: false,
  floor: 2,
  floorLabel: "2F",
  floorName: "二楼",
  status: "二楼疏散图与 IMG_2174 04:24–04:38 中庭回廊实拍",
  units: "按平面图比例重绘，尺寸未实测",
  bounds: { minX: -70, maxX: 75, minZ: -27, maxZ: 34 },
  zones: [
    { id: "west", name: "西区", color: "#d8e4d1", x: -36, z: -24 },
    { id: "east", name: "东区", color: "#c6ded7", x: 30, z: -6 },
  ],
  corridors: [
    { x: -34, z: -8, width: 68, depth: 3.4 },
    { x: -62, z: -13.35, width: 12, depth: 7.3 },
    { x: -65, z: -2.65, width: 6, depth: 7.3 },
    { x: -57.5, z: -17, width: 3, depth: 6 },
    { x: -60, z: -18.25, width: 9, depth: 2.5 },
    { x: -4, z: 0.05, width: 8, depth: 18.3 },
    ...gallerySlabs,
    { x: 28.5, z: 7.5, width: 65, depth: 3.4 },
    { x: 60, z: 7.5, width: 8, depth: 3.4 },
    { id: "east-wc-platform", x: 68, z: 13.2, width: 8, depth: 8 },
  ],
  labels: [
    { id: "hall-label", text: "二楼门厅", kind: "bridge", x: -4, z: 3 },
    { id: "platform-label", text: "楼梯间平台", kind: "landmark", x: -15, z: aisle },
    { id: "report-label", text: "报告厅", kind: "landmark", x: -13, z: 32.5 },
  ],
  furniture: [
    {
      id: "lobby-table",
      name: "休息区",
      kind: "tea",
      x: -6.06,
      z: -4.38,
      width: 2.42,
      depth: 2.27,
    },
    ...[-19.88, -17.1, -14.34].map((x, i) => ({
      id: `platform-table-${i + 1}`,
      kind: "table",
      x,
      z: tableLine,
      width: 1.04,
      depth: 1.67,
    })),
    {
      id: "west6216-water",
      kind: "water-dispenser",
      name: "饮水机",
      // IMG_2174 04:21.5. Leave the entire door frame clear, with the bin
      // against the far end of the wall. Footprints are estimates.
      x: -1.36,
      facing: "south",
      z: -9.2,
      width: 2,
      depth: 1,
      height: 1.6,
    },
    {
      id: "bin-1682966238-2712768187-518507486",
      kind: "bin",
      name: "垃圾桶",
      facing: "south",
      x: -0.18,
      z: -9.2,
      width: 0.36,
      depth: 0.48,
    },
  ],
  blockedDoors: [
    {
      id: "east-stair-locked",
      x: 64,
      z: 7.5,
      length: 3.4,
      orientation: "vertical",
      locked: true,
    },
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
    id: "central-stair",
    name: "中部楼梯",
    kind: "stairs",
    axis: "x",
    zone: "link",
    x: -12,
    z: 0,
    width: 8,
    depth: 5,
    label: "中部楼梯 · 2–8F",
  },
  {
    id: "hall-stair",
    name: "门厅弧形楼梯",
    label: "弧形楼梯",
    kind: "curved-stairs",
    zone: "link",
    x: -14.5,
    z: (g.edge + g.notchZ) / 2,
    width: 13,
    depth: g.notchZ - g.edge,
    landing: "upper",
    treadWidth: 2.54,
    // The marked bend rises from the report hall side towards the platform.
    curve: [
      { x: -19.3, z: g.notchZ },
      { x: -19.3, z: 10.25 },
      { x: -11, z: 12.2 },
      { x: -11, z: 9 },
    ],
  },
  {
    id: "east-stair",
    name: "东端楼梯",
    label: "楼梯（不可通行）",
    navigationDisabled: true,
    disabledReason: "东端楼梯的门锁着",
    kind: "stairs",
    zone: "east",
    x: 68,
    z: 2.8,
    width: 8,
    depth: 10.7,
  },
  {
    id: "lift-a",
    name: "电梯",
    kind: "lift",
    zone: "link",
    x: 2.5,
    z: -1.9,
    width: 5,
    depth: 3.4,
  },
  {
    id: "lift-b",
    name: "电梯",
    kind: "lift",
    zone: "link",
    x: 2.5,
    z: 2,
    width: 5,
    depth: 3.4,
  },
];
building.labels.push({
  id: "east-locked-label",
  text: "门已上锁",
  kind: "landmark",
  x: 65,
  z: 7.5,
});
export const rooms = [],
  nodes = [],
  edges = [];
const node = (data) => {
  nodes.push(data);
  return data.id;
};
const connect = (a, b) => edges.push([a, b]);
// IMG_2174. Six plates only say 办公室. Do not infer a department from the plan.
const plateTimes = {
  西6201: "02:51.90",
  西6202: "03:12.00",
  西6203: "02:53.45",
  西6204: "03:30.86",
  西6205: "02:57.20",
  西6206: "03:41.45",
  西6207: "03:06.28",
  西6208: "03:49.70",
  西6209: "03:18.28",
  西6210: "04:02.10",
  西6211: "03:27.30",
  西6212: "04:09.10",
  西6213: "04:04.00",
  西6214: "04:18.00",
  西6215: "04:07.10",
  6210: "06:09、06:17",
  6211: "06:00、06:12",
  6212: "05:48、06:06",
  6213: "05:54.93",
  6214: "05:45",
  6215: "05:50",
};
function row(zone, side, left, width, entries) {
  const unit = width / entries.reduce((sum, r) => sum + r[2], 0);
  for (const [
    suffix,
    name,
    weight,
    area,
    fraction = 0.15,
    purposeUncertain = false,
  ] of entries) {
    const id = `${zone === "west" ? "西" : ""}62${suffix}`,
      code = `${zone === "west" ? "西" : "东"}62${suffix}`;
    const roomWidth = unit * weight,
      z =
        zone === "west"
          ? side === "north"
            ? -13.7
            : -2.3
          : side === "north"
            ? 1.8
            : 13.2;
    const doorX = left + roomWidth * fraction,
      doorZ = z + (side === "north" ? 4 : -4),
      anchor = `${id}-approach`;
    node({
      id: anchor,
      x: doorX,
      z: zone === "west" ? -8 : 7.5,
      zone,
      name: `${code}前走廊`,
    });
    rooms.push({
      id,
      code,
      originalCode: id,
      name,
      zone,
      zoneName: zone === "west" ? "西区" : "东区",
      floor: 2,
      x: left + roomWidth / 2,
      z,
      width: roomWidth,
      depth: 8,
      doorX,
      doorZ,
      doorSide: side === "north" ? "south" : "north",
      anchor,
      area,
      tags: [name.includes("教室") ? "教学空间" : "办公与服务"],
      purposeUncertain,
      // Saved routes compare the original name to detect actual changes.
      ...(purposeUncertain ? { displayName: name.replace("待核实", "还不确定") } : {}),
      verified: !!plateTimes[id] && !purposeUncertain,
      source: plateTimes[id]
        ? "双理楼现场门牌 · IMG_2174 " + plateTimes[id]
        : "双理楼二层平面消防疏散图",
    });
    left += roomWidth;
  }
}
row("west", "north", -56, 58, [
  ["02", "小会议室", 3, 19.38, 0.5],
  ["04", "值班室", 1, 19.38, 0.8],
  ["06", "办公室", 1, 19.38, 0.8],
  ["08", "办公室", 1, 19.38, 0.8],
  ["10", "教务资料室", 1, 19.38, 0.8],
  ["12", "网络配电间", 1, 19.38, 0.8],
  ["14", "教务库房", 2, 38.76, 0.65],
  ["16", "用途待核实", 2, 38.76, 0.6, true],
]);
// The West 6216 wall, bin and hall share the same straight outer edge.
const westEndRoom = rooms.find((r) => r.id === "西6216");
const westEndLeft = westEndRoom.x - westEndRoom.width / 2;
westEndRoom.width = -westEndLeft;
westEndRoom.x = westEndLeft / 2;
westEndRoom.doorX = westEndLeft + westEndRoom.width * 0.6;
nodes.find((n) => n.id === westEndRoom.anchor).x = westEndRoom.doorX;
row("west", "south", -62, 44, [
  ["01", "团委办公室", 1, 19.38, 0.8],
  ["03", "办公室", 1, 19.38, 0.15],
  ["05", "办公室", 1, 19.38, 0.15],
  ["07", "办公室", 1, 19.38, 0.15],
  ["09", "办公室", 1, 19.38, 0.85],
  ["11", "党政办公室", 3, 58.4, 0.15],
  ["13", "教务办公室", 1, 19.38, 0.15],
  ["15", "社会服务办公室", 1, 19.38, 0.15],
]);
row("east", "north", 7, 49, [
  ["10", "教室", 3.25, 63.07, 0.1],
  ["12", "教室", 4, 77.52, 0.1],
  ["14", "教室", 3, 58.14, 0.1],
]);
row("east", "south", 0, 56, [
  ["09", "接待室", 2, 38.76],
  ["11", "教室", 4, 77.52, 0.8],
  ["13", "学习指导室", 1, 19.38, 0.15],
  ["15", "教室", 4, 77.52, 0.15],
]);
// The reception room opens west into the hall, not through its north wall.
const reception = rooms.find((r) => r.id === "6209");
const receptionRight = reception.x + reception.width / 2;
reception.x = (g.right + receptionRight) / 2;
reception.width = receptionRight - g.right;
reception.doorX = g.right;
reception.doorZ = 13.2;
reception.doorSide = "west";
reception.anchor = "reception-approach";
nodes.splice(
  nodes.findIndex((n) => n.id === "6209-approach"),
  1,
);
node({
  id: reception.anchor,
  x: galleryAxis,
  z: 13.2,
  zone: "link",
  name: "东6209接待室门前",
});
rooms.find((r) => r.id === "6214").originalCode = "6212";
rooms.find((r) => r.id === "6214").source += "；房号经用户确认为东6214，原图误标6212";
// East 6214 reaches the stair boundary; the toilets are inset beyond East 6215.
const endClassroom = rooms.find((r) => r.id === "6214");
const endLeft = endClassroom.x - endClassroom.width / 2;
endClassroom.width = 64 - endLeft;
endClassroom.x = (endLeft + 64) / 2;
// IMG_2174, walking from the east toilets back to the hall. Both openings
// have the same number. The second door centres use the plan proportions.
for (const [id, doorX] of [
  ["6210", 20.5],
  ["6211", 12],
  ["6212", 39.5],
]) {
  const r = rooms.find((room) => room.id === id);
  const anchor = id + "-2-approach";
  node({ id: anchor, x: doorX, z: 7.5, zone: "east", name: r.code + "另一扇门前" });
  r.otherDoors = [
    { id: id + "-2", anchor, marked: true, doorX, doorZ: r.doorZ, doorSide: r.doorSide },
  ];
}
rooms.push({
  id: "6207",
  code: "东6207",
  originalCode: "6207",
  name: "报告厅",
  zone: "east",
  zoneName: "东区",
  floor: 2,
  x: (g.left + g.right) / 2,
  z: g.end + 7,
  width: g.right - g.left,
  depth: 14,
  doorX: galleryAxis,
  doorZ: g.end,
  doorSide: "north",
  anchor: "hall-report",
  area: 158.4,
  tags: ["公共教学空间"],
  verified: true,
  source:
    "双理楼现场门牌 · IMG_2174 04:29.62，中庭正对的双开门写着报告厅，编号沿用疏散图",
});
export const numberedRooms = [...rooms];
for (const [id, code, name, x, width] of [
  ["wc-men", "西男厕", "男卫生间", -62, 5.5],
  ["wc-women", "西女厕", "女卫生间", -57.5, 3.5],
])
  rooms.push({
    id,
    code,
    name,
    zone: "west",
    zoneName: "西区",
    floor: 2,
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
    source: "双理楼二层平面消防疏散图",
  });
for (const [id, code, name, x, z, width, depth, doorX] of [
  ["wc-east-men", "东男厕", "男卫生间", 60, 13.2, 8, 8, 58],
  ["wc-east-women", "东女厕", "女卫生间", 62, 11.45, 4, 4.5, 62],
]) {
  const anchor = `${id}-approach`;
  node({ id: anchor, x: doorX, z: 7.5, zone: "east", name: `${code}门前` });
  rooms.push({
    id,
    code,
    name,
    zone: "east",
    zoneName: "东区",
    floor: 2,
    x,
    z,
    width,
    depth,
    doorX,
    doorZ: 9.2,
    doorSide: "north",
    anchor,
    tags: ["公共设施"],
    verified: false,
    source: "用户补充的二楼东端厕所位置示意（尺寸未实测）",
  });
}
verifyWashroomSigns(rooms);
const eastMen = rooms.find((r) => r.id === "wc-east-men");
eastMen.parts = [
  { x: 58, z: 13.2, width: 4, depth: 8 },
  { x: 62, z: 15.45, width: 4, depth: 3.5 },
];
eastMen.outline = [
  { x: 56, z: 9.2 },
  { x: 60, z: 9.2 },
  { x: 60, z: 13.7 },
  { x: 64, z: 13.7 },
  { x: 64, z: 17.2 },
  { x: 56, z: 17.2 },
];
eastMen.labelX = 58;
eastMen.labelZ = 13.2;
for (const item of [
  {
    id: "west-stair-start",
    x: -59,
    z: -12.8,
    zone: "west",
    name: "西端楼梯二楼平台",
    kind: "stairs",
  },
  {
    id: "west-landing",
    x: -57,
    z: -8,
    zone: "west",
    name: "西端楼梯前厅",
    kind: "junction",
  },
  { id: "west-men-doorway", x: -59.7, z: -18.2, zone: "west", name: "西男厕前" },
  { id: "west-wc", x: -57.5, z: -18.2, zone: "west", name: "西端卫生间前" },
  {
    id: "hall-west",
    x: -4,
    z: -8,
    zone: "link",
    name: "西区与二楼门厅连接口",
    kind: "junction",
  },
  {
    id: "central-stair-start",
    x: -6.25,
    z: 0,
    zone: "link",
    name: "中部楼梯二楼平台",
    kind: "stairs",
  },
  { id: "hall-center", x: -4, z: 0, zone: "link", name: "二楼门厅", kind: "junction" },
  {
    id: "platform-approach",
    x: galleryAxis,
    z: 5.4,
    zone: "link",
    name: "楼梯间平台连接口",
  },
  {
    id: "central-platform-start",
    x: -12,
    z: aisle,
    zone: "link",
    name: "两处楼梯之间的平台",
    kind: "junction",
  },
  { id: "lift-start", x: -2, z: 0, zone: "link", name: "二楼电梯厅", kind: "lift" },
  {
    id: "hall-east",
    x: galleryAxis,
    z: 7.5,
    zone: "link",
    name: "二楼东区连接口",
    kind: "junction",
  },
  {
    id: "hall-stair-start",
    x: -11,
    z: 7.5,
    zone: "link",
    name: "弧形楼梯二楼出口",
    kind: "stairs",
  },
  { id: "platform-west", x: windowAxis, z: aisle, zone: "link", name: "平台西端" },
  {
    id: "hall-report",
    x: galleryAxis,
    z: galleryZ,
    zone: "link",
    name: "报告厅前厅",
    kind: "junction",
  },
  {
    id: "hall-south-left",
    x: windowAxis,
    z: galleryZ,
    zone: "link",
    name: "报告厅西侧前厅",
    kind: "junction",
  },
  {
    id: "hall-west-passage",
    x: windowAxis,
    z: 12.5,
    zone: "link",
    name: "弧形楼梯西侧走廊",
    kind: "junction",
  },
  {
    id: "hall-west-side",
    x: windowAxis,
    z: 5.7,
    zone: "link",
    name: "弧形楼梯西侧平台",
    kind: "junction",
  },
  {
    id: "east-stair-start",
    navigationDisabled: true,
    x: 63,
    z: 7.5,
    zone: "east",
    name: "东端楼梯门外平台",
    kind: "junction",
  },
])
  node(item);
function chain(zone, extra) {
  const list = [
    ...nodes
      .filter(
        (n) =>
          n.zone === zone &&
          n.id.endsWith("-approach") &&
          n.z === (zone === "west" ? -8 : 7.5),
      )
      .map((n) => n.id),
    ...extra,
  ];
  list.sort((a, b) => nodes.find((n) => n.id === a).x - nodes.find((n) => n.id === b).x);
  for (let i = 1; i < list.length; i++) connect(list[i - 1], list[i]);
}
chain("west", ["west-landing", "hall-west"]);
chain("east", ["hall-east", "east-stair-start"]);
for (const [a, b] of [
  ["west-landing", "west-wc"],
  ["west-wc", "west-men-doorway"],
  ["west-landing", "west-stair-start"],
  ["hall-west", "hall-center"],
  ["hall-center", "lift-start"],
  ["hall-center", "central-stair-start"],
  ["hall-center", "platform-approach"],
  ["platform-approach", "central-platform-start"],
  ["platform-approach", "hall-east"],
  ["central-platform-start", "hall-stair-start"],
  ["hall-west-side", "platform-west"],
  ["platform-west", "central-platform-start"],
  ["hall-east", "hall-stair-start"],
  ["hall-east", "reception-approach"],
  ["reception-approach", "hall-report"],
  ["hall-report", "hall-south-left"],
  ["hall-south-left", "hall-west-passage"],
  ["hall-west-passage", "hall-west-side"],
])
  connect(a, b);
export const startPoints = nodes.filter(
  (n) => !isNavigationDisabled(n) && ["stairs", "lift", "junction"].includes(n.kind),
);
export const accessPoints = [];
export const defaultRoomId = "西6202";
export const defaultStartId = "central-stair-start";
