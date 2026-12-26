// East and west chains use the same corridor axes as the walkthrough.
// Each row gives the suffix, door plate, right edge and all door centres.
// Edges come from plan proportions. Only legible printed areas are included.
import { verifyWashroomSigns } from "./washroomSigns.js";

const office = "教研室办公室",
  classroom = "教室",
  studio = "工作室",
  seminar = "学术活动研讨室";
const plans = {
  // IMG_2176 and IMG_2177, adjoining halves of the third-floor plan.
  3: {
    west: [
      [
        [2, "会议室", -37, -55, -39],
        [4, "教研活动研讨室", -28, -29],
        [6, "教研活动研讨室", -19, -27],
        [8, "党员活动室", 0, -18],
      ],
      [
        [1, office, -63, -64],
        [3, office, -58, -62],
        [5, office, -47.5, -56.5],
        [7, office, -37, -46],
        [9, office, -26.5, -38.5],
        [11, office, -16, -25],
      ],
    ],
    east: [
      [
        [12, classroom, 23, 6.5, 21.5],
        [14, office, 29, 24.5],
        [16, classroom, 58, 30.5, 56.5],
      ],
      [
        [13, office, 3, -6.5, 1.5],
        [15, office, 14, 4.5],
        [17, office, 31, 15.5, 29.5],
        [19, classroom, 58, 32.5, 54],
      ],
    ],
    pairedPlates: [2, 12, 16, 19],
    areas: {
      西6302: 77.52,
      西6304: 38.76,
      西6306: 38.76,
      西6308: 77.52,
      西6301: 19.38,
      西6303: 19.38,
      6311: 56.64,
      6312: 65.01,
      6313: 56.16,
      6314: 19.38,
      6315: 38.76,
      6316: 115.1,
      6317: 58.14,
      6319: 96.9,
    },
  },
  // IMG_2178, 00:28–00:35. The two computer rooms reach the east end.
  4: {
    west: [
      [
        [2, seminar, -46, -54.5],
        [4, "教授办公室", -41.5, -45],
        [6, "教授办公室", -37, -38],
        [8, seminar, -28, -36],
        [10, "教授办公室", -23, -26.5],
        [12, "教授办公室", -18, -19],
        [14, "党员培训室", 0, -17],
      ],
      [
        [1, "教授办公室", -63, -64],
        [3, "教授办公室", -58, -59],
        [5, "教授办公室", -53, -57],
        [7, seminar, -37, -38.5],
        [9, "督导室", -26.5, -35.5],
        [11, seminar, -16, -18],
      ],
    ],
    east: [
      [
        [12, classroom, 22, 6.5, 20.5],
        [14, "服务器房", 27, 23.5],
        [16, "多功能机房", 58, 40, 56.5],
      ],
      [
        [13, classroom, 3, 1.5],
        [15, classroom, 20, 4.5, 18.5],
        [17, "工会办公室", 25, 21.5],
        [19, "多功能机房", 58, 26.5, 56.5],
      ],
    ],
    pairedPlates: [15, 16, 19],
    areas: {
      西6402: 38.76,
      西6404: 19.38,
      西6408: 38.76,
      西6414: 77.52,
      西6405: 19.38,
      西6409: 38.76,
      西6411: 38.76,
      6414: 19.38,
      6416: 115.1,
      6417: 19.38,
    },
  },
  // IMG_2179, 00:33–00:38. West partitions follow the newer plates
  // visible from 02:24 to 03:10, including the split teachers' lounges.
  5: {
    west: [
      [
        // The two door centres are surveyed. The dividing wall is estimated.
        [2, "档案室", -46.5, -53],
        [4, "档案室", -37, -38.5],
        [6, "教师休息室（男）", -27.5, -35.5],
        [8, "教师休息室（女）", -18, -19.5],
        [10, "设备库房", 0, -1.5],
      ],
      [
        [1, "调研办公室", -52.5, -65],
        [3, "教授办公室", -44, -51],
        [5, "教授办公室", -36, -45.5],
        [7, "工会活动室", -26, -34.5],
        [9, "工会活动室", -16, -18],
      ],
    ],
    east: [
      [
        [12, classroom, 22, 6.5, 20.5],
        [14, classroom, 40, 23.5, 38.5],
        [16, classroom, 58, 41.5, 56.5],
      ],
      [
        [13, classroom, 3, -5, 1.5],
        [15, classroom, 20, 4.5, 18.5],
        [17, classroom, 39, 21.5, 37.5],
        [19, classroom, 58, 40.5, 54],
      ],
    ],
    pairedPlates: [12, 13, 19],
    areas: { 6511: 56.44, 6513: 58.14 },
  },
  // IMG_2181, 00:31. The lecture room interrupts the west corridor.
  6: {
    west: [[[10, studio, 0, -13, -1.5]], []],
    east: [
      [
        [12, studio, 22, 6.5, 20.5],
        [14, studio, 37, 23.5, 35.5],
        [16, classroom, 58, 38.5, 54],
      ],
      [
        [13, studio, 3, 1.5],
        [15, studio, 19, 4.5, 17.5],
        [17, classroom, 41, 20.5, 38],
        [19, studio, 58, 42.5, 56],
      ],
    ],
    pairedPlates: [12, 14, 15, 17, 19],
    areas: { 西6624: 285.63, 6610: 77.52, 6611: 56.44, 6613: 58.14 },
  },
  // IMG_2182 00:39–01:30. The paired doors on the left are labelled
  // 6710, 6712 and 6714, one bay earlier than on the evacuation drawing.
  // At 00:54 an unlabelled door precedes the recessed 6710 door. The
  // flush door beyond the wall display at 01:03 also carries 6710.
  7: {
    east: [
      [
        [10, studio, 21, 8.5, 19.5, 6.5],
        [12, studio, 42, 22.5, 38],
        [14, studio, 58, 43.5, 48],
      ],
      [
        [13, "实验中心办公室", 0, -6.5],
        [15, studio, 20, 4.5, 18.5],
        [17, studio, 42, 21.5, 40.5],
        [19, studio, 58, 43.5],
      ],
    ],
    pairedPlates: [10, 12, 14, 15, 17],
    areas: { 6714: 58.16, 6717: 77.52, 6719: 58.14 },
  },
  // IMG_2183, 00:44–01:33.5. Use the plates in walking order on each side.
  // Partition widths are estimated from the plan, including the two end bays.
  8: {
    east: [
      [
        [12, studio, 24, 6.5, 22.5],
        [16, studio, 40, 25.5, 38.5],
        [18, studio, 58, 41.5, 56],
      ],
      [
        [13, studio, 3, -6.5, 1.5],
        [17, studio, 22, 4.5, 20.5],
        [19, studio, 40, 28, 38.5],
        [21, studio, 58, 41.5, 56],
      ],
    ],
    pairedPlates: [12, 13, 16, 17, 18, 19, 21],
    areas: { 6813: 58.14, 6817: 77.52, 6819: 58.14, 6821: 58.14 },
  },
};
// Only transcribed plates supersede the room use on the evacuation plan.
// Keep public ids stable for favorites, route endpoints and admin settings.
const plates = {
  西6301: ["办公室", "03:11.53"],
  西6303: ["办公室", "03:09.60"],
  西6308: ["党员活动室", "02:23"],
  6312: [classroom, "01:01.50"],
  6314: ["教师办公室", "01:11"],
  6315: ["教师办公室", "00:50.50"],
  6319: [classroom, "01:20.50、01:27"],
  西6304: ["教师办公室", "02:39.42"],
  西6305: ["教师办公室", "03:00.40"],
  西6307: ["教师办公室", "02:51.40"],
  西6311: ["教师办公室", "02:35.90"],
  西6402: ["学术研讨室", "03:12.28"],
  西6403: ["教授办公室", "03:15.50"],
  西6405: ["教授办公室", "03:11"],
  西6406: ["教授办公室", "02:57.50"],
  西6407: ["学术研讨室", "02:59.50"],
  西6410: ["教授办公室", "02:46.50"],
  6411: [classroom, "00:49.76"],
  6412: [classroom, "01:09"],
  6413: [classroom, "00:59.25"],
  6415: [classroom, "01:01.89、01:10.46"],
  6416: ["通用机房", "01:32.50、01:43"],
  6417: ["设备维修间", "01:15.50"],
  西6404: ["教师办公室", "03:04.10"],
  西6408: ["学术研讨室", "02:54.80"],
  西6411: ["航空职业教育研究院", "02:33.11"],
  西6502: ["档案室", "02:54.66"],
  西6501: ["调研办公室", "03:10"],
  西6503: ["教授办公室", "02:52"],
  西6507: ["工会活动室", "02:39"],
  西6509: ["工会活动室", "02:24"],
  西6510: ["设备库房", "02:09.50"],
  6511: ["智慧教室", "00:46"],
  6512: [classroom, "01:01、01:11"],
  6513: [classroom, "00:49、00:56"],
  6514: [classroom, "01:13.50"],
  6515: [classroom, "01:02"],
  6516: [classroom, "01:35"],
  6517: [classroom, "01:19"],
  6519: [classroom, "01:26、01:33"],
  西6504: ["档案室", "02:42.10"],
  6616: ["工程软件研发中心", "01:45.00"],
  6617: ["智慧教室", "01:28.60"],
  6311: ["教师办公室", "00:21"],
  6313: ["教师办公室", "00:37"],
  6317: ["教师办公室", "01:13"],
  6316: ["多功能报告厅", "01:33"],
  西6306: ["教师办公室", "02:33"],
  西6309: ["教师办公室", "02:37"],
  西6302: ["会议室", "02:45、02:57"],
  6414: ["服务器房", "01:14"],
  6419: ["通用机房", "01:41"],
  西6414: ["设备库房", "02:29"],
  西6412: ["教授办公室", "02:37"],
  西6409: ["学术研讨室", "02:53"],
  西6401: ["教授办公室", "03:22"],
  西6506: ["教师休息室（男）", "02:37"],
  西6508: ["教师休息室（女）", "02:25"],
  西6505: ["教授办公室", "02:49"],
  6610: [studio, "00:52"],
  6611: [studio, "01:01"],
  6612: [studio, "01:26"],
  6613: [studio, "01:11"],
  6615: [studio, "01:15.50、01:24.50"],
  6619: [studio, "01:50.50、01:58.50"],
  6614: [studio, "01:40"],
  西6624: ["阶梯教室", "02:47"],
  6811: [studio, "00:41"],
  6812: [studio, "00:57.50、01:05.50"],
  6813: ["信息安全工作室", "00:44、00:51"],
  6817: [studio, "00:55.80、01:03"],
  6816: [studio, "01:09、01:19"],
  6818: [studio, "01:20.50、01:33.50"],
  6819: [studio, "01:13、01:23"],
  6821: [studio, "01:25、01:32"],
};
const rect = (x1, z1, x2, z2) => ({
  x: (x1 + x2) / 2,
  z: (z1 + z2) / 2,
  width: x2 - x1,
  depth: z2 - z1,
});
const sourceFiles = [
  ,
  ,
  ,
  "IMG_2176、IMG_2177",
  "IMG_2178",
  "IMG_2179",
  "IMG_2181",
  "IMG_2182",
  "IMG_2183",
];
export function upperFloor(n) {
  const plan = plans[n],
    back = n >= 7 ? -4.5 : -9.7;
  const rooms = [],
    nodes = [],
    edges = [],
    startPoints = [],
    furniture = [];
  const corridors = [rect(-8, back, 0, 9.2), rect(0, 5.8, 64, 9.2)];
  const facilities = [
    {
      ...rect(-16, -2.5, -8, 2.5),
      id: "central-stair",
      name: "中部楼梯",
      label: "中部楼梯 · 2–8F",
      kind: "stairs",
      axis: "x",
      zone: "link",
    },
    ...[-1.9, 2].map((z, i) => ({
      x: 2.5,
      z,
      width: 5,
      depth: 3.4,
      id: "lift-" + (i ? "b" : "a"),
      name: "电梯",
      kind: "lift",
      zone: "link",
    })),
    {
      ...rect(58, -2.2, 64, 5.8),
      id: "east-stair",
      kind: "stairs",
      name: "东端楼梯",
      label: "楼梯（不可通行）",
      navigationDisabled: true,
      disabledReason: "东端楼梯不通行",
      zone: "east",
    },
  ];
  if (n <= 5) {
    corridors.push(
      rect(-68, -9.7, -8, -6.3),
      rect(-60.5, -17, -56, -9.7),
      rect(-64, -19.5, -56, -17),
    );
    facilities.push({
      ...rect(-68, -15.5, -60.5, -10.5),
      id: "west-stair",
      name: "西端楼梯",
      label: n === 5 ? "西区楼梯 · 仅下行" : "西区楼梯 · 1–5F",
      kind: "stairs",
      axis: "x",
      zone: "west",
    });
  }
  if (n === 6) {
    corridors.push(rect(-18, -9.7, -8, -6.3));
    furniture.push({
      id: "shelf",
      name: "置物架",
      kind: "shelf",
      x: -10,
      z: -9.51,
      width: 2,
      depth: 0.35,
    });
  }
  if (n === 3 || n === 8) {
    const [x, z] = n === 3 ? [-1.96, -8.37] : [-4.24, -3.19];
    furniture.push({
      id: "lobby-table",
      name: "休息区",
      kind: "tea",
      x,
      z,
      width: 2.45,
      depth: 2.29,
    });
  }
  if (n === 7)
    furniture.push({
      id: "plant",
      name: "绿植",
      kind: "shelf",
      x: -5.75,
      z: -4.14,
      width: 1.14,
      depth: 0.58,
    });
  if (n === 6 || n === 7)
    furniture.push({
      id: "tea",
      name: "休息区",
      kind: "tea",
      x: n === 6 ? -2 : -2.6,
      z: n === 6 ? -5.6 : -3.2,
      width: n === 6 ? 3.1 : 3.6,
      depth: 2.1,
    });
  const source =
    n === 7
      ? "双理楼七层实拍门牌 · IMG_2182 00:39–01:30"
      : "双理楼" + n + "层疏散图及门牌 · " + sourceFiles[n];
  const building = {
    id: "shuangli-" + n + "f",
    floor: n,
    floorLabel: n + "F",
    name: "双理楼",
    subtitle: n + "F · " + (n < 7 ? "东西区" : "东区"),
    units: "按平面图比例重绘，尺寸未实测",
    status: source,
    isDemo: false,
    bounds: {
      minX: n <= 5 ? -70 : n === 6 ? -56 : -18,
      maxX: 66,
      minZ: n <= 5 ? -26 : n === 6 ? -20 : -7,
      maxZ: 20,
    },
    labels: [
      { id: "hall-label", text: n + "楼电梯厅", kind: "bridge", x: -4, z: 3.8 },
      { id: "east-locked-label", text: "东梯关闭", x: 61, z: 5, kind: "landmark" },
    ],
    zones: [
      ...(n <= 6
        ? [{ id: "west", name: "西区", color: "#d8e4d1", x: n === 6 ? -32 : -37, z: -21 }]
        : []),
      { id: "east", name: "东区", color: "#c6ded7", x: 30, z: -5 },
    ],
    corridors,
    furniture,
    blockedDoors: [
      {
        id: "east-stair-locked",
        x: 61,
        z: 5.8,
        length: 6,
        orientation: "horizontal",
        locked: true,
      },
    ],
  };
  function node(id, x, z, name, zone = "link", kind) {
    const v = { id, x, z, name, zone, ...(kind ? { kind } : {}) };
    nodes.push(v);
    if (kind) startPoints.push(v);
    return id;
  }
  const chain = (...ids) => ids.slice(1).forEach((id, i) => edges.push([ids[i], id]));
  node("hall-center", -4, 0, n + "楼门厅", "link", "junction");
  node("central-stair-start", -6.25, 0, "中部楼梯平台", "link", "stairs");
  node("lift-start", -2, 0, "电梯厅", "link", "lift");
  chain("central-stair-start", "hall-center", "lift-start");
  node("hall-east", -4, 7.5, "东区连接口", "link", "junction");
  node("east-mid", 28, 7.5, "东区走廊中段", "east", "junction");
  node("east-end", 55, 7.5, "东区走廊尽头", "east", "junction");
  node("east-stair-start", 63, 7.5, "东端楼梯门外平台", "east");
  nodes.at(-1).navigationDisabled = true;
  node("platform-approach", -4, 5.1, "楼梯旁走廊");
  chain("hall-center", "platform-approach", "hall-east");
  if (n <= 6) {
    node("hall-west", -4, -8, "西区连接口", "link", "junction");
    chain("hall-center", "hall-west");
  }
  if (n <= 5) {
    node("west-landing", -58, -8, "西端楼梯前厅", "west", "junction");
    node("west-stair-start", -59, -12.8, "西区楼梯口", "west", "stairs");
    node("west-wc-turn", -58, -12.8, "西端平台", "west");
    node("west-wc", -58, -18, "西端卫生间前", "west");
    chain("west-landing", "west-wc-turn", "west-wc");
    chain("west-wc-turn", "west-stair-start");
  }
  const eastLine = nodes.filter((v) => v.z === 7.5);
  const westLine = nodes.filter((v) => v.z === -8);
  function approach(id, x, zone, z) {
    const line = zone === "east" ? eastLine : westLine;
    const existing = line.find((v) => v.x === x);
    if (existing) return existing.id;
    // Keep the existing route node at the former second opening of 西6502.
    const anchor = id === "西6504" ? "西6502-2-approach" : id + "-approach";
    node(anchor, x, z, id + "前走廊", zone);
    line.push(nodes.at(-1));
    return nodes.at(-1).id;
  }
  function add(id, name, zone, box, door, others = []) {
    const wc = id.startsWith("wc-");
    const plate = plates[id];
    if (plate) name = plate[0];
    const code = wc
      ? (zone === "east" ? "东" : "西") + (id.endsWith("women") ? "女厕" : "男厕")
      : (zone === "east" ? "东" : id.startsWith("西") ? "" : "西") + id;
    rooms.push({
      id,
      code,
      name,
      originalCode: id,
      zone,
      zoneName: zone === "west" ? "西区" : "东区",
      floor: n,
      ...box,
      ...door,
      ...(others.length ? { otherDoors: others } : {}),
      ...(plan.areas[id] ? { area: plan.areas[id] } : {}),
      tags: [
        wc
          ? "公共设施"
          : /教室|工作室|机房|报告厅/.test(name)
            ? "教学空间"
            : "办公与服务",
      ],
      verified: !!plate || (n === 7 && !wc),
      source: plate
        ? "双理楼现场门牌 · " + (n === 3 ? "IMG_2175" : sourceFiles[n]) + " " + plate[1]
        : source,
    });
  }
  for (const zone of ["west", "east"]) {
    const west = zone === "west",
      z = west ? -8 : 7.5;
    plan[zone]?.forEach((row, i) => {
      let left = west ? (n === 6 ? -18 : i ? -68 : -56) : i ? -8 : 5;
      for (const [suffix, name, right, ...doors] of row) {
        const id =
          (west && n !== 6 ? "西" : "") + "6" + n + String(suffix).padStart(2, "0");
        const wall = z + (i ? 1.7 : -1.7);
        const openings = doors.map((x, j) => {
          const key = j ? id + "-" + (j + 1) : id;
          return {
            id: key,
            ...(j === 1 && plan.pairedPlates?.includes(suffix) ? { marked: true } : {}),
            doorSide: i ? "north" : "south",
            doorX: x,
            doorZ: wall,
            anchor: approach(key, x, zone, z),
          };
        });
        add(
          id,
          name,
          zone,
          rect(left, i ? wall : wall - 8, right, i ? wall + 8 : wall),
          openings[0],
          openings.slice(1),
        );
        left = right;
      }
    });
  }
  add(
    "6" + n + "11",
    n === 3 ? office : n <= 5 ? classroom : studio,
    "east",
    rect(-16, 2.5, -8, 17.2),
    { doorX: -8, doorZ: 5.1, doorSide: "east", anchor: "platform-approach" },
  );
  if (n === 6)
    add("西6624", "阶梯教室", "west", rect(-53, -17.7, -18, 1.7), {
      doorX: -18,
      doorZ: -8,
      doorSide: "east",
      anchor: approach("西6624", -16, "west", -8),
    });
  if (n <= 5) {
    node("west-wc-men", -60, -18, "西男厕前", "west");
    chain("west-wc", "west-wc-men");
    add("wc-men", "男卫生间", "west", rect(-64, -24.5, -59, -19.5), {
      doorX: -60,
      doorZ: -19.5,
      doorSide: "south",
      anchor: "west-wc-men",
    });
    add("wc-women", "女卫生间", "west", rect(-59, -24.5, -56, -19.5), {
      doorX: -57.6,
      doorZ: -19.5,
      doorSide: "south",
      anchor: "west-wc",
    });
  }
  for (const [id, name, x, left, right] of [
    ["wc-east-men", "男卫生间", 59.5, 58, 61],
    ["wc-east-women", "女卫生间", 62.5, 61, 64],
  ])
    add(id, name, "east", rect(left, 9.2, right, 17.2), {
      doorX: x,
      doorZ: 9.2,
      doorSide: "north",
      anchor: approach(id, x, "east", 7.5),
    });
  for (const line of [westLine, eastLine])
    chain(...line.sort((a, b) => a.x - b.x).map((v) => v.id));
  verifyWashroomSigns(rooms);
  const numberedRooms = rooms.filter((r) => !r.id.startsWith("wc-"));
  return {
    building,
    rooms,
    facilities,
    nodes,
    edges,
    startPoints,
    numberedRooms,
    defaultStartId: "lift-start",
    defaultRoomId: "6" + n + "11",
    accessPoints: [],
  };
}
