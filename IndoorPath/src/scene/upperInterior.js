import { liftSign } from "./liftSign.js";
import {
  gallery,
  galleryAxis,
  windowAxis,
  gallerySlabs,
  galleryPosts,
} from "../data/floors/atrium.js";
import { teaSet } from "./furniture.js";
import { finish } from "./indoorMesh.js";
import { atriumPier } from "../services/roamFloors.js";
import { drawFlights } from "./stairwell.js";
import { digit } from "./verticalPassage.js";

const { metal, door, lit, glaze } = finish;
const ivory = 0xf5f4f1,
  silver = 0xbec0be,
  wood = 0x884421,
  base = 0.32;
function railing(parts, x1, z1, x2, z2, y = base) {
  const { rod } = parts;
  const n = Math.ceil(Math.hypot(x2 - x1, z2 - z1) / 0.304);
  for (let i = 0; i <= n; i++) {
    const x = x1 + ((x2 - x1) * i) / n,
      z = z1 + ((z2 - z1) * i) / n;
    rod([x, y, z], [x, y + 1, z], 0.016, 0x94908b, metal, 5);
  }
  rod([x1, y + 1, z1], [x2, y + 1, z2], 0.061, wood, door);
}

// 2F looks down through the opening to the entrance lobby.
function atrium(data, p) {
  const { slab, wall, box, panel, lamp, quad } = p;
  const {
    left,
    right,
    end,
    innerLeft: l,
    innerRight: r,
    edge,
    back,
    notchX,
    notchZ,
    studyWall,
    studyEnd,
  } = gallery;
  // The south wall is only a short walk from the handrail. The void
  // extends a little farther above the first turn to keep head clearance.
  for (const { x, z, width: w, depth: d } of gallerySlabs)
    slab(x - w / 2, z - d / 2, x + w / 2, z + d / 2, base, 0x948978, null);
  function roof(x1, z1, x2, z2) {
    quad(
      [x1, 3.98, z1],
      [x2, 3.98, z1],
      [x2, 3.98, z2],
      [x1, 3.98, z2],
      0xe4e3df,
      finish.ceiling,
    );
  }
  roof(left, studyWall, r, end);
  roof(studyEnd, 2.58, r, studyWall);
  roof(r, 9.2, right, end);
  wall("S", (studyEnd + r) / 2, 2.58, r - studyEnd);
  wall("E", studyEnd, (2.58 + studyWall) / 2, studyWall - 2.58);
  wall("S", (left + studyEnd) / 2, studyWall, studyEnd - left);
  wall("E", left, (studyWall + end) / 2, end - studyWall);
  wall("W", right, (9.2 + end) / 2, end - 9.2);
  wall("N", right / 2, 9.2, -right);
  wall("N", (left + right) / 2, end, right - left);
  panel(
    "E",
    studyEnd + 0.015,
    0.92,
    studyWall - 0.38,
    0.56,
    0.235,
    0x1cac64,
    lit,
    "escape",
  );
  panel("N", -13.96, 1.59, end - 0.036, 10.55, 1.53, ivory, 0, "motto");
  // IMG_2174 04:31. Recessed sill and narrow window frames.
  const windowZ = 10.58;
  panel("E", left + 0.034, 1.25, windowZ, 8.95, 2.36, ivory, glaze, "campus");
  for (let i = -4; i <= 4; i++)
    box(left + 0.064, 2.43, windowZ + i * 1.118, 0.085, 2.36, 0.037, 0x696961, metal);
  for (const y of [1.24, 3.2, 3.63])
    box(left + 0.057, y, windowZ, 0.091, 0.043, 9.03, 0x868883, metal);
  box(left + 0.08, 1.18, windowZ, 0.26, 0.095, 9.13, 0xbdb5a9);
  // Fascias are on the solid side of each railing, including the short return.
  const beam = (x1, z1, x2, z2) =>
    box((x1 + x2) / 2, 0.015, (z1 + z2) / 2, x2 - x1, 0.61, z2 - z1, ivory);
  beam(l, edge - 0.24, r, edge);
  beam(l - 0.24, edge, l, notchZ);
  beam(r, edge, r + 0.24, back);
  beam(l, notchZ, notchX, notchZ + 0.24);
  beam(notchX, back, notchX + 0.24, notchZ + 0.24);
  beam(notchX, back, r, back + 0.24);
  for (const { x, z, width, depth } of galleryPosts)
    box(x, 1.85, z, width, 4.26, depth, ivory);
  box(-12.62, 1.9, 8.625, 0.348, 0.255, 0.02, 0xad4937);
  box(-21.72, 1.78, end - 0.075, 1.72, 2.92, 0.1, 0x60361f, door);
  for (const s of [-1, 1]) {
    box(-21.72 + s * 0.41, 1.76, end - 0.14, 0.79, 2.8, 0.04, 0x80482b, door);
    box(-21.72 + s * 0.12, 1.6, end - 0.23, 0.039, 0.47, 0.07, silver, metal);
  }
  railing(p, l, edge, l, notchZ);
  railing(p, l, notchZ, notchX, notchZ);
  railing(p, notchX, notchZ, notchX, back);
  railing(p, notchX, back, r, back);
  railing(p, r, edge, r, back);
  railing(p, l, edge, -12.27, edge);
  railing(p, -9.73, edge, r, edge);
  // Chairs tucked under the platform tables, IMG_2174 04:32.
  for (const { x, z, kind } of data.building.furniture || []) {
    if (kind !== "table") continue;
    lamp(x, 6.95, 3.98, 0.56, 0.56, false);
    for (const side of [-1, 1]) {
      const cx = x + side * 0.72;
      box(cx, 0.8, z, 0.5, 0.067, 0.56, 0x81573b, door);
      for (const s of [-1, 1]) {
        const pz = z + s * 0.235;
        box(cx - side * 0.21, 0.555, pz, 0.045, 0.47, 0.045, 0x653f28, door);
        box(cx + side * 0.225, 0.849, pz, 0.045, 1.058, 0.045, 0x653f28, door);
      }
      for (let i = -4; i < 4; i++) {
        const rim = (j) => [cx + side * (0.249 - 0.009 * j * j), 1.278, z + j * 0.075];
        p.rod(rim(i), rim(i + 1), 0.045, 0x724329, door, 6);
      }
    }
  }
  for (const z of [7.7, 12.6, 15.55]) {
    lamp(windowAxis, z, 3.98, 0.5, 0.5, false);
    if (z > 9.2) lamp(galleryAxis, z, 3.98, 0.56, 0.56);
  }
  for (const x of [-18.3, -10.5]) lamp(x, 15.42, 3.98, 0.51, 0.51);
  box(-13.95, 3.81, (edge + end) / 2, 0.53, 0.34, end - edge, ivory);
  box((left + right) / 2, 3.83, back - 0.02, right - left, 0.3, 0.33, ivory);
  const tea = data.building.furniture.find((f) => f.kind === "tea");
  if (tea) teaSet(p, tea.x, base, tea.z, true);
}

function clerestory(p, x, z, dir, span) {
  const { box, panel } = p;
  box(x, 2.88, z + dir * 0.046, span, 0.89, 0.067, 0x646464, metal);
  panel(
    dir > 0 ? "S" : "N",
    x,
    2.48,
    z + dir * 0.084,
    span - 0.09,
    0.81,
    0xbcc4c2,
    glaze,
  );
  for (let u = -span / 2 + 0.14; u < span / 2; u += 0.145)
    box(x + u, 2.88, z + dir * 0.104, 0.026, 0.86, 0.03, 0x959389, metal);
  box(x, 2.88, z + dir * 0.117, span, 0.036, 0.03, silver, metal);
}
function passage(data, p, west) {
  const { slab, wall, lamp, box, board, exitSign, panel } = p;
  const n = data.building.floor;
  const start = west ? (n === 6 ? -18 : -56) : 0,
    end = west ? -8 : 64,
    z = west ? -8 : 7.5;
  const high = n >= 7,
    run = end - start;
  slab(start, z - 1.7, end, z + 1.7, base, n === 2 ? 0xb9aa92 : 0xc4c2b4);
  if (high) {
    // The slatted aluminium ceiling in IMG_2183 has long transverse strip lights.
    for (let x = start + 0.1; x < end; x += n === 8 ? 0.16 : 0.35)
      box(x, 3.934, z, 0.048, 0.09, 3.39, n === 8 ? 0x95989b : 0xb8bbbf, metal);
  }
  for (const dir of [1, -1]) {
    const face = dir > 0 ? "S" : "N",
      wallZ = z - dir * 1.7;
    wall(face, (start + end) / 2, wallZ, run);
    const doors = data.rooms.filter((r) => Math.abs(r.doorZ - wallZ) < 0.01);
    const clear = (x, w) => doors.every((r) => Math.abs(r.doorX - x) > w * 0.5 + 0.88);
    for (let x = start + 3; x < end - 2; x += 4.5) {
      if (n === 6 && west) continue;
      if (clear(x, 2.5)) {
        if (n === 2 && !west && dir === 1) {
          for (const s of [-1, 1])
            board(face, x + 0.683 * s, 1.437, wallZ, 1.109, 1.636, "noticeUpper");
        } else if (n >= 3 && n <= 5 && !west && x < 38) {
          if (dir === 1 && x > 20) clerestory(p, x, wallZ, dir, 2.33);
        } else if (west && n === 3 && dir === 1 && x > -27)
          board(face, x, 1.05, wallZ, 3.6, 2.16, "faculty");
        else if ((n < 6 && (n === 4 || x > 42 || dir < 0)) || (west && x < -34))
          clerestory(p, x, wallZ, dir, 2.48);
        else if (n === 6) {
          for (let i = -1; i <= 1; i++)
            board(face, x + i * 1.05, 1.58, wallZ, 0.94, 1.37, "honourSheet");
        } else if (!west || n === 5) {
          const pattern = (Math.floor((x - start) / 4.5) + (dir === 1 ? 1 : 3) + n) % 5;
          if (pattern === 1) board(face, x, 1.55, wallZ, 1.26, 1.17, "honourSheet");
          else if (pattern === 2 || (n === 5 && west)) {
            board(face, x, 1.31, wallZ, 2.58, 1.63, "research");
            panel(face, x, 2.75, wallZ + dir * 0.083, 2.58, 0.19, 0x28548f);
          } else if (pattern !== 3) board(face, x, 1.3, wallZ, 2.48, 1.5, "research");
        }
      }
      if (clear(x, 1.0) && Math.floor((x - start) / 4.5) % 3 === 1) {
        panel(face, x, 0.806, wallZ + dir * 0.052, 0.427, 0.17, 0x1da449, lit, "escape");
        box(x - 0.28, 2.19, wallZ + dir * 0.023, 0.027, 3.503, 0.032, 0xccc5bf);
        box(x - 0.28, 1.176, wallZ + dir * 0.036, 0.094, 0.089, 0.052, 0xbdbbb4);
        if (dir > 0) {
          box(x + 0.043, 3.785, wallZ + 0.113, 0.153, 0.181, 0.165, 0xc5c0b6);
          p.rod(
            [x + 0.066, 3.772, wallZ + 0.162],
            [x + 0.161, 3.716, wallZ + 0.255],
            0.057,
            0x46433f,
            metal,
          );
        }
      }
    }
  }
  if (!high)
    for (const dir of [-1, 1]) {
      box((start + end) / 2, 3.797, z + dir * 1.666, run, 0.049, 0.061, 0xc5c3bd);
      for (let x = start + 1; x < end; x += 2.39)
        box(x, 3.797, z + dir * 1.66, 0.048, 0.061, 0.078, 0xc4bdb5);
    }
  for (let x = start + 2.5; x < end; x += 4.5) {
    if (!high && !west) {
      for (const s of [-1, 1])
        box(x, 3.921, z + s * 0.259, 0.701, 0.014, 0.016, 0x8f908c, metal);
    }
    lamp(
      x,
      z,
      high ? 3.85 : 3.98,
      high ? 0.1 : 0.68,
      high ? 2.24 : 0.76,
      n >= 6 || (west && n !== 2) || x > 49,
    );
  }
  if (west) {
    box(-8, 3.64, -8, 0.42, 0.7, 3.4, ivory);
    for (const d of [-1, 1]) box(-8, 1.83, -8 + d * 1.6, 0.16, 3.02, 0.16, silver, metal);
    if (n === 6) {
      wall("E", -18, -8, 3.4);
      panel("N", -15.56, base, -6.33, 3.85, 3.1, ivory, 0, "tree");
      panel("E", -17.78, 2.51, -9.3, 0.51, 0.27, ivory, 0, "study");
      for (let i = 0; i < 5; i++) box(-10, base + 0.37 * i, -9.51, 2, 0.04, 0.35, ivory);
      for (let i = 0; i < 4; i++)
        box(-11 + i * 0.66, 1.08, -9.51, 0.03, 1.52, 0.35, ivory);
    }
  } else {
    wall("W", 64, 7.5, 3.4);
    panel(
      "W",
      63.965,
      base,
      7.5,
      2.47,
      2.86,
      0x85715e,
      door,
      n === 8 ? "campus" : "fireDoor",
    );
    if (n !== 8) panel("W", 63.965, 3.25, 7.5, 2.52, 0.65, 0xffefd7, lit);
    for (const dz of [-1.25, 0, 1.25])
      box(63.92, 1.77, 7.5 + dz, 0.094, 2.9, 0.063, n === 8 ? silver : 0x6b4527, metal);
    exitSign("W", 63.9, 3.23, 7.5);
    for (const x of [4.5, 33, 54]) {
      if (data.rooms.some((r) => r.doorZ === 5.8 && Math.abs(r.doorX - x) < 1.3))
        continue;
      board("S", x, 1.21, 5.8, 0.71, 0.91, null, 0xc8c1ae, metal);
      panel("S", x, 1.26, 5.885, 0.6, 0.8, 0x912318, door);
      panel("S", x, 1.38, 5.895, 0.416, 0.22, 0xb4a15b);
      for (const s of [-1, 1])
        box(x + 0.248 * s, 1.652, 5.899, 0.011, 0.748, 0.013, 0xcc8664, metal);
      box(x - 0.206, 1.682, 5.92, 0.04, 0.121, 0.034, 0xb9ab96, metal);
      panel("S", x, 1.74, 5.891, 0.32, 0.033, 0xeec69e);
      box(x, 0.65, 6.03, 0.63, 0.66, 0.35, 0xc13828, door);
      box(x, 0.968, 6.03, 0.661, 0.051, 0.387, 0xa83327, door);
      box(x, 0.786, 6.212, 0.27, 0.076, 0.012, 0xd8916b);
    }
  }
}

export function westLanding(p, n, transit = false) {
  const { wall, slab, box, lamp, panel } = p;
  slab(-68, -10.5, -56, -6.3);
  if (n === 2) slab(-68, -6.3, -62, 1);
  slab(-60.5, -17, -56, -10.5);
  slab(-64, -19.5, -56, -17);
  wall("E", -68, n === 2 ? -4.75 : -8.4, n === 2 ? 11.5 : 4.2);
  wall("W", -56, -14.6, 9.8);
  if (n === 2) {
    wall("W", -62, -2.65, 7.3);
    wall("N", -65, 1, 6);
  }
  wall("N", n === 2 ? -59 : -62, -6.3, n === 2 ? 6 : 12);
  wall("S", -64.25, -10.5, 7.5);
  wall("E", -64, -18.25, 2.5);
  wall("N", -62.25, -17, 3.5);
  wall("S", -60, -19.5, 8);
  wall("E", -60.5, -16.25, 1.5);
  panel("E", -67.92, 1.06, -8, 3.2, 2.76, ivory, glaze, "campus");
  for (const z of [-16, -8]) lamp(-58.24, z, 3.98, 0.72, 0.72);
  if (n === 2)
    for (let i = 0; i < 4; i++) {
      box(-67 + i * 1.25, 1.42, 0.68, 1.22, 2.17, 0.64, 0x8e5131, door);
      for (const dx of [-0.29, 0.29])
        box(-67 + i * 1.25 + dx, 1.43, 0.34, 0.55, 2.06, 0.046, 0xab7049, door);
    }
  if (!transit) drawFlights(p, -60.5, -13, base, n, true);
  if (n === 5) {
    // The lattice closes off the continuation upwards, IMG_2179 03:00.
    for (let i = 0; i < 11; i++) {
      const z = -12.94 + i * 0.237;
      box(-60.26, 2.148, z, 0.07, 3.656, 0.047, 0x574739, metal);
      if (i === 10) break;
      for (let h = 0.39; h < 3.4; h += 0.58)
        for (const d of [0, 1])
          p.rod(
            [-60.216, h, z + d * 0.237],
            [-60.216, h + 0.58, z + (1 - d) * 0.237],
            0.016,
            0x53554b,
            metal,
            4,
          );
    }
  }
}
function lounge(p, n, { x, z }) {
  const { box, rod } = p;
  teaSet(p, x, base, z, n === 7);
  if (n === 7) {
    for (let k = 0; k < 4; k++) {
      const h = 0.5 + k * 0.51;
      box(-5.75, h, z - 0.96, 1.14, 0.046, 0.58, wood);
      for (const s of [-1, 1])
        box(-5.75 + s * 0.54, h, z - 0.93, 0.055, 0.52, 0.53, wood);
      rod([-5.75, h, z - 0.93], [-5.75, h + 0.2, z - 0.93], 0.15, 0x986343);
      for (let i = 0; i < 9; i++)
        rod(
          [-5.75, h + 0.2, z - 0.93],
          [
            -5.75 + 0.24 * Math.sin(i * 7),
            h + 0.32 + 0.13 * Math.cos(i * 4),
            z - 0.93 + 0.19 * Math.cos(i * 7),
          ],
          0.051,
          i % 2 ? 0x627c43 : 0x355944,
        );
    }
  }
}
function liftBank(p, n, facilities) {
  const { panel, box, rod } = p;
  for (const z of [-1.9, 2]) {
    const lift = facilities.find((f) => f.id === (z < 0 ? "lift-a" : "lift-b"));
    liftSign(p, -0.075, z, lift);
    panel("W", -0.028, base, z, 1.98, 2.78, 0xc8b9aa, metal, "brushed");
    box(-0.039, 1.72, z, 0.02, 2.78, 0.014, 0x2a2422);
    for (const s of [-1, 1]) {
      box(-0.15, 1.84, z + s * 1.13, 0.34, 3.04, 0.28, 0x847259);
      panel("W", -0.329, base, z + s * 1.13, 0.286, 3.04, 0xc8b288, 0, "marble");
      box(-0.042, 1.67, z + s * 0.978, 0.076, 2.63, 0.021, 0x463e34);
      box(-0.172, 0.33, z + 0.171 * s, 0.31, 0.019, 0.027, 0x645d54, metal);
    }
    box(-0.15, 3.22, z, 0.36, 0.33, 2, 0x73604c);
    panel("W", -0.34, 3.055, z, 2, 0.335, 0xcfa782, 0, "marble");
    const side = z - Math.sign(z) * 1.44;
    box(-0.08, 1.79, side, 0.085, 0.75, 0.15, 0x747370, metal);
    box(-0.13, 1.95, side, 0.012, 0.29, 0.134, 0x151316);
    digit(box, n, -0.144, 1.95, side, 0.9, -1);
    for (const dy of [-0.08, 0.08])
      box(-0.142, 1.63 + dy, side, 0.024, 0.063, 0.061, silver, metal);
  }
  // Framed plan between the call stations, gold floor disc, wing directory.
  p.board("W", 0, 2.427, 0.05, 1.09, 0.678, null, 0xf8efeb);
  panel("W", -0.08, 2.43, 0.05, 1.08, 0.67, ivory, 0, "plan-" + n);
  panel("W", -0.034, 2.029, 0.05, 0.526, 0.342, ivory, 0, "smoke");
  panel("W", -0.04, 3.355, 0.08, 0.32, 0.32, 0xc69c3e, 0, "disc-" + n);
  rod([-0.05, 3.55, -0.45], [-0.05, 3.98, -0.45], 0.018, 0xb4b0aa);
  rod([-0.02, 3.45, -0.45], [-0.135, 3.45, -0.45], 0.132, silver, metal, 16);
  p.board("W", 0, 1.36, 4.28, 1.04, 2.05, null, ivory);
  panel("W", -0.079, 1.36, 4.28, 1.04, 2.05, ivory, 0, "floor-" + n);
  // Blue waste bin, brushed cylindrical bin and broom, visible at 00:16.
  const drum = (z, r, h, c, m) => {
    const at = (i, k, t) => [
      -0.394 + r * k * Math.cos((Math.PI * i) / 9),
      base + t,
      z + r * k * Math.sin((Math.PI * i) / 9),
    ];
    for (let i = 0; i < 18; i++) {
      p.quad(at(i, 0.82, 0), at(i + 1, 0.82, 0), at(i + 1, 1, h), at(i, 1, h), c, m);
      p.quad(at(i, 1, h), at(i + 1, 1, h), at(i + 1, 0.89, h), at(i, 0.89, h), c, m);
      p.quad(
        at(i, 0.9, h),
        at(i + 1, 0.9, h),
        at(i + 1, 0.005, h - 0.28),
        at(i, 0.005, h - 0.28),
        0x252731,
      );
    }
  };
  drum(4.25, 0.382, 0.782, 0x2054a4, door);
  drum(2.63, 0.155, 0.718, 0x95928c, metal);
  box(-0.543, 0.924, 2.63, 0.022, 0.108, 0.185, 0x242220);
  rod([-0.27, 0.4, 1.49], [-0.154, 1.636, 1.09], 0.016, 0x673f2c, door);
  box(-0.28, 0.377, 1.49, 0.17, 0.104, 0.33, 0x823221);
}

function stairPier(p, n) {
  const { panel, box, rod } = p;
  if (n === 2) {
    const { x, z, width, depth } = atriumPier;
    box(x, 2.15, z, width, 3.66, depth, ivory);
    box(-8.244, 0.407, 3.04, 0.537, 0.174, 0.96, 0x928d82);
    box(-7.975, 3.37, 3.06, 0.09, 0.226, 0.36, 0xb8b6af);
    for (const z of [2.96, 3.16])
      rod([-7.978, 3.6, z], [-7.851, 3.6, z], 0.073, 0xc0bbb2, metal, 10);
    panel("E", -7.982, 0.875, 3.04, 0.475, 0.2, 0x15c669, lit, "escape");
    rod([-7.97, 0.409, 3.35], [-7.97, 3.965, 3.35], 0.016, 0x998e84);
  } else {
    panel("E", -7.973, 0.888, -2.955, 0.462, 0.198, 0x148c50, lit, "escape");
    rod([-7.974, 0.34, -3.27], [-7.974, 3.96, -3.27], 0.016, 0xb4b3aa);
  }
  panel("E", -7.969, 2.057, 3.07, 0.397, 0.174, 0xceaa5e, 0, "smoke");
  box(-7.926, 3.825, 3.08, 0.147, 0.246, 0.155, 0xcccac1);
  rod([-7.84, 3.77, 3.08], [-7.735, 3.729, 3.085], 0.067, 0x37393a, metal);
}

// In a transfer the adjacent floor uses the same hall, including its openings.
// Only the distant wings beyond the visible part of the corridor are omitted.
export function upperHall(data, p, transit = false) {
  const n = data.building.floor;
  const { slab, wall, box, lamp, panel } = p;
  const back = n >= 7 ? -4.5 : -9.7;
  slab(-8, back, 0, 9.2, base, n === 2 ? 0xbcb3a3 : 0xbdbbb4);
  if (n === 2) atrium(data, p);
  else wall("N", -4, 9.2, 8);
  wall("S", -4, back, 8);
  wall("W", 0, (back + 5.8) / 2, 5.8 - back);
  const start = n >= 7 ? back : -6.3;
  wall("E", -8, (start - 2.5) / 2, -2.5 - start);
  if (n !== 2) wall("E", -8, 5.85, 6.7);
  stairPier(p, n);
  liftBank(p, n, data.facilities);
  for (let z = back + 1.9; z < 9; z += 4.2)
    lamp(-4, z, 3.98, 0.84, 0.78, n === 2 || n >= 6);
  if (n === 2) {
    // IMG_2174 04:21.5. The mirror and 西6216 share a wall. The window
    // turns the corner onto the lift wall, past the dispenser and bin.
    p.board("S", -5.98, 1.32, back, 3.12, 1.77, null, 0xc4ccc7, glaze);
    const z = back + 1.74;
    panel("W", -0.03, 1.64, z, 2.68, 2.1, ivory, glaze, "campus");
    box(-0.09, 1.6, z, 0.22, 0.08, 2.82, 0xbdb5a9);
    for (const dz of [-1.34, 0, 1.34])
      box(-0.064, 2.69, z + dz, 0.061, 2.12, 0.045, 0x777970, metal);
    for (const y of [1.64, 3.19, 3.75])
      box(-0.065, y, z, 0.053, 0.042, 2.72, 0x777970, metal);
  } else {
    const height = n === 7 ? 2.39 : n === 8 ? 1.22 : 1.584;
    const width = n > 6 ? 6.8 : 4.65;
    const center = n > 6 ? -4 : -5.26;
    panel("S", center, height, back + 0.03, width, 3.73 - height, ivory, glaze, "campus");
    box(center, height - 0.031, back + 0.09, width + 0.17, 0.079, 0.26, ivory);
    for (let i = 0; i <= 4; i++) {
      box(
        center - width / 2 + (width * i) / 4,
        (3.74 + height) / 2,
        back + 0.064,
        0.04,
        3.75 - height,
        0.061,
        0x64645e,
        metal,
      );
    }
    for (const y of [height, 3.44, 3.76])
      box(center, y, back + 0.065, width, 0.038, 0.053, 0x726e63, metal);
    const tea = data.building.furniture?.find((f) => f.kind === "tea");
    if (tea) lounge(p, n, tea);
  }
  if (transit) {
    for (const [x, z, dir] of [[0, 7.5, 1], ...(n < 7 ? [[-8, -8, -1]] : [])]) {
      slab(Math.min(x, x + dir * 9), z - 1.7, Math.max(x, x + dir * 9), z + 1.7);
      for (const d of [-1, 1]) wall(d < 0 ? "S" : "N", x + dir * 4.5, z + 1.7 * d, 9);
      panel(dir > 0 ? "W" : "E", x + dir * 9, base, z, 3.4, 3.66, 0x56554f);
      p.lamp(x + dir * 3, z, 3.98, 0.65, 0.77, n > 5);
    }
  }
}
export function upperInterior(data, p) {
  const n = data.building.floor;
  upperHall(data, p);
  drawFlights(p, -8, 0, base, n);
  if (n <= 6) passage(data, p, true);
  if (n <= 5) westLanding(p, n);
  passage(data, p, false);
}
