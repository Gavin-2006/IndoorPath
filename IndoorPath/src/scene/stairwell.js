import { teaSet } from "./furniture.js";
import { finish } from "./indoorMesh.js";

const { door, metal, lit, concrete, plaster, landing, wood } = finish;
export const rise = 3.68,
  run = 4.32;
const half = rise / 2,
  count = 12,
  step = run / count,
  dy = half / count;
const offWhite = 0xedeae4,
  rail = 0x695e55;
const at = (x, y, z) => [x, y, z];

// One folded slab per run. The visible bottom is a single sloping plane,
// leaving the space underneath the return flight open to the lobby.
function flight(p, x, z, h, side, west, lower) {
  const { box, panel, quad, rod } = p;
  const sx = side > 0 ? x : x - run,
    sy = side > 0 ? h : h + half;
  const inner = z + side * 0.046,
    outer = z + side * 2.5,
    mid = (inner + outer) / 2,
    width = Math.abs(outer - inner);
  const end = sx - side * run,
    railZ = z + side * 0.104,
    paint = west ? 0x413f3b : 0x96523a;
  const pt = (u, v, d) => at(sx - side * u, sy + v, d);
  quad(
    pt(0, -0.16, inner),
    pt(0, -0.16, outer),
    pt(run, half - 0.16, outer),
    pt(run, half - 0.16, inner),
    0xdfdbd2,
    plaster,
  );
  quad(
    pt(0, -0.16, inner),
    pt(run, half - 0.16, inner),
    pt(run, half, inner),
    pt(0, 0, inner),
    0xbdb6af,
    plaster,
  );
  for (let i = 0; i < count; i++) {
    const u = i * step,
      v = (i + 1) * dy,
      a = sx - side * u,
      y = sy + v;
    const lx = a - side * step,
      face = side > 0 ? "E" : "W";
    // No box faces to overlap the nosing or show teeth on the soffit.
    quad(
      pt(u, v, inner),
      pt(u, v, outer),
      pt(u + step, v, outer),
      pt(u + step, v, inner),
      west ? 0x999796 : 0xa99c8b,
      concrete,
      west ? "speckle" : null,
    );
    quad(
      pt(u, v - dy, inner),
      pt(u, v, inner),
      pt(u + step, v, inner),
      pt(u + step, v, inner),
      0xbcb3a8,
      plaster,
    );
    panel(
      face,
      a,
      y - dy,
      mid,
      width,
      dy,
      0xa49a90,
      concrete,
      west ? "speckle" : i % 3 === 0 ? "riser" : i % 3 === 1 ? "worn" : "tread",
    );
    if (west) {
      for (const edge of [inner + side * 0.114, outer - side * 0.114]) {
        panel(face, a + side * 0.003, y - dy, edge, 0.226, dy, 0x312f31, concrete);
        box((a + lx) / 2, y + 0.002, edge, step, 0.004, 0.226, 0x343338, concrete);
      }
    } else {
      box(
        a - side * 0.042,
        y + 0.003,
        mid,
        0.063,
        0.006,
        width - 0.01,
        i % 4 === 1 ? 0x874633 : paint,
        concrete,
      );
      box(
        a + side * 0.003,
        y - 0.008,
        mid,
        0.008,
        0.015,
        width - 0.008,
        0xad9580,
        concrete,
      );
    }
    const y1 = y + 0.91 - dy * 0.5;
    const postX = (a + lx) / 2;
    if (!west || !(i % 3)) {
      rod(
        [postX, y, railZ],
        [postX, y1, railZ],
        west ? 0.027 : 0.014,
        0x787872,
        metal,
        6,
      );
      box(postX, y + 0.015, railZ, 0.061, 0.03, 0.061, rail);
    }
  }
  const edge = outer - side * 0.013;
  if (west || side < 0 || lower > 2)
    quad(
      pt(0, 0, edge),
      pt(run, half, edge),
      pt(run, half + 0.19, edge),
      pt(0, 0.19, edge),
      west ? 0x4a4444 : 0x995849,
      concrete,
    );
  if (west)
    for (const v of [0.28, 0.51, 0.73])
      rod(pt(0, v, railZ), pt(run, half + v, railZ), 0.019, 0x676764, metal, 4);
  // Flat varnished timber cap, mitred into the horizontal landing rail.
  const edgePt = (j, v, d) => [j ? end : sx, sy + (j ? half : 0) + 0.93 + v, railZ + d];
  for (const s of [-1, 1]) {
    quad(
      edgePt(0, 0.053 * s, -0.054),
      edgePt(0, 0.053 * s, 0.054),
      edgePt(1, 0.053 * s, 0.054),
      edgePt(1, 0.053 * s, -0.054),
      s > 0 ? 0xb96937 : 0x79391e,
      wood,
    );
    quad(
      edgePt(0, -0.053, 0.054 * s),
      edgePt(0, 0.053, 0.054 * s),
      edgePt(1, 0.053, 0.054 * s),
      edgePt(1, -0.053, 0.054 * s),
      0xa1552a,
      wood,
    );
  }
  for (const j of [0, 1]) {
    const a = j ? end : sx,
      y = sy + (j ? half : 0);
    box(a, y + 0.93, railZ, 0.035, 0.109, 0.109, 0xa85a2a, wood);
    rod([a, y, railZ], [a, y + 0.91, railZ], 0.02, rail, metal);
  }
}

function marker(p, x, y, z, west) {
  const { box, panel, rod } = p;
  const u = west ? z + 0.25 : z + 0.18;
  box(x + 0.022, y + 0.576, u, 0.043, 0.236, 0.512, 0x262420);
  panel("E", x + 0.047, y + 0.47, u, 0.49, 0.209, 0x1bcc69, lit, "escape");
  rod([x + 0.019, y + 0.6, u + 0.25], [x + 0.019, y + 0.6, u + 0.4], 0.011, 0x8e867a);
  rod(
    [x + 0.022, y + 0.6, u + 0.4],
    [x + 0.022, y + (west ? 3.44 : 0.92), u + 0.4],
    0.012,
    0x958f84,
  );
  box(x + 0.028, y + 0.6, u + 0.397, 0.034, 0.078, 0.057, 0xbdbcb8);
}

function halfLanding(p, x, z, y, lower, west) {
  const { box, panel, quad } = p;
  const back = x - 6.53;
  box(x - 5.425, y - 0.115, z, 2.21, 0.226, 5, 0xc1b8a8, plaster);
  for (let i = 0; i < 2; i++)
    for (let j = 0; j < 4; j++) {
      const a = back + i * 1.105,
        b = z - 2.5 + 1.25 * j;
      quad(
        [a, y, b],
        [a, y, b + 1.25],
        [a + 1.105, y, b + 1.25],
        [a + 1.105, y, b],
        west ? 0x858281 : 0xb3a598,
        landing,
        west ? "speckle" : null,
      );
    }
  box(x - run, y + 0.93, z, 0.11, 0.108, 0.31, 0xad5c31, wood);
  box(x - run - 0.24, y - 0.223, z, 0.49, 0.219, 5, 0xe3dcd1, plaster);
  box(back + 0.016, y + 0.084, z, 0.032, 0.168, 5, west ? 0x665f5b : 0x854d3b, concrete);
  for (const s of [-1, 1])
    box(
      back + 1.11,
      y + 0.08,
      z + s * 2.485,
      2.22,
      0.16,
      0.03,
      west ? 0x55504b : 0x854d3b,
      concrete,
    );
  if (west) {
    box(back + 0.124, y + 0.004, z, 0.24, 0.008, 5, 0x343238, concrete);
    marker(p, back, y, z, true);
    return;
  }
  if (lower === 7) {
    // IMG_2183 00:10–14. Blue display on the left and a closed double door.
    box(back + 0.11, y + 1.57, z + 0.932, 0.21, 3.14, 3.14, 0x113b70);
    panel("E", back + 0.217, y + 0.89, z + 0.936, 3.12, 1.57, 0x123660, 0, "centre");
    box(back + 0.12, y + 0.087, z - 1.55, 0.3, 0.174, 1.82, 0x908176, concrete);
    box(back + 0.078, y + 1.5, z - 1.53, 0.136, 2.72, 1.7, 0x605044);
    panel("E", back + 0.15, y + 0.169, z - 1.53, 1.58, 2.61, 0x5b3d2c, door, "locked");
    return;
  }
  const w = 4.68,
    bottom = y + 0.821;
  box(back + 0.029, bottom + 0.983, z, 0.052, 1.98, w + 0.02, 0xaba69e);
  panel(
    "E",
    back + 0.057,
    bottom,
    z,
    w,
    1.966,
    0xf3efec,
    0,
    lower === 2 ? "muralRun" : "muralWave",
  );
  for (const o of [-1, 1]) {
    box(back + 0.06, bottom + 0.98, z + (o * w) / 6, 0.004, 1.966, 0.009, 0xbeb9b2);
    for (const v of [bottom + 0.055, bottom + 1.92])
      box(back + 0.065, v, z + o * 2.285, 0.013, 0.023, 0.023, rail, metal);
  }
  marker(p, back, y, z, false);
}

// IMG_2175 00:04–08. Only the atrium side has a translucent partition.
// The transfer wall faces the first flight and stays solid at every level.
function firstBay(p, x, z, y, west) {
  const { box, panel, rod } = p;
  box(x - 3.265, y - 0.08, z, 6.53, 0.16, 5, 0xa89d8c, plaster);
  if (west) {
    for (let i = 0; i < 21; i++) {
      box(x - 0.18 - i * 0.304, y + 1.83, z + 2.451, 0.271, 3.66, 0.064, 0x924724, wood);
      if (i % 2)
        box(
          x - 0.18 - i * 0.304,
          y + 1.33,
          z + 2.393,
          0.086,
          0.17,
          0.061,
          0xbf8051,
          wood,
        );
    }
    return;
  }
  for (const [dx, w, bottom] of [
    [-1.99, 3.24, 0.46],
    [-5.05, 2.53, 1.84],
  ]) {
    box(
      x + dx,
      y + 1.91 + bottom / 2,
      z + 2.489,
      w + 0.073,
      3.57 - bottom,
      0.05,
      0x948f86,
      metal,
    );
    const f = 2.44;
    panel("N", x + dx, y + bottom, z + f, w, 3.63 - bottom, 0xd7e8e6, lit);
    if (bottom < 1) panel("N", x + dx, y + bottom, z + f - 0.008, w, 1.73, 0x4c5a56);
    for (let j = 0; j < 4; j++)
      box(
        x + dx + w * (j / 4 - 0.5),
        y + 1.82 + bottom / 2,
        z + f - 0.015,
        0.016,
        3.63 - bottom,
        0.016,
        0x939a95,
        metal,
      );
    box(x + dx, y + bottom, z + f, w, 0.06, 0.13, 0xa69e95);
  }
  // Low shelving below the landing, with headroom below the sloping return.
  for (const [dx, dz, len, height] of [
    [-4.79, -1.22, 2.31, 1.48],
    [-3.83, -1.82, 1.14, 1.86],
  ]) {
    for (const s of [-1, 1])
      for (const d of [-1, 1])
        box(
          x + dx + 0.27 * d,
          y + height / 2,
          z + dz + (s * len) / 2,
          0.034,
          height,
          0.034,
          0xa9a6ab,
          metal,
        );
    for (let i = 0; i < 5; i++) {
      box(
        x + dx,
        y + 0.091 + (i * (height - 0.091)) / 4,
        z + dz,
        0.58,
        0.038,
        len,
        0xaea6a2,
      );
      box(
        x + dx + 0.28,
        y + 0.072 + (i * (height - 0.091)) / 4,
        z + dz,
        0.027,
        0.049,
        len,
        0xc2bfc2,
        metal,
      );
    }
  }
  teaSet(p, x - 1.46, y, z - 1.319, true, true);
}

// Both hallway and transit render this same shaft. An adjacent flight is
// visible through the open balustrade, including the underside of its slab.
export function drawFlights(p, x, z, h, n, west = false, upper = n) {
  const first = west ? 1 : 2,
    last = west ? 5 : 8;
  const lo = Math.max(first, n - 1),
    hi = Math.min(last, upper + 1);
  const atLevel = (j) => h + (j - n) * rise,
    bottom = atLevel(lo),
    top = atLevel(hi) + 3.64;
  const { box, panel } = p;
  // Visible ends behind the grille on 5F and beside 6811 on 8F.
  // No upper return, open landing or destination is connected to these steps.
  if (hi === last) {
    const y = atLevel(hi);
    flight(p, x, z, y, 1, west, hi);
    box(x - 5.425, y + half - 0.095, z + 1.25, 2.21, 0.19, 2.5, 0xb1a597, plaster);
    box(
      x - 5.05,
      y + half + 0.92,
      z + 1.25,
      0.114,
      1.84,
      2.5,
      west ? 0xc1b7a9 : 0xc9ab81,
      plaster,
    );
    box(x - 5.414, y + half + 0.92, z + 0.053, 2.23, 1.84, 0.096, offWhite, plaster);
  }
  for (const sign of [-1, 1])
    box(
      x - 3.263,
      (top + bottom) / 2,
      z + sign * 2.54,
      6.534,
      top - bottom,
      0.08,
      offWhite,
      plaster,
    );
  panel("E", x - 6.53, bottom, z, 5, top - bottom, offWhite, plaster);
  box(x - 3.265, top + 0.05, z, 6.53, 0.1, 5, offWhite, plaster);
  if (lo === first) firstBay(p, x, z, bottom, west);
  else box(x - 3.265, bottom - 0.06, z, 6.53, 0.1, 5, 0x685d50);
  for (let j = lo; j < hi; j++) {
    const y = atLevel(j);
    for (const sign of [-1, 1]) flight(p, x, z, y, sign, west, j);
    halfLanding(p, x, z, y + half, j, west);
  }
  for (let j = lo; j <= hi; j++) {
    const y = atLevel(j);
    if (j > first) box(x + 0.028, y + 0.93, z, 0.14, 0.109, 0.317, 0xa15529, wood);
    if (!west && j === 6) {
      // IMG_2182 00:05–13. Mesh screening above the centre balustrade.
      for (let k = 0; k < 23; k++) {
        const d = (k * run) / 22;
        p.rod(
          [x - d, y + 0.07 + (d * half) / run, z],
          [x - d, y + 3.35 + d * 0.078, z],
          0.009,
          0x665c49,
          metal,
          4,
        );
      }
      for (const a of [0.23, 0.48, 0.75])
        p.rod(
          [x, y + 0.07 + a * 3.27, z],
          [x - run, y + 1.91 + a * 1.77, z],
          0.011,
          0x605643,
          metal,
          4,
        );
    }
    if (j > first)
      box(x - 0.035, y - 0.092, z - 1.26, 0.074, 0.184, 2.475, 0xd2cac0, plaster);
    if (j !== n && j !== upper) {
      // The occupied lobby already has its ceiling at y - .02.
      box(x + 2, y - 0.006, z, 4, 0.012, 5, 0x989087, plaster);
      for (const s of [-1, 1])
        box(x + 2, y + 1.8, z + 2.54 * s, 4, 3.6, 0.08, 0xc7c3ba, plaster);
      box(x + 4.09, y + 1.8, z, 0.18, 3.6, 5, 0x908c84, plaster);
    }
  }
}
