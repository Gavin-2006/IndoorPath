import { markLifts, carLetter } from "../data/liftCars.js";
import { gallery } from "../data/floors/atrium.js";
import { roomLabel } from "../services/roomLabel.js";
import { atlasLevels, floorStack } from "../data/atlasLevels.js";
import {
  detailRooms,
  detailView,
  positionDetailTags,
  roomHeight,
  selectedHeight,
} from "./detailRooms.js";
import {
  collegeWall,
  isCollegeHall,
  passageSlabs,
  routeTrace,
} from "../services/walkSpace.js";
import { roomOutline } from "../services/floorGeometry.js";
import { roomCallouts } from "../services/roomCallouts.js";
import {
  transportNode,
  equipment,
  stairStep,
  facingOf,
  bearings,
} from "../services/mapObjects.js";
import { curvedStairSections } from "../services/floorGeometry.js";

// Only pin placements here. Room names and uses come from the active publication.
const landmarkOffsets = {
  1: [
    ["西6102", -18, -32],
    ["6110", 10, -36],
    ["6107", -45, 32],
  ],
  2: [
    ["6207", 0, 35],
    ["6214", 8, -32],
    ["西6211", -14, -39],
  ],
  3: [
    ["6316", 14, 32],
    ["西6302", -10, -30],
    ["西6308", -15, -34],
  ],
  4: [
    ["西6414", -10, -33],
    ["6419", 14, 34],
    ["西6409", 14, 34],
    ["6416", 14, -34],
  ],
  5: [
    ["西6502", 0, -36],
    ["西6509", -30, 35],
    ["6516", 12, 35],
  ],
  6: [
    ["西6624", -17, -38],
    ["6610", -10, -31],
    ["6616", 8, 34],
  ],
  7: [
    ["6713", -32, 34],
    ["6714", 20, -35],
  ],
  8: [
    ["6813", -23, 37],
    ["6816", 20, -35],
  ],
};
const reportOutline = [
  [gallery.right + 1, 19],
  [gallery.right + 1, gallery.end + 15],
  [gallery.left - 1, gallery.end + 15],
];
// Orthographic axonometry. Keep world coordinates for rooms, steps, the
// surrounding site and the route. Only the distance between floors is in px.
const slabs = [
  [
    [-70, -18],
    [-66, -18],
    [-66, -26],
    [-55, -26],
    [-55, -19],
    [-7, -19],
    [-7, -13],
    [0, -13],
    [0, -4],
    [61, -4],
    [61, 19],
    [-7, 19],
    [-7, 28],
    [-23, 28],
    [-23, 4],
    [-55, 4],
    [-55, 6],
    [-70, 6],
  ],
  [
    [-70, -18],
    [-66, -18],
    [-66, -26],
    [-55, -26],
    [-55, -19],
    [1, -19],
    [1, -5],
    [73, -5],
    [73, 19],
    ...reportOutline,
    [gallery.left - 1, 4],
    [-70, 4],
  ],
  [
    [-70, -19],
    [1, -19],
    [1, -5],
    [70, -5],
    [70, 19],
    [-6, 19],
    [-6, 24],
    [-24, 24],
    [-24, 4],
    [-70, 4],
  ],
];
const trees = [
  [-72, 16],
  [-66, 18],
  [-62, 20],
  [-49, 14],
  [-43, 14],
  [-35, 17],
  [-29, 24],
  [-25, 35],
  [4, 32],
  [11, 30],
  [26, 30],
  [34, 29],
  [39, 29],
  [64, 28],
  [70, 25],
  [41, -13],
  [33, -11],
  [16, -16],
  [12, -12],
  [-40, -28],
  [-45, -27],
];
const sand = ["#f3dab4", "#efc998", "#f3dab4", "#de996d"],
  blue = ["#94b8d5", "#789dc2", "#c4d9e7"];
const ink = { west: "#9a4721", east: "#275985", wc: "#296052", active: "#b44326" };
const rect = (x, z, w, d) => [
  [x - w / 2, z - d / 2],
  [x + w / 2, z - d / 2],
  [x + w / 2, z + d / 2],
  [x - w / 2, z + d / 2],
];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const darker = (hex, amount) =>
  "rgb(" +
  [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * amount)).join(",") +
  ")";
// A native canvas may already be stretched to its new layout while the
// painted geometry is still in the original logical pixels.
export function hitDisplayedAtlas(targets, tap, rect, width, height) {
  if (!rect?.width || !rect.height) return;
  return hitAtlas(
    targets,
    ((tap.x - rect.left) * width) / rect.width,
    ((tap.y - rect.top) * height) / rect.height,
  );
}

export function hitAtlas(targets, x, y) {
  for (let i = targets.length - 1; i >= 0; i--) {
    const { polygon, action } = targets[i];
    let hit = false;
    for (let j = 0, k = polygon.length - 1; j < polygon.length; k = j++) {
      const [a, b] = polygon[k],
        [c, d] = polygon[j];
      if (b > y !== d > y && x < a + ((y - b) * (c - a)) / (d - b)) hit = !hit;
    }
    if (hit) return action;
  }
}

function visibleSegments({ mode, route, focusFloor }) {
  if (mode !== "route") return [];
  const segments = route.segments;
  const focused = segments.find((s) => s.floor === focusFloor);
  if (focused) return [focused];
  // A landing with no lateral walk belongs to the same flight. Keep the
  // first/last floors and changes of stair, with individual floors selectable.
  return segments.filter(
    (s, i) =>
      !i ||
      i === segments.length - 1 ||
      s.points.length > 1 ||
      route.transitions?.[i - 1]?.id !== route.transitions?.[i]?.id,
  );
}

function focusedWalk(state, segment) {
  if (!segment || segment.floor !== state.focusFloor) return null;
  const direction = segment.directions?.[state.focusLeg];
  return direction && direction.kind !== "transfer" ? direction : null;
}

export function fitAtlas(w, h, state) {
  const { mode, wing, floor, offset, rotation, zoom, selected } = state;
  const layout = floorStack(w, h, wing);
  const split = mode === "split",
    whole = mode === "whole",
    detail = mode === "detail",
    travel = mode === "route";

  const total = atlasLevels.length;
  const segments = visibleSegments(state);
  const multi = segments.length > 1;
  const walk = focusedWalk(state, segments[0]);
  const linePoints =
    state.focusStep === "transfer" && segments.length === 1
      ? segments[0].points.slice(-1)
      : walk
        ? segments[0].points.slice(walk.from, walk.to + 1)
        : segments.flatMap((s) => s.points);
  let angle = -0.55,
    pitch = 0.45,
    scale = Math.min((w - 23) / 164, h / 174),
    ox = 0,
    oz = 4;
  if (whole) {
    angle = -0.74;
    pitch = 0.56;
    scale = Math.min((w - 21) / 180, h / 122);
  }
  if (wing) {
    const west = wing === "west";
    angle = -0.21;
    pitch = west ? 0.46 : 0.53;
    ox = west ? -36 : 23;
    oz = west ? -8 : 10;
    scale = Math.min((w - 16) / (west ? 74 : 94), layout.step / 63);
  }
  if (mode === "floor") {
    angle = 0.88;
    pitch = 0.85;
    oz = floor === 2 ? 6 : 2;
    scale = Math.min((w - 32) / 104, (h - 26) / 111);
    if (state.numbers) {
      const C = Math.cos(angle + rotation),
        S = Math.sin(angle + rotation);
      const rooms = atlasLevels[floor - 1].rooms;
      const extent = Math.max(
        ...rooms.map((r) =>
          Math.abs(((r.labelX ?? r.x) - ox) * C - ((r.labelZ ?? r.z) - oz) * S),
        ),
      );
      scale = Math.min(scale, (w - (w < 365 ? 128 : 144)) / Math.max(80, 2 * extent + 2));
    }
    const level = atlasLevels[floor - 1];
    if (
      level.building.bounds &&
      !["shuangli-1f", "shuangli-2f"].includes(level.building.id)
    ) {
      const { minX, minZ, maxX, maxZ } = level.building.bounds;
      ox = (maxX + minX) / 2;
      oz = (maxZ + minZ) / 2;
      const a = angle + rotation,
        c = Math.abs(Math.cos(a)),
        s = Math.abs(Math.sin(a)),
        width = maxX - minX,
        depth = maxZ - minZ;
      scale = Math.min(
        (w - (state.numbers ? 98 : 36)) / (width * c + depth * s),
        (h - 55) / ((width * s + depth * c) * Math.sin(pitch) + 5),
      );
    }
  }
  if (detail) {
    angle = 1.5;
    pitch = 1.16;
    const group = detailRooms(atlasLevels[floor - 1].rooms, selected);
    ({ scale, ox, oz } = detailView(
      group,
      w,
      h,
      angle + rotation,
      clamp(pitch + (state.tilt || 0), 0.19, 1.28),
      zoom,
    ));
  }
  if (travel) {
    angle = multi ? -0.43 : -0.32;
    pitch = multi ? 0.67 : 0.92;
    const projected = linePoints.map((p) => ({
      x: p.x * Math.cos(angle) - p.z * Math.sin(angle),
      z: (p.x * Math.sin(angle) + p.z * Math.cos(angle)) * Math.sin(pitch),
    }));
    const extent = (key) => {
      const values = projected.map((p) => p[key]);
      return [Math.min(...values), Math.max(...values)];
    };
    const [x0, x1] = extent("x"),
      [z0, z1] = extent("z");
    const cx = (x0 + x1) * 0.5,
      cz = ((z0 + z1) * 0.5) / Math.sin(pitch);
    ox = cx * Math.cos(angle) + cz * Math.sin(angle);
    oz = cz * Math.cos(angle) - cx * Math.sin(angle);
    scale = Math.min(
      Math.max(65, w - 110) / (x1 - x0 + 7),
      Math.max(44, (multi ? h / segments.length : h) - 83) / (z1 - z0 + 5),
      multi ? w / 92 : state.focusStep ? 12 : 9.5,
    );
  }
  angle += rotation;
  scale *= zoom;
  pitch = clamp(pitch + (state.tilt || 0), 0.19, 1.28);
  const tilt = Math.asin(Math.sin(pitch) / (split ? Math.max(1, zoom) : 1));
  const gap = split
    ? layout.step
    : whole
      ? 5.6 * scale * Math.cos(tilt)
      : multi
        ? (0.48 * h) / (segments.length - 1)
        : Math.max(layout.step, scale * 98);
  const bottom = split
    ? layout.baseline + offset * gap
    : whole
      ? h / 2 + ((total - 1) * gap) / 2
      : multi
        ? 0.74 * h
        : h / 2 + ((travel ? segments[0].floor : floor) - 1) * gap;
  const pose = {
    angle,
    tilt,
    scale,
    ox,
    oz,
    center: w / 2 + state.panX,
    bottom: bottom + state.panY,
    gap,
    site: Number(whole || (split && !wing)),
    facade: Number(whole),
  };
  const shown = segments.map((s) => s.floor).sort((a, b) => a - b);
  for (const l of atlasLevels) {
    const n = l.building.floor;
    pose["layer" + n] = multi && shown.includes(n) ? shown.indexOf(n) : n - 1;
    pose["level" + n] = Number(
      split || whole || (travel ? segments.some((s) => s.floor === n) : floor === n),
    );
  }
  return pose;
}

// Keep the current pose as a valid starting point even when a user reverses
// direction midway. Floors always share a vertical axis, including on resize.
export function interpolateAtlas(from, to, t) {
  if (t >= 1) return to;
  if (t <= 0) return from;
  const orbit = t * t * (3 - 2 * t),
    dolly = 1 - (1 - t) ** 3;
  const next = {};
  for (const key of Object.keys(to)) {
    let delta = to[key] - from[key];
    if (key === "angle") delta = Math.atan2(Math.sin(delta), Math.cos(delta));
    const k = key === "angle" || key === "tilt" ? orbit : dolly;
    next[key] = from[key] + delta * k;
  }
  return next;
}

export function paintAtlas(ctx, w, h, state, pose = fitAtlas(w, h, state)) {
  const { mode, wing, floor, selected, route, moving, position } = state;
  const layout = floorStack(w, h, wing);
  const split = mode === "split",
    whole = mode === "whole",
    detail = mode === "detail",
    travel = mode === "route";
  const targets = [],
    tags = [],
    plates = [],
    marks = [];
  const total = atlasLevels.length;
  const multi = visibleSegments(state).length > 1;
  const { angle, tilt, scale, ox, oz, center, bottom, gap, site, facade } = pose;
  const C = Math.cos(angle),
    S = Math.sin(angle),
    T = Math.sin(tilt),
    V = Math.cos(tilt);
  const baseY = (n) => bottom - (pose["layer" + n] ?? n - 1) * gap;
  let baseline = bottom;
  const at = (x, z, y = 0) => [
    center + ((x - ox) * C - (z - oz) * S) * scale,
    baseline + (((x - ox) * S + (z - oz) * C) * T - y * V) * scale,
  ];
  const polygon = (points, fill, stroke, thickness = 0.75) => {
    ctx.beginPath();
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    if (fill) {
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = thickness;
      ctx.stroke();
    }
  };
  const disk = ([x, y], r, fill) => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
  };
  const shadow = (draw, blur = 9, dy = 6) => {
    ctx.save();
    ctx.shadowColor = "rgba(33,51,68,.2)";
    ctx.shadowBlur = blur;
    ctx.shadowOffsetY = dy;
    draw();
    ctx.restore();
  };
  const project = (path, y) => path.map(([x, z]) => at(x, z, y));
  function extrude(path, lo, hi, color, windows = false) {
    const top = project(path, hi);
    for (let i = 0; i < path.length; i++) {
      const j = (i + 1) % path.length;
      if (top[i][0] <= top[j][0]) continue;
      const [x, z] = path[i],
        [u, v] = path[j];
      const face = [top[i], top[j], at(u, v, lo), at(x, z, lo)];
      if (whole && !moving && windows)
        targets.push({ polygon: face, action: { split: true } });
      polygon(face, darker(color, x === u ? 0.74 : 0.84));
      if (windows) {
        const bays = Math.floor(Math.hypot(x - u, z - v) / 2.9);
        const corner = (t, y) => at(x + (u - x) * t, z + (v - z) * t, y);
        // Batch a row of windows into one paint instead of issuing a draw
        // per pane for every storey on every animation frame.
        ctx.beginPath();
        for (let k = 0; k < bays; k++) {
          const a = (k + 0.14) / bays,
            b = (k + 0.86) / bays;
          ctx.moveTo(...corner(a, hi - 0.72));
          ctx.lineTo(...corner(b, hi - 0.72));
          ctx.lineTo(...corner(b, lo + 0.5));
          ctx.lineTo(...corner(a, lo + 0.5));
          ctx.closePath();
        }
        ctx.fillStyle = x === u ? "#698194" : "#7e97a6";
        ctx.fill();
        if (!moving || facade > 0.77) {
          ctx.beginPath();
          for (let k = 0; k < bays; k++) {
            const mid = (k + 0.5) / bays;
            ctx.moveTo(...corner(mid, hi - 0.72));
            ctx.lineTo(...corner(mid, lo + 0.5));
          }
          ctx.strokeStyle = "#afc2ca";
          ctx.lineWidth = 0.5;
          ctx.stroke();
        }
      }
    }
    polygon(top, color, "#ffffff", Math.max(0.65, Math.min(1.55, scale * 0.32)));
    return top;
  }
  function tag(text, anchor, point, color, action, large = false) {
    const width = large
        ? Math.max(
            46,
            Math.ceil([...text].reduce((v, c) => v + (/[^ -~]/.test(c) ? 15 : 9), 18)),
          )
        : Math.max(48, text.length * 10 + 8),
      height = large ? 32 : 24;
    let x = clamp(
      point[0],
      width / 2 + (!wing && split && point[1] > h - 115 ? 59 : 4),
      w - width / 2 - 4,
    );
    let y = point[1];
    if (split && !large) {
      const overlap = () =>
        tags.some(
          (t) =>
            Math.abs(t.x - x) < (t.width + width) / 2 + 4 &&
            Math.abs(t.y - y) < (t.height + height) / 2 + 3,
        );
      if (overlap()) y -= 22;
      if (overlap() || y < height / 2) y = point[1] + 25;
      if (overlap()) return;
    }
    if (y < height / 2 || y > h - height / 2) return;
    if (travel && y > h - 161 && x + width / 2 > w - 62) x = w - 67 - width / 2;
    tags.push({ text, anchor, x, y, width, height, color, action, large });
  }
  ctx.clearRect(0, 0, w, h);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  if (site > 0.005 && baseline < h + 100 * scale) {
    ctx.globalAlpha = site;
    shadow(() => extrude(rect(0, 4, 160, 88), -4, -2, "#e6eadf"), 16, 12);
    const paths = [
      [-47, 9, 56, 5],
      [27, 24, 96, 5],
      [-13, 33, 10, 28],
      [-73, -7, 6, 53],
      [53, -9, 28, 4],
      [-39, -23, 57, 3],
      [69, 10, 6, 40],
    ];
    for (const path of paths) polygon(project(rect(...path), -1.8), "#fcfbf5");
    for (let i = 0; i < 5; i++)
      polygon(project(rect(-13, 45 - 1.7 * i, 9, 0.44), -1.65), "#b9bcb5");
    for (const [i, [x, z]] of trees.entries()) {
      const r = (2.4 + (i % 4) * 0.42) * scale;
      disk(at(x, z, -1.8), r * 1.03, "rgba(96,111,85,.20)");
      polygon([at(x, z, -1), at(x, z, 3)], null, "#918475", scale * 0.67);
      const t = at(x, z, 3.8);
      disk(t, r, "#8fa389");
      disk([t[0] + r * 0.28, t[1] - r * 0.21], r * 0.74, "#b3c3a5");
    }
  }
  for (const rawLevel of atlasLevels) {
    const n = rawLevel.building.floor;
    const level =
      state.closedLifts && rawLevel.building.id === "shuangli-" + n + "f"
        ? markLifts(rawLevel, state.closedLifts(n))
        : rawLevel;
    const segment = travel ? route.segments.find((s) => s.floor === n) : null;
    const alpha = pose["level" + n];
    if (alpha < 0.005) continue;
    ctx.globalAlpha = alpha;
    baseline = baseY(n);
    const extent = (Math.abs(S) * 85 + Math.abs(C) * 45) * scale * T + scale * 10;
    if (!travel && (baseline < -extent || baseline > h + extent)) continue;
    let shape = slabs[Math.min(n - 1, 2)];
    if (wing === "west") shape = rect(-35, -7.5, 70, 23);
    if (wing === "east")
      shape =
        n === 1
          ? [
              [-23, -4],
              [61, -4],
              [61, 19],
              [-7, 19],
              [-7, 28],
              [-23, 28],
            ]
          : n === 2
            ? [[gallery.left - 1, -5], [73, -5], [73, 19], ...reportOutline]
            : rect(24, 7, 84, 24);
    if (
      !wing &&
      level.building.bounds &&
      !["shuangli-1f", "shuangli-2f"].includes(level.building.id)
    ) {
      const { minX, minZ, maxX, maxZ } = level.building.bounds;
      shape = rect((maxX + minX) / 2, (maxZ + minZ) / 2, maxX - minX, maxZ - minZ);
      if (
        n >= 3 &&
        n <= 8 &&
        level.building.id === "shuangli-" + n + "f" &&
        !level.building.customLayout
      ) {
        shape = [
          ...(n <= 5
            ? [
                [-69, -17],
                [-65, -17],
                [-65, -25],
                [-55, -25],
                [-55, -19],
                [1, -19],
              ]
            : n === 6
              ? [
                  [-54, -19],
                  [1, -19],
                ]
              : [
                  [-17, -5],
                  [1, -5],
                ]),
          [1, -5],
          [6, -5],
          [6, -3],
          [65, -3],
          [65, 18],
          [-17, 18],
          [-17, 3],
          ...(n < 7 ? [[n === 6 ? -54 : -69, 3]] : []),
        ];
      }
    }
    // The shell contracts on the same axis as the slab. Never composite
    // a second, translucent floor over the rooms during the handoff.
    if (facade > 0.55) {
      const wall = 4 * facade;
      extrude(shape, -1.6, 0, "#eef1f2");
      const top = extrude(shape, 0, wall, "#f4f4f1", true);
      if (n === 1) {
        extrude(rect(-14, 29, 10, 4), -1, wall * 0.63, "#4b5c64");
        extrude(rect(-14, 30, 13, 8), wall * 0.65, wall * 0.98, "#c6aa85");
      }
      if (whole && !moving) targets.push({ polygon: top, action: { split: true } });
      if (n === total) {
        extrude(shape, wall, wall + 0.82, "#fbfbfb");
        for (const [x, z, b, d] of [
          ...(level.building.id === "shuangli-8f" ? [] : [[-40, -8, 52, 15]]),
          [33, 7, 57, 15],
          [-12, 3, 16, 17],
        ]) {
          polygon(project(rect(x, z, b, d), wall + 0.9), "#e5e9e9", "#cbd3d5");
          extrude(rect(x, z, b * 0.28, d * 0.52), wall + 0.9, wall + 3.3, "#fffef9");
          extrude(rect(x, z, b * 0.21, d * 0.33), wall + 3.4, wall + 3.8, "#c6d6db");
        }
      }
      continue;
    }
    const baseOpacity = ctx.globalAlpha;
    const slab = project(shape, 0);
    if (!moving) shadow(() => polygon(slab, "#e6e6e3"));
    const reveal = 1 - facade;
    extrude(shape, -1.55, 0, "#fffef9");
    const floorAction = { floor: n };
    for (const c of passageSlabs(level)) {
      if (!wing) polygon(project(rect(c.x, c.z, c.width, c.depth), 0), "#e9e7df");
    }
    if (split) targets.push({ polygon: slab, action: floorAction });
    const rooms = level.rooms.filter((r) => !wing || r.zone === wing);
    const depth = (r) => r.x * S + r.z * C;
    const anchor = (r) =>
      at(
        r.labelX ?? r.x,
        r.labelZ ?? r.z,
        r.id === selected?.id && n === selected?.floor ? selectedHeight : roomHeight,
      );
    for (const r of rooms.slice().sort((a, b) => depth(a) - depth(b))) {
      const index = level.rooms.indexOf(r);
      const chosen = r.id === selected?.id && n === selected.floor;
      const palette = r.zone === "west" ? sand : blue;
      const color = chosen
        ? "#ee8058"
        : r.id.startsWith("wc")
          ? "#92c5b0"
          : palette[index % palette.length];
      const outline = roomOutline(r).map((p) => [p.x, p.z]);
      if (travel && !chosen) ctx.globalAlpha = baseOpacity * 0.48;
      const roof = extrude(
        outline,
        0,
        reveal * (chosen ? selectedHeight : travel ? 1.62 : roomHeight),
        color,
      );
      ctx.globalAlpha = baseOpacity;
      if (mode === "floor" && !moving && !level.illustrative) {
        for (const d of [r, ...(r.otherDoors || [])]) {
          const side = ["east", "west"].includes(d.doorSide);
          const x = d.doorX + (side ? (d.doorSide === "east" ? 0.2 : -0.2) : 0);
          const z = d.doorZ + (side ? 0 : d.doorSide === "south" ? 0.2 : -0.2);
          polygon(
            project(rect(x, z, side ? 0.45 : 1.18, side ? 1.18 : 0.45), 0.16),
            chosen ? "#ae472a" : "#8a7762",
          );
        }
      }
      if (!moving)
        targets.push({
          polygon: roof,
          action: split && !wing ? floorAction : { floor: n, room: r.id },
        });
    }
    if (!wing && isCollegeHall(level.building, level.facilities)) {
      const { x, z, width } = collegeWall;
      extrude(rect(x, z, width, 0.5), 0, 1.75 * reveal, "#34558e");
    }
    const closures = [];
    for (const f of level.facilities) {
      if (wing && (f.x < 0 ? "west" : "east") !== wing) continue;
      const lift = f.kind === "lift",
        exit = f.kind === "exit",
        y = reveal * (lift ? 4 : exit ? 0.5 : 1.2);
      const cap = extrude(
        rect(f.x, f.z, f.width, f.depth),
        0,
        y,
        f.liftClosed ? "#b43f27" : lift ? "#687987" : exit ? "#539486" : "#dddcd5",
      );
      if (!moving && mode === "floor" && !level.illustrative) {
        const node = transportNode(level, f);
        const action = f.liftClosed
          ? { blocked: f.label }
          : f.navigationDisabled
            ? { blocked: f.disabledReason }
            : node
              ? { floor: n, point: node.id }
              : null;
        if (action) targets.push({ polygon: cap, action });
        if (f.navigationDisabled || f.liftClosed)
          closures.push({ point: at(f.x, f.z, y), action });
      }
      if (lift || exit) {
        const i = bearings.indexOf(facingOf(f));
        polygon([cap[i], cap[(i + 1) % 4]], null, "#fff", 1.6);
      } else if (f.curve) {
        for (const { left, right } of curvedStairSections(f))
          polygon([at(left.x, left.z, y), at(right.x, right.z, y)], null, "#817d70", 0.8);
      } else {
        for (let i = 0; i < 7; i++) {
          const step = stairStep(f, i, 7);
          extrude(
            rect(step.x, step.z, step.width, step.depth),
            y,
            y + reveal * (i + 1) * 0.22,
            i === 6 ? "#99988e" : "#cfcdc2",
          );
        }
      }
    }
    for (const item of level.building.furniture || []) {
      if (wing && (item.x < 0 ? "west" : "east") !== wing) continue;
      extrude(
        rect(item.x, item.z, item.width, item.depth),
        0,
        (item.height || 1.3) * reveal,
        item.kind === "table" ? "#bda383" : item.kind === "bin" ? "#477767" : "#4f92a8",
      );
    }
    if (moving) continue;
    if (split && !wing) {
      const pt = at(46, 17, roomHeight);
      tag(
        n + "F",
        pt,
        [pt[0] + 36, pt[1] + 36],
        n === state.anchor ? ink.active : "#345d83",
        floorAction,
        true,
      );
      const available = rooms
        .filter(
          (r) => !r.id.startsWith("wc") && anchor(r)[0] >= 7 && anchor(r)[0] <= w - 7,
        )
        .sort((a, b) => anchor(a)[0] - anchor(b)[0]);
      const chosen = [];
      for (const f of [0.17, 0.36, 0.58, 0.81]) {
        // The auditorium projects near the lobby. Put its tag above the slab.
        const featured =
          f === 0.58 && Math.abs(angle + 0.55) < 0.24
            ? available.find((q) => q.name === "报告厅")
            : null;
        const r =
          featured ??
          available
            .filter((q) => q.zone === (f < 0.5 ? "west" : "east"))
            .sort(
              (a, b) => Math.abs(anchor(a)[0] - w * f) - Math.abs(anchor(b)[0] - w * f),
            )
            .find((q) =>
              chosen.every((other) => Math.abs(anchor(q)[0] - anchor(other)[0]) > 66),
            );
        if (!r || anchor(r)[1] < 20 || anchor(r)[1] > h - 2) continue;
        chosen.push(r);
        const pin = anchor(r);
        tag(
          r.code,
          pin,
          [
            pin[0],
            Math.max(14, pin[1] - (featured ? Math.min(82, layout.step * 0.58) : 36)),
          ],
          ink[r.zone],
          { floor: n, room: r.id },
        );
      }
    }
    if (mode === "floor") {
      if (position?.floor === n && (state.numbers || state.zoom > 1.28)) {
        const pin = at(position.x, position.z, 1.4);
        disk(pin, 6.5, "#fff");
        disk(pin, 4.5, ink.wc);
      }
      if (state.picking) {
        for (const spot of level.startPoints) {
          if (spot.navigationDisabled) continue;
          const [x, y] = at(spot.x, spot.z, 0.8);
          disk([x, y], 5.5, "#fff");
          disk([x, y], 3.7, ink.wc);
          targets.push({
            polygon: rect(x, y, 17, 17),
            action: { floor: n, point: spot.id },
          });
        }
      }
      for (const {
        point: [x, y],
        action,
      } of closures) {
        disk([x, y], 6.8, "#fff");
        disk([x, y], 5.3, "#ab4634");
        polygon(
          [
            [x - 2.8, y],
            [x + 2.8, y],
          ],
          null,
          "#fff",
          1.6,
        );
        targets.push({ polygon: rect(x, y, 19, 19), action });
      }
      // Use named landmarks at the overview scale. Keep both sides of the
      // corridor available when zooming and in the separate doorplate layer.
      if (!state.numbers && state.zoom <= 1.28) {
        function landmark(text, p, dx, dy, action, color) {
          if (p[0] < 0 || p[0] > w || p[1] < 0 || p[1] > h) return;
          const width = Math.max(
              46,
              [...text].reduce((sum, c) => sum + (/[^ -~]/.test(c) ? 13 : 8), 18),
            ),
            height = 29;
          for (const [x0, y0] of [
            [dx, dy],
            [dx, -dy],
            [-dx, dy],
            [-dx, -dy],
            [0, dy * 1.85],
            [0, -dy * 1.85],
            [58, 0],
            [-58, 0],
          ]) {
            const x = clamp(p[0] + x0, width / 2 + 5, w - width / 2 - 5);
            const y = clamp(p[1] + y0, height / 2 + 4, h - height / 2 - 4);
            if (Math.abs(x - p[0]) < width / 2 + 3 && Math.abs(y - p[1]) < height / 2 + 6)
              continue;
            if (
              tags.some(
                (t) =>
                  Math.abs(t.x - x) < (width + t.width) / 2 + 6 &&
                  Math.abs(t.y - y) < height + 5,
              )
            )
              continue;
            tags.push({
              x,
              y,
              width,
              height,
              text,
              anchor: p,
              color: color || "#707773",
              action,
              large: !!color,
              landmark: true,
            });
            return;
          }
        }
        if (position?.floor === n)
          landmark(
            state.picking ? "选中位置" : "我在这里",
            at(position.x, position.z, 2),
            0,
            -38,
            { floor: n, point: position.id },
            ink.wc,
          );
        if (selected?.floor === n && position?.roomId !== selected.id)
          landmark(
            selected.code,
            anchor(selected),
            0,
            -38,
            { floor: n, room: selected.id },
            ink.active,
          );
        if (n === 1 && position?.id !== "main-entry")
          landmark(
            "主入口",
            at(-13, 26),
            -10,
            -39,
            { floor: n, point: "main-entry" },
            ink.wc,
          );
        if (!level.illustrative) {
          const linked = new Set();
          for (const f of level.facilities) {
            if (f.navigationDisabled) continue;
            if (f.kind === "stairs" && f.id === "west-stair") {
              const node = transportNode(level, f);
              if (node && position?.id !== node.id)
                landmark(
                  n === 5 ? "西梯 · 仅下行" : "西梯 · 1–5F",
                  at(f.x, f.z, 2),
                  -24,
                  -36,
                  { floor: n, point: node.id },
                );
              continue;
            }
            if (f.kind !== "lift") continue;
            const point = transportNode(level, f)?.id;
            if (
              !carLetter(f.id) &&
              point &&
              (linked.has(point) || position?.id === point)
            )
              continue;
            if (point) linked.add(point);
            landmark(
              (f.label || f.name || "电梯").slice(0, 10),
              at(f.x, f.z, 4),
              43,
              f.id === "lift-b" ? 39 : -39,
              f.liftClosed ? { blocked: f.label } : point ? { floor: n, point } : null,
              f.liftClosed ? "#b43f27" : undefined,
            );
          }
        }
        const features = level.illustrative
          ? rooms
              .filter((_, i) => i % Math.ceil(rooms.length / 5) === 0)
              .map((r) => [r.id, r.z > r.doorZ ? -50 : 42, r.z > r.doorZ ? 34 : -34])
          : level.building.id === "shuangli-" + n + "f"
            ? landmarkOffsets[n] || []
            : [];
        for (const [id, dx, dy] of features) {
          const r = rooms.find((r) => r.id === id);
          if (!r || r.id === selected?.id || r.id === position?.roomId) continue;
          const name = roomLabel(r).replace(/^小型综合报告厅$/, "小型报告厅");
          const text =
            !name || name.length > 10 || r.purposeUncertain
              ? r.code
              : n >= 3 && (name === "教室" || name === "工作室")
                ? r.code + " " + name
                : name;
          landmark(text, anchor(r), dx, dy, { floor: n, room: id });
        }
        const toilet = rooms.find((r) => r.id === "wc-east-men");
        if (toilet && toilet.id !== selected?.id)
          landmark(
            "卫生间",
            anchor(toilet),
            -35,
            36,
            state.picking
              ? { floor: n, room: toilet.id }
              : { floor: n, search: "卫生间" },
          );
      }
    }
    if ((split && wing) || (mode === "floor" && (state.numbers || state.zoom > 1.28))) {
      const top = wing ? baseline - layout.step * 0.5 : 0;
      const labels = roomCallouts(
        rooms,
        (p) => {
          const [x, y] = at(p.x, p.z, roomHeight);
          return { x, y: y - top };
        },
        w,
        wing ? layout.step - 5 : h,
        selected?.id ?? (position?.floor === n ? position.roomId : undefined),
        !!wing,
      );
      for (const label of labels) plates.push({ ...label, top, floor: n });
      if (wing)
        tag(
          n + "F",
          [w - 42, baseline + 22],
          [w - 34, baseline + 46],
          "#345d83",
          floorAction,
          true,
        );
    }
    if (detail) {
      for (const r of detailRooms(rooms, selected)) {
        const p = anchor(r);
        if (p[0] < 0 || p[0] > w || p[1] < 0 || p[1] > h) continue;
        const active = r.id === selected.id;
        tag(
          r.code,
          p,
          [p[0], clamp(p[1] - 36, 20, h - 20)],
          active ? ink.active : "#34332f",
          { floor: n, room: r.id },
          active,
        );
      }
      positionDetailTags(tags, w, h);
    }
    if (!level.illustrative && mode === "floor" && !moving) {
      const items = [
        ...level.facilities.filter(
          (f) =>
            f.kind === "exit" ||
            ((f.facing || carLetter(f.id)) &&
              (f.kind !== "lift" || state.numbers || state.zoom > 1.28)),
        ),
        ...equipment(level),
      ];
      // Keep labels off the physical objects, especially small flights of stairs.
      const keepClear = [...level.facilities, ...equipment(level)].map((f) => {
        const [x, y] = at(f.x, f.z, f.kind === "lift" ? 4 : f.height || 2);
        return {
          x,
          y,
          width: (Math.abs(f.width * C) + Math.abs(f.depth * S)) * scale,
          height: (Math.abs(f.width * S) + Math.abs(f.depth * C)) * scale * T,
        };
      });
      for (const f of items) {
        const a = at(f.x, f.z, f.kind === "lift" ? 4 : f.height || 2);
        if (a[0] < 0 || a[0] > w || a[1] < 0 || a[1] > h) continue;
        const name = (carLetter(f.id) && f.label) || f.name || "公共设施";
        const text = name.length > 9 ? name.slice(0, 8) + "…" : name;
        const node = transportNode(level, f);
        const action = f.liftClosed
          ? { blocked: f.label }
          : f.navigationDisabled
            ? { blocked: f.disabledReason }
            : node
              ? { floor: n, point: node.id }
              : null;
        for (const [dx, dy] of [
          [44, -34],
          [-44, -34],
          [44, 36],
          [-44, 36],
          [0, 59],
          [0, -59],
          [86, 0],
          [-86, 0],
          [56, 66],
          [-56, 66],
          [56, -66],
          [-56, -66],
        ]) {
          const count = tags.length;
          tag(text, a, [a[0] + dx, a[1] + dy], f.liftClosed ? "#b43f27" : ink.wc, action);
          if (tags.length === count) continue;
          const t = tags.at(-1);
          t.width = Math.max(52, text.length * 12 + 14);
          t.x = clamp(t.x, t.width / 2 + 5, w - t.width / 2 - 5);
          const overlaps = (x, y, width, height) =>
            Math.abs(x - t.x) < (width + t.width) / 2 + 4 &&
            Math.abs(y - t.y) < (height + t.height) / 2 + 4;
          if (
            t.y > 14 &&
            t.y < h - 14 &&
            !keepClear.some((v) => overlaps(v.x, v.y, v.width, v.height)) &&
            !tags.slice(0, -1).some((v) => overlaps(v.x, v.y, v.width, v.height)) &&
            !plates.some((v) => overlaps(v.x, v.y + v.top, v.w, v.h))
          )
            break;
          tags.pop();
        }
      }
    }
    if (segment && visibleSegments(state).includes(segment)) {
      const path = routeTrace(segment.points);
      marks.push({
        n,
        segment,
        indices: path.indices,
        points: path.points.map((p) => at(p.x, p.z, 2.1)),
      });
    }
  }
  ctx.globalAlpha = 1;
  if (moving) return { targets: [], tags: [], plates: [], layout };
  if (whole) {
    baseline = baseY(1);
    const door = at(-13, 32, -2);
    tag("主入口", door, [door[0], door[1] + 35], ink.wc, { entry: true }, true);
  }
  if (travel) {
    marks.sort(
      (a, b) => route.segments.indexOf(a.segment) - route.segments.indexOf(b.segment),
    );
    function trace(path, color, dashed = false) {
      if (dashed) ctx.setLineDash([5, 5]);
      polygon(path, null, "#fff", dashed ? 5 : 8);
      polygon(path, null, color, dashed ? 2.5 : 4.5);
      ctx.setLineDash([]);
      if (!dashed) {
        for (let i = 1; i < path.length; i++) {
          const [a, b] = path[i - 1],
            [c, d] = path[i],
            length = Math.hypot(c - a, d - b);
          if (length < 19) continue;
          const u = (c - a) / length,
            v = (d - b) / length;
          for (
            let t = 0.5 / Math.ceil(length / 60);
            t < 1;
            t += 1 / Math.ceil(length / 60)
          ) {
            const x = a + (c - a) * t,
              y = b + (d - b) * t;
            polygon(
              [
                [x - 2 * u - 2 * v, y - 2 * v + 2 * u],
                [x + 1.6 * u, y + 1.6 * v],
                [x - 2 * u + 2 * v, y - 2 * v - 2 * u],
              ],
              null,
              "#fff",
              1.3,
            );
          }
        }
      }
      for (const p of [path[0], path[path.length - 1]]) {
        disk(p, 7, "#fff");
        disk(p, 4.8, color);
      }
    }
    if (state.focusStep === "transfer" && !multi) {
      const { points, segment } = marks[0];
      const transfer = route.transitions[route.segments.indexOf(segment)];
      if (transfer) {
        // The walk has ended. Show its approach in grey and keep the
        // departure floor until the visitor confirms the change of level.
        polygon(points, null, "#a7978d", 4);
        const door = points[points.length - 1];
        disk(door, 10, "#fff");
        disk(door, 7, ink.wc);
        tag(
          transfer.name,
          door,
          [door[0], clamp(door[1] - 42, 18, h - 18)],
          ink.wc,
          null,
          true,
        );
        return { targets, tags, plates, layout };
      }
    }
    const walk = focusedWalk(state, marks[0].segment);
    for (const m of marks) {
      if (walk) {
        if (walk.to > walk.from) {
          polygon(m.points, null, "#fff", 6);
          polygon(m.points, null, "#b9b2ac", 3.5);
        }
        m.points = m.points.slice(m.indices[walk.from], m.indices[walk.to] + 1);
      }
      trace(m.points, ink.active);
    }
    for (let i = 1; i < marks.length; i++) {
      const a = marks[i - 1],
        b = marks[i];
      const p = a.points.at(-1),
        q = b.points[0],
        side = p[0] > w / 2 ? w - 62 : 62;
      trace([p, [side, p[1]], [side, q[1]], q], "#886344", true);
      const name =
        route.transitions?.[route.segments.indexOf(a.segment)]?.name || "上下楼";
      const label =
        Math.abs(b.n - a.n) > 1 || marks.length > 2 ? name + " · " + b.n + "F" : name;
      tag(
        label,
        [side, (p[1] + q[1]) / 2],
        [side, (p[1] + q[1]) / 2],
        "#765239",
        null,
        true,
      );
    }
    const start = marks[0].points[0],
      end = marks[marks.length - 1].points.slice(-1)[0];
    const first = marks[0],
      last = marks[marks.length - 1];
    const index = route.segments.indexOf(first.segment);
    const connector =
      (route.transitions?.[index] || route.transitions?.[index - 1])?.name || "上下楼";
    const startTitle = walk
      ? walk.startName
      : first.segment === route.segments[0]
        ? state.focusStep
          ? (first.segment.points[0].name || "起点").split("（")[0]
          : first.n + "F · 起点"
        : connector;
    const endTitle = walk?.nextTurn
      ? walk.endName + " · " + walk.nextTurn
      : last.n === route.room.floor
        ? last.n + "F · " + route.room.code
        : connector;
    const sign = multi || start[1] >= end[1] ? 1 : -1;
    const labelY = (p, d) => clamp(p[1] + d * 38, 18, h - 18);
    if (start !== end)
      tag(startTitle, start, [start[0], labelY(start, sign)], ink.wc, null, true);
    tag(endTitle, end, [end[0], labelY(end, -sign)], ink.active, null, true);
    if (!multi && (walk || !state.focusFloor)) {
      // Give the start and end priority. Extra labels can move to the
      // other side of the path, or disappear if the screen is too small.
      function waypoint(text, anchor, color, preferred, horizontal = false) {
        const [x, y] = anchor;
        if (x < 3 || x > w - 3 || y < 3 || y > h - 3) return;
        const inward = horizontal ? 1 : x > w / 2 ? -1 : 1;
        const offsets = horizontal
          ? [
              [54, 0],
              [68, 26],
              [54, -28],
              [-54, 0],
            ]
          : [];
        for (const [dx, dy] of [
          ...offsets,
          [0, 44],
          [36, 56],
          [0, 80],
          [60, 50],
          [0, -44],
          [30, -58],
          [0, -78],
        ]) {
          const count = tags.length;
          tag(text, anchor, [x + dx * inward, y + preferred * dy], color, null);
          if (tags.length === count) continue;
          const marker = tags.at(-1);
          const overlaps = (px, py, dw, dh) =>
            Math.abs(marker.x - px) < (marker.width + dw) / 2 + 6 &&
            Math.abs(marker.y - py) < (marker.height + dh) / 2 + 6;
          if (
            !tags.slice(0, -1).some((t) => overlaps(t.x, t.y, t.width, t.height)) &&
            !first.points.some(([px, py]) => overlaps(px, py, 10, 10))
          )
            return;
          tags.pop();
        }
      }
      const directions = walk ? [walk] : first.segment.directions || [];
      for (const leg of directions) {
        if (!walk && leg.nextTurn)
          waypoint(leg.nextTurn, first.points[first.indices[leg.to]], ink.active, -1);
      }
      const markers = directions.flatMap((leg) => leg.markers || []);
      const priority = walk ? markers.slice().reverse() : [markers.at(-1), markers[0]];
      for (const m of new Set(priority.filter(Boolean))) {
        const anchor = at(m.x, m.z, 2.1);
        const zone = m.text.startsWith("西") ? "west" : "east";
        waypoint(
          m.text,
          anchor,
          ink[zone],
          m.z > first.segment.points[m.index].z ? 1 : -1,
          m.x !== first.segment.points[m.index].x,
        );
      }
    }
    if (position && position.floor === first.n && !multi) {
      const pin = at(position.x, position.z, 2.1);
      disk(pin, 8, "#fff");
      disk(pin, 5, ink.wc);
    }
  }
  return { targets, tags, plates, layout };
}
