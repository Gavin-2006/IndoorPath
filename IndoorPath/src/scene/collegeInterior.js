import { liftSign } from "./liftSign.js";
import { gallery } from "../data/floors/atrium.js";
import { upperInterior, upperHall, westLanding } from "./upperInterior.js";
import { drawFlights, rise } from "./stairwell.js";
import { roamFloor } from "../services/roamFloors.js";
import { drawPassage, digit } from "./verticalPassage.js";
import {
  collegeWall,
  entranceFlight,
  entranceRise,
  groundHeight,
  stepTop,
  vases,
} from "../services/walkSpace.js";
import { indoorMesh, finish, makeDoorplates } from "./indoorMesh.js";
import { indoorLighting } from "./indoorLighting.js";
import { drawFurniture } from "./furniture.js";

const { metal, glaze, lit, floor, door, ceiling } = finish;
const white = 0xf4f2ef,
  trim = 0x454545,
  chrome = 0xb7b8b5,
  blue = 0x173963;
const base = stepTop;
const normals = { N: [0, -1], S: [0, 1], W: [-1, 0], E: [1, 0] };

function fixtures(shell, tiles) {
  const { quad, box, rod } = shell;
  // Local width runs left to right as seen from the corridor.
  function panel(face, x, y, z, w, h, color, kind = 0, texture = null, id = null) {
    const [nx, nz] = normals[face];
    const l = x - (nz * w) / 2,
      r = x + (nz * w) / 2,
      a = z + (nx * w) / 2,
      b = z - (nx * w) / 2;
    quad([l, y, a], [r, y, b], [r, y + h, b], [l, y + h, a], color, kind, texture, id);
  }
  function wall(face, x, z, w, y = base, top = 3.98) {
    const [nx, nz] = normals[face];
    panel(face, x, y, z, w, top - y, white);
    panel(face, x + 0.009 * nx, y, z + 0.009 * nz, w, 0.145, trim, door);
  }
  function board(face, x, y, z, w, h, texture, color = white, kind = 0) {
    const [nx, nz] = normals[face];
    panel(
      face,
      x + nx * 0.014,
      y - 0.038,
      z + nz * 0.014,
      w + 0.045,
      h + 0.035,
      0xbdb9b3,
    );
    box(
      x + 0.042 * nx,
      y + h / 2,
      z + 0.042 * nz,
      nx ? 0.056 : w,
      h,
      nx ? w : 0.056,
      0xd2ceca,
      metal,
    );
    panel(face, x + 0.073 * nx, y, z + 0.073 * nz, w, h, color, kind, texture);
  }
  function slab(x1, z1, x2, z2, level = base, color = 0xc1bab0, top = 3.98) {
    tiles.quad(
      [x1, level, z2],
      [x2, level, z2],
      [x2, level, z1],
      [x1, level, z1],
      color,
      floor,
    );
    if (top !== null)
      quad([x1, top, z1], [x2, top, z1], [x2, top, z2], [x1, top, z2], 0xe4e3df, ceiling);
  }
  function lamp(x, z, y, w, d, on = true) {
    box(x, y - 0.013, z, w + 0.058, 0.025, d + 0.058, 0xbcbab5, metal);
    box(x, y - 0.032, z, w, 0.017, d, on ? 0xfffdf6 : 0xcbcbd2, on ? lit : 0);
  }
  function exitSign(face, x, y, z) {
    const [nx, nz] = normals[face];
    const strip = (u, v, w, h, color, offset) =>
      panel(
        face,
        x + nx * offset + nz * u,
        y + v,
        z + nz * offset - nx * u,
        w,
        h,
        color,
        lit,
      );
    strip(0, 0, 0.49, 0.17, 0x182922, 0.045);
    strip(0, 0.022, 0.43, 0.126, 0x078446, 0.048);
    for (const s of [-1, 1]) {
      strip(s * 0.124, 0.078, 0.12, 0.017, 0xaeffad, 0.051);
      strip(s * 0.166, 0.051, 0.02, 0.07, 0xaeffad, 0.051);
    }
    strip(0, 0.041, 0.049, 0.09, 0xaeffad, 0.051);
  }
  return { panel, wall, board, slab, lamp, exitSign, quad, box, rod };
}

// Blue freestanding display and the small planters along its base, IMG_1755 00:19.
function entranceDisplay({ quad, box, rod }) {
  const { x, z, width, depth } = collegeWall;
  const front = z + depth / 2,
    back = z - depth / 2,
    top = 3.94;
  const side = (t) => width / 2 + 1.08 * Math.pow(t, 2.55);
  for (let i = 0; i < 28; i++) {
    const a = i / 28,
      b = (i + 1) / 28,
      lo = a * top,
      hi = b * top;
    const l = side(a),
      r = side(b);
    // Crop the background outside the curved edges of the original panel.
    const u = (v, t) => 0.5 + v * (0.34 + 0.148 * Math.pow(t, 2.5));
    for (const s of [-1, 1]) {
      const p = x + s * l,
        q = x + s * r;
      quad([p, lo, front], [p, lo, back], [q, hi, back], [q, hi, front], white);
      quad(
        [p, lo, front],
        [p + s * 0.19, lo, front],
        [q + s * 0.19, hi, front],
        [q, hi, front],
        white,
      );
      quad(
        [p + s * 0.19, lo, front],
        [p + s * 0.19, lo, back],
        [q + s * 0.19, hi, back],
        [q + s * 0.19, hi, front],
        0xeae7e3,
      );
      quad(
        [x, lo, front],
        [p, lo, front],
        [q, hi, front],
        [x, hi, front],
        0x143982,
        0,
        "college",
        null,
        [0.5, 1 - b, u(s, a), 1 - a, u(s, b)],
      );
      quad([x, lo, back], [p, lo, back], [q, hi, back], [x, hi, back], 0xe8e5de);
    }
  }
  // The back of the display faces the flight. Preserve the two banks of
  // red inserts at 04:36 without inventing lettering for the small tiles.
  box(x, 1.82, back - 0.066, 0.49, 3.64, 0.13, 0xc5bfb5);
  for (const sign of [-1, 1]) {
    for (let col = 0; col < 4; col++)
      for (let row = 0; row < 3; row++) {
        const px = x + sign * (0.58 + col * 0.43),
          py = 1.28 + row * 0.46;
        box(px, py, back - 0.038, 0.4, 0.42, 0.055, 0xc9b3ad, metal);
        box(px, py, back - 0.07, 0.36, 0.38, 0.013, 0xfaefef);
        box(px, py, back - 0.082, 0.19, 0.21, 0.012, 0xb56867);
      }
  }
  box(x, top + 0.014, z + 0.18, 6.94, 0.1, 0.625, 0xccc5b9);
  for (let i = -3; i <= 3; i++) {
    const dx = x + i * 0.89;
    box(dx, top - 0.018, front + 0.2, 0.134, 0.05, 0.19, 0xfaf8eb, lit);
  }
  for (let i = -7; i <= 7; i++) {
    const px = x + i * 0.288,
      pz = front + 0.21;
    box(px, 0.081, pz, 0.215, 0.16, 0.21, 0xd9d1b7);
    rod([px, 0.05, pz], [px, 0.14, pz], 0.135, 0xc8c0a5, 0, 8);
    for (let j = 0; j < 13; j++) {
      const angle = j * 2.4 + i,
        k = Math.sin(angle),
        m = Math.cos(angle);
      const y = 0.19 + 0.21 * (0.5 + 0.5 * Math.cos(j * 78 + i));
      const tip = [px + 0.187 * m, y, pz + 0.19 * k];
      quad(
        [px, 0.13, pz],
        [px + 0.09 * m - 0.053 * k, y + 0.045, pz + 0.09 * k + 0.053 * m],
        tip,
        [px + 0.09 * m + 0.053 * k, y + 0.08, pz + 0.09 * k - 0.053 * m],
        [0x568238, 0x7b9c48, 0x365627, 0x8f9d4d][(j + i + 8) % 4],
      );
    }
  }
}

function entranceStair(facility, { quad, rod }) {
  const sections = entranceFlight(facility);
  const rise = entranceRise / (sections.length - 1);
  const at = (p, y) => [p.x, y, p.z];
  for (let i = 1; i < sections.length; i++) {
    const a = sections[i - 1],
      b = sections[i],
      y = i * rise;
    quad(
      at(a.left, y),
      at(a.right, y),
      at(b.right, y),
      at(b.left, y),
      0xd4c5a5,
      finish.sandstone,
      "stone",
    );
    quad(
      at(a.left, y - rise),
      at(a.right, y - rise),
      at(a.right, y),
      at(a.left, y),
      0xbfaa8b,
      finish.sandstone,
      "stone",
    );
    rod(at(a.left, y), at(a.right, y), 0.019, 0xe7d8b6, metal, 5);
    quad(
      at(a.left, y - 0.42),
      at(a.right, y - 0.42),
      at(b.right, y - 0.42 + rise),
      at(b.left, y - 0.42 + rise),
      0xada79f,
    );
    for (const side of ["left", "right"]) {
      const p = a[side],
        q = b[side];
      quad(at(p, y - 0.42), at(q, y - 0.42 + rise), at(q, y), at(p, y), 0xb3a996);
      const nextRise = i === sections.length - 1 ? 0 : rise;
      rod(at(p, y), at(p, y + 0.99), 0.019, chrome, metal, 6);
      if (Math.hypot(q.x - p.x, q.z - p.z) > 0.48) {
        const m = { x: (q.x + p.x) / 2, z: (q.z + p.z) / 2 };
        rod(at(m, y), at(m, y + 0.99 + nextRise / 2), 0.018, chrome, metal, 6);
      }
      rod(at(p, y + 1), at(q, y + 1 + nextRise), 0.067, 0x884421, door);
    }
  }
}

function vase(x, z, { quad }) {
  const profile = [
    [0, 0.2],
    [0.08, 0.23],
    [1.27, 0.34],
    [1.43, 0.305],
    [1.58, 0.16],
    [1.93, 0.15],
    [2.04, 0.22],
    [2.07, 0.23],
  ];
  const pt = (index, i) => {
    const [y, r] = profile[index],
      angle = (Math.PI * i) / 10;
    return [x + Math.cos(angle) * r, y, z + Math.sin(angle) * r];
  };
  for (let n = 0; n < profile.length - 1; n++)
    for (let i = 0; i < 20; i++) {
      quad(
        pt(n, i),
        pt(n, i + 1),
        pt(n + 1, i + 1),
        pt(n + 1, i),
        white,
        door,
        n > 0 && n < 4 ? "porcelain" : null,
        null,
        [
          (i % 5) / 5,
          1 - profile[n + 1][0] / 1.62,
          ((i % 5) + 1) / 5,
          1 - profile[n][0] / 1.62,
        ],
      );
    }
}

function entranceHall(data, parts) {
  const { panel, box, board, wall, slab, lamp, exitSign, rod } = parts;
  // The report hall and its gallery sit above the lower part of the stair.
  const stone = 0xa6a09e;
  const { innerLeft: l, innerRight: r, notchX, notchZ, back } = gallery;
  slab(l, 9.2, r, 27, 0, stone, null);
  for (const [x1, z, x2] of [
    [l, notchZ, notchX],
    [notchX, back, r],
  ]) {
    parts.quad(
      [x1, 3.97, z],
      [x2, 3.97, z],
      [x2, 3.97, 27],
      [x1, 3.97, 27],
      white,
      ceiling,
    );
  }
  wall("E", -21, 18.1, 17.8, 0, 4.2);
  wall("W", -8, 18.1, 17.8, 0, 4.2);
  wall("N", -14.5, 27, 13, 0, 4.2);
  wall("S", -19.5, 9.2, 3, 0, 4.2);
  for (let i = 0; i < 7; i++) {
    const z = 10.62 + 2.31 * i;
    panel(
      "E",
      -20.96,
      0.44,
      z,
      2.23,
      3.43,
      0x28313f,
      glaze,
      i % 3 === 0 ? "dark" : "window",
    );
    box(-20.91, 2.13, z + 1.14, 0.145, 3.62, 0.092, white, metal);
  }
  for (let i = 0; i < 6; i++) {
    const x = -19.88 + i * 2.14;
    panel(
      "N",
      x,
      0.06,
      26.962,
      2.09,
      3.65,
      0x242930,
      glaze,
      i === 2 || i === 3 ? "exit" : "dark",
    );
    panel("N", x, 1.08, 26.94, 2.09, 0.095, 0x862627, door);
    box(x - 1.06, 1.95, 26.91, 0.08, 3.9, 0.12, chrome, metal);
  }
  for (const dx of [-1, 1])
    rod(
      [-13 + dx * 0.27, 0.64, 26.81],
      [-13 + dx * 0.27, 1.86, 26.81],
      0.033,
      chrome,
      metal,
    );
  box(-13, 0.015, 25.88, 3.75, 0.024, 1.18, 0x8d322a);
  for (const z of vases) vase(-20.48, z, parts);
  board("E", -20.8, 0.08, 22.64, 1.15, 2.07, "poster");
  board("W", -8, 0.43, 17.55, 4.35, 2.69, "red");
  board("W", -8, 0.4, 21.86, 4.05, 2.86, null, 0x34333b, glaze);
  board("W", -8, 0.53, 25.19, 2.38, 2.44, "notice");
  board("W", -8, 2.28, 14.62, 0.72, 0.46, "clock", 0x4f2e18, lit);
  board("W", -8, 1.06, 12.65, 1.65, 1.46, "dark", 0x24282a, glaze);

  box(-14.5, 3.69, 8.95, 13, 0.57, 0.5, 0xd3cfc9);
  for (const x of [-19.2, -15.6, -12, -8.95]) {
    for (const z of [21.4, 23.4, 25.92]) lamp(x, z, 3.98, 0.25, 0.25);
    lamp(x, 17.8, 3.97, 0.3, 0.3);
  }
  // Two low risers and contrasting metal nosings at the elevator hall.
  for (let i = 0; i < 2; i++) {
    const h = ((i + 1) * base) / 2,
      z = 10.025 - i * 0.55;
    box(-13, h / 2, z, 10, h, 0.55, 0x594139, door);
    box(-13, h, z + 0.25, 10, 0.022, 0.05, 0xd3cdc2, metal);
  }
  exitSign("S", -18.35, 1.09, 9.22);
  exitSign("W", -8, 1.04, 10.3);
  entranceStair(
    data.facilities.find((f) => f.id === "hall-stair"),
    parts,
  );
  entranceDisplay(parts);
}

function liftLobby(data, { slab, wall, board, box, rod, panel, exitSign, lamp }) {
  slab(-18, -9.7, -8, 9.2);
  slab(-8, -3.95, -7.5, 3.95);
  wall("E", -18, 1.45, 15.5);
  wall("S", -13, -9.7, 10);
  wall("W", -8, -6.825, 5.75);
  wall("W", -8, 4.875, 1.85);
  wall("S", -7.75, -3.95, 0.5);
  wall("N", -7.75, 3.95, 0.5);
  wall("W", -7.5, 0, 7.9);
  board("S", -11.74, 0.67, -9.7, 5.37, 2.86, "honours");
  board("E", -18, 1.26, -2.16, 4.2, 1.95, "red");
  board("E", -18, 1.01, -5.43, 0.87, 2.06, "plan");
  board("E", -18, 1.15, 4.09, 2.92, 1.54, "notice");
  for (const f of data.facilities.filter((f) => f.kind === "lift")) {
    const z = f.z;
    liftSign({ box, rod }, -7.59, z, f);
    panel("W", -7.535, base, z, 1.92, 2.77, 0x97968f, metal, "steel");
    box(-7.546, 1.68, z, 0.016, 2.72, 0.012, 0x262323);
    for (const s of [-1, 1]) {
      box(-7.714, 1.85, z + s * 1.107, 0.404, 3.06, 0.291, 0x97876d);
      panel("W", -7.92, base, z + s * 1.107, 0.294, 3.06, 0xc3af8a, 0, "granite");
    }
    box(-7.715, 3.205, z, 0.41, 0.355, 1.96, 0xb8a98d);
    panel("W", -7.924, 3.03, z, 1.96, 0.35, 0xb8a98d, 0, "stone");
    board("W", -7.5, 1.33, z - Math.sign(z) * 1.43, 0.21, 0.96, "call", chrome, metal);
  }
  board("W", -7.5, 2.39, 0, 1.07, 0.79, "plan");
  // Recessed perimeter lighting and an open frame towards the west offices.
  for (const x of [-17.49, -8.51]) {
    box(x, 3.86, -0.5, 0.55, 0.224, 17.6, 0xdddcd7);
    box(x, 3.74, -0.5, 0.084, 0.02, 17.6, 0xfffff3, lit);
  }
  for (const z of [-9.22, 8.25]) box(-13, 3.74, z, 9, 0.03, 0.08, 0xfffef4, lit);
  for (const z of [-6, 0, 6]) lamp(-13, z, 3.98, 0.78, 0.73);
  for (const z of [-9.57, -6.43]) {
    box(-18, 1.84, z, 0.235, 3.04, 0.209, chrome, metal);
    rod([-18.03, 1.29, z], [-18.03, 2.25, z], 0.034, chrome, metal);
  }
  box(-18, 3.65, -8, 0.42, 0.66, 3.4, white);
  panel("W", -8.015, base, -8, 2.06, 2.64, 0x303437, metal);
  for (const dz of [-0.47, 0.47]) {
    panel("W", -8.03, base + 0.04, -8 + dz, 0.91, 2.53, 0x594139, door);
    panel("W", -8.04, 1.09, -8 + dz, 0.91, 0.078, 0x992022);
  }
  exitSign("W", -8, 3.21, -8);
  exitSign("E", -18, 0.86, -5.08);
}

// The office leaves have a raised arch, a single glazed light and a latch on
// the left (IMG_2175 00:18 and IMG_2182 00:42). All faces use door-local axes.
function officeLeaf(room, index, { box, panel, quad }) {
  const { doorX: x, doorZ: z, id } = room;
  const face = { south: "S", north: "N", east: "E", west: "W" }[room.doorSide];
  const [nx, nz] = normals[face];
  const pos = (u, y, d) => [x + nx * d + nz * u, base + y, z + nz * d - nx * u];
  const part = (u, y, d, w, h, t, c, k = door) =>
    box(...pos(u, y, d), nx ? t : w, h, nx ? w : t, c, k, id);
  const label = (u, y, d, w, h, tex, c = white, k = 0) =>
    panel(face, ...pos(u, y, d), w, h, c, k, tex, id);
  const red = id === "6811" || id === "6813" || id === "6209",
    skin = red ? 0x83322b : 0x16403e;
  const edge = red ? 0x5b1c1a : 0x102b2a,
    bevel = red ? 0x994539 : 0x265350;
  part(0, 1.324, 0.033, 1.33, 2.648, 0.064, 0x433932, 0);
  part(0, 1.286, 0.067, 1.152, 2.57, 0.059, skin);
  for (const d of [-1, 1]) {
    part(d * 0.613, 1.321, 0.084, 0.088, 2.642, 0.086, red ? 0xe2ddce : skin);
    part(d * 0.57, 1.303, 0.117, 0.016, 2.606, 0.025, edge);
    part(d * 0.647, 1.315, 0.131, 0.014, 2.63, 0.015, red ? 0xf2e8de : bevel);
    for (const a of [0.118, 0.281]) {
      part(a * d, 0.733, 0.099, 0.128, 0.92, 0.023, edge);
      part(a * d, 0.733, 0.113, 0.104, 0.89, 0.018, skin);
      part(a * d, 0.733, 0.122, 0.07, 0.844, 0.01, bevel);
    }
    part(d * 0.35, 1.792, 0.103, 0.021, 0.798, 0.024, edge);
    part(d * 0.331, 1.794, 0.111, 0.011, 0.785, 0.024, bevel);
  }
  part(0, 2.612, 0.084, 1.312, 0.092, 0.091, red ? 0xe2ddce : skin);
  part(0, 2.56, 0.119, 1.134, 0.02, 0.019, edge);
  for (let j = 0; j < 18; j++) {
    const ring = (i, r) =>
      pos(
        Math.sin(Math.PI * (i / 18 - 0.5)) * 0.35 * r,
        2.19 + 0.22 * Math.sin((Math.PI * i) / 18) * r,
        0.118,
      );
    for (const [a, b, c] of [
      [1, 0.937, edge],
      [0.937, 0.903, bevel],
    ])
      quad(ring(j, a), ring(j + 1, a), ring(j + 1, b), ring(j, b), c, door, null, id);
  }
  part(0, 1.396, 0.109, 0.703, 0.027, 0.027, edge);
  part(0, 1.698, 0.119, 0.384, 0.367, 0.037, edge);
  part(0, 1.698, 0.141, 0.358, 0.341, 0.017, bevel);
  part(0, 1.698, 0.15, 0.327, 0.308, 0.008, room.floor > 5 ? 0xf1cd98 : 0xd6d7c3, glaze);
  part(0, 1.841, 0.163, 0.327, 0.02, 0.022, 0x817363);
  part(-0.146, 1.698, 0.16, 0.025, 0.3, 0.022, 0x917a5a);
  part(-0.469, 1.12, 0.137, 0.089, 0.301, 0.052, 0xbcb6a6, metal);
  part(-0.46, 1.179, 0.184, 0.052, 0.054, 0.081, 0xa09b98, metal);
  part(-0.38, 1.18, 0.225, 0.219, 0.034, 0.041, 0xb5b3a5, metal);
  part(-0.47, 1.044, 0.164, 0.02, 0.044, 0.01, 0x302922);
  part(0, 0.013, 0.098, 1.26, 0.026, 0.176, chrome, metal);
  if (!room.unmarked) {
    const w = room.brass ? 0.465 : 0.749,
      h = room.brass ? 0.17 : 0.292;
    part(0, 2.94, 0.025, w + 0.014, h + 0.015, 0.049, 0xa29a91);
    label(0, 2.94 - h * 0.5, 0.053, w, h, index, blue);
    if (room.floor >= 6) {
      part(-0.895, 1.909, 0.026, 0.406, 0.421, 0.037, 0x858079, metal);
      label(-0.895, 1.708, 0.05, 0.389, 0.401, "schedule");
      label(-0.895, 2.014, 0.054, 0.389, 0.102, "mini-" + index);
      part(-0.804, 1.344, 0.055, 0.078, 0.153, 0.071, 0x2a2826);
    }
  }
}

function roomDoors(data, parts, start = 0) {
  const { box, panel } = parts;
  data.rooms.forEach((room, i) => {
    const index = start + i;
    const { doorX: x, doorZ: z, id } = room;
    const upper = data.building.floor > 1;
    if (upper && id === "6207") {
      box(x, 1.723, z - 0.051, 1.95, 2.804, 0.1, 0x5a331c, door, id);
      for (const sign of [-1, 1]) {
        box(x + sign * 0.45, 1.67, z - 0.111, 0.889, 2.68, 0.05, 0x743f21, door, id);
        box(x + sign * 0.119, 1.63, z - 0.184, 0.042, 0.735, 0.055, chrome, metal, id);
      }
      if (!room.unmarked) panel("N", x, 3.22, z - 0.04, 0.76, 0.29, blue, 0, index, id);
      return;
    }
    if (
      upper &&
      !id.startsWith("wc-") &&
      id !== "西6624" &&
      id !== "西6505" &&
      !(room.zone === "west" && data.building.floor === 3)
    )
      return officeLeaf(room, index, parts);
    if (upper && ["east", "west"].includes(room.doorSide)) {
      const facing = room.doorSide === "east" ? 1 : -1,
        face = facing > 0 ? "E" : "W";
      const w = id === "西6624" ? 2.25 : 1.24;
      box(x + facing * 0.074, 1.66, z, 0.16, 2.68, w + 0.15, 0x453937, door, id);
      panel(
        face,
        x + facing * 0.161,
        base,
        z,
        w,
        2.58,
        0x283c43,
        door,
        id === "西6624" ? "studyDoor" : "teal",
        id,
      );
      if (!room.unmarked)
        panel(face, x + facing * 0.09, 3.12, z, 0.76, 0.3, blue, 0, index, id);
      return;
    }
    const dir = room.doorSide === "south" ? 1 : -1;
    const face = dir > 0 ? "S" : "N";
    const wood =
      (upper &&
        ((room.zone === "west" && [2, 3].includes(data.building.floor)) ||
          id === "西6505" ||
          id === "6813")) ||
      id === "6102" ||
      id === "西6115";
    const wc = id.startsWith("wc-");
    const color = wc ? 0xd5c4ac : wood ? 0x522f26 : 0x1c364c;
    const casing = wood && upper ? 0x986633 : wc ? 0xe1e0d8 : wood ? 0x764535 : 0x2b4258;
    const w = id === "西6111" || id === "西6109" ? 1.02 : 1.19;
    const frame = (u, v, width, height, offset, depth, tone, kind = door) =>
      box(
        x + dir * u,
        base + v + height / 2,
        z + dir * offset,
        width,
        height,
        depth,
        tone,
        kind,
        id,
      );
    frame(0, 0, w, 2.65, 0.057, 0.087, color);
    for (const s of [-1, 1]) {
      frame(s * (w / 2 - 0.025), 0, 0.094, 2.68, 0.098, 0.13, casing);
      frame(
        s * (w / 2 - 0.087),
        0,
        0.026,
        2.61,
        0.129,
        0.043,
        wood ? 0x936951 : 0x415366,
      );
      if (!wc)
        for (const [bottom, h] of [
          [0.21, 0.6],
          [0.99, 0.94],
          [2.09, 0.29],
        ]) {
          frame(
            s * w * 0.205,
            bottom,
            w * 0.319,
            h,
            0.111,
            0.02,
            wood ? 0x36201b : 0x132638,
          );
          frame(s * w * 0.205, bottom + 0.029, w * 0.275, h - 0.057, 0.13, 0.027, color);
          frame(
            s * w * 0.205,
            bottom + h - 0.038,
            w * 0.283,
            0.015,
            0.141,
            0.013,
            casing,
          );
        }
    }
    frame(0, 2.58, w + 0.045, 0.115, 0.096, 0.141, casing);
    frame(0, 0.016, w, 0.033, 0.095, 0.141, chrome, metal);
    frame(0.37, 1.01, 0.063, 0.285, 0.169, 0.033, 0x98866a, metal);
    frame(0.306, 1.18, 0.198, 0.036, 0.214, 0.063, 0xc4af86, metal);
    frame(0, 1.72, 0.034, 0.034, 0.173, 0.03, chrome, metal);
    if (!room.unmarked) {
      if (room.brass) {
        panel(face, x, base + 2.76, z + 0.103 * dir, 0.49, 0.165, 0xc6aa65, 0, index, id);
      } else {
        frame(0, 2.775, 0.78, 0.313, 0.071, 0.056, white);
        panel(face, x, base + 2.78, z + 0.103 * dir, 0.766, 0.301, blue, 0, index, id);
      }
    }
    if (wc) {
      const women = id.endsWith("-women");
      frame(0, 1.28, 0.39, 0.49, 0.196, 0.018, women ? 0xa23952 : blue, 0);
      frame(0, 1.655, 0.066, 0.067, 0.212, 0.009, white, 0);
      frame(0, 1.448, 0.102, 0.176, 0.212, 0.009, white, 0);
      for (const s of [-1, 1]) {
        frame(s * 0.031, 1.337, 0.036, 0.119, 0.212, 0.009, white, 0);
        frame(s * 0.084, 1.482, 0.032, 0.142, 0.212, 0.009, white, 0);
      }
      if (women)
        for (let i = 0; i < 6; i++)
          frame(0, 1.431 + i * 0.02, 0.198 - 0.016 * i, 0.021, 0.215, 0.009, white, 0);
    }
  });
}

function westWing({ slab, wall, box, rod, panel, board, lamp, exitSign }) {
  slab(-56, -9.7, -18, -6.3, base, 0xe1cea8);
  wall("S", -37, -9.7, 38);
  wall("N", -37, -6.3, 38);
  for (let i = 0; i < 8; i++)
    lamp(-53 + i * 4.5, -8, 3.98, 0.78, 0.74, i !== 0 && i !== 7);
  for (const z of [-9.65, -6.35]) box(-37, 0.402, z, 38, 0.164, 0.1, 0x693631, door);
  for (const x of [-53.6, -42.1, -30.8, -21.83]) exitSign("S", x, 0.91, -9.58);
  for (const x of [-49.15, -36.24, -27.9, -20.95]) {
    board(
      "S",
      x,
      1.32,
      -9.7,
      x === -49.15 ? 5.86 : 2.39,
      1.86,
      x === -49.15 ? "chart" : "mural",
    );
  }
  for (const x of [
    -53.54, -49.69, -45.9, -43.42, -38.28, -34.57, -30.88, -27.73, -24.24, -20.87,
  ]) {
    // West wing has individual, vertical red-and-blue notice frames.
    for (const dx of [-0.49, 0.49]) {
      const u = x + dx;
      board("N", u, 1.52, -6.3, 0.85, 1.45, null, 0xf6f1e9);
      panel("N", u, 2.8, -6.382, 0.846, 0.172, 0xa23e47);
      panel("N", u, 1.52, -6.382, 0.846, 0.075, 0x344982);
      panel("N", u + 0.096, 2.26, -6.382, 0.48, 0.32, 0x848e99, 0, "notice");
      for (let i = 0; i < 7; i++)
        panel(
          "N",
          u + Math.cos(x) * 0.034,
          1.78 + i * 0.061,
          -6.382,
          0.49 + 0.083 * Math.sin(i + x),
          0.018,
          0x858687,
        );
    }
  }
  slab(-68.65, -17, -56, 1, base, 0xb4aba1);
  slab(-64.5, -19.5, -56, -17);
  wall("W", -56, -14.6, 9.8);
  wall("W", -56, -2.65, 7.3);
  wall("N", -62.32, 1, 12.65);
  wall("E", -68.65, -8, 18);
  wall("S", -66.575, -17, 4.15);
  wall("E", -64.5, -18.25, 2.5);
  wall("S", -60.25, -19.5, 8.5);
  panel("E", -68.61, 0.35, -6.26, 4.74, 3.36, 0x2f3741, glaze, "exit");
  panel("E", -68.58, 0.35, -9.82, 2.13, 3.36, 0x344051, glaze, "window");
  for (const z of [-10.97, -9.81, -8.67])
    box(-68.53, 1.97, z, 0.089, 3.3, 0.083, chrome, metal);
  for (const y of [0.36, 3.22]) box(-68.53, y, -9.82, 0.089, 0.085, 2.33, chrome, metal);
  exitSign("E", -68.6, 3.04, -8.54);
  lamp(-58.21, -17.21, 3.98, 0.73, 0.73);
  for (let i = 0; i < 13; i++) {
    const x = -60.62 - i * 0.51,
      h = 0.24 + i * 0.219;
    box(x, base + h / 2, -12.93, 0.52, h, 4.76, 0xb0a28e);
    box(x, base + h, -12.93, 0.54, 0.041, 4.79, 0xd5c8b5);
  }
  for (let i = 0; i < 26; i++)
    box(-61.5 - 0.264 * i, 2.09, -10.48, 0.139, 3.58, 0.16, 0x915933, door);
  rod([-60.47, 1.38, -11.1], [-67.1, 4.24, -11.1], 0.061, 0x825030, door);
}

function eastWing({ slab, wall, box, board, rod, panel, lamp, exitSign }) {
  slab(-8, 5.8, 59.65, 9.2);
  wall("N", 25.825, 9.2, 67.65);
  wall("S", 25.825, 5.8, 67.65);
  wall("W", 59.65, 7.5, 3.4);
  for (let i = 0; i < 15; i++) lamp(-5 + i * 4.5, 7.5, 3.98, 0.84, 0.77, i < 5 || i > 11);
  // Surface-mounted conduit, detector bases and the small cameras above
  // the classroom doors visible beyond the wooden partitions.
  box(26.8, 3.88, 5.86, 47.4, 0.045, 0.041, 0xdddcd8);
  for (const x of [9.82, 23.4, 40.6, 49.3]) {
    rod([x, 3.96, 7.5], [x, 3.89, 7.5], 0.146, 0xd4d2cc, 0, 12);
    box(x, 3.89, 7.5, 0.155, 0.03, 0.155, 0xa3a09b);
    box(x, 3.69, 5.9, 0.112, 0.38, 0.12, 0xd7d5ce);
    box(x, 3.46, 5.99, 0.21, 0.125, 0.324, 0xc8c7c4);
    box(x, 3.38, 6.086, 0.152, 0.087, 0.13, 0x535555, glaze);
  }
  for (const [face, z] of [
    ["S", 5.825],
    ["N", 9.175],
  ]) {
    for (let i = 0; i < 10; i++)
      panel(face, -7.47 + i * 1.052, base, z, 1.061, 3.66, 0xcb9673, 0, "timber");
  }
  for (const x of [-6.68, -5.35, -4.02])
    for (const y of [1.61, 2.42]) {
      board("S", x, y - 0.001, 5.83, 1.15, 0.72, "award", 0xbca274, metal);
    }
  board("N", 0.74, 1.12, 9.17, 2.9, 2.14, "lab");
  for (const x of [2.96, 51.6]) {
    box(x, 3.58, 7.5, 0.18, 0.797, 3.39, blue);
    for (const face of ["E", "W"])
      panel(
        face,
        x + (face === "E" ? 0.098 : -0.098),
        3.2,
        7.5,
        3.38,
        0.755,
        blue,
        0,
        "lintel",
      );
    for (const z of [5.98, 9.02]) {
      box(x, 1.76, z, 0.146, 2.88, 0.07, chrome, metal);
      rod([x - 0.16, 1.17, z], [x - 0.16, 2.09, z], 0.023, chrome, metal, 6);
      box(x, 1.49, z, 0.243, 0.08, 0.11, blue, glaze);
    }
  }
  board("S", 12.65, 0.98, 5.8, 5.86, 2.07, "mural");
  for (const [face, z, xs] of [
    ["N", 9.2, [7.42, 11.08, 14.78, 18.47, 29.82, 33.5, 37.21, 40.93]],
    ["S", 5.8, [5.61, 20.79, 27.59, 31.62, 35.61, 39.63, 43.6, 47.57]],
  ]) {
    for (const [i, x] of xs.entries())
      board(face, x, 1.21, z, 3.08, 1.86, i % 3 === 1 ? "notice" : "paper");
  }
  for (const x of [4.8, 14.59, 28.34, 38.07, 49.15]) exitSign("N", x, 0.92, 9.17);
  panel("W", 59.61, base, 7.5, 3.21, 3.25, 0x34414a, glaze, "exit");
  for (const z of [6.02, 7.5, 8.99])
    box(59.51, 1.93, z, 0.089, 3.25, 0.085, chrome, metal);
  exitSign("W", 59.53, 3.36, 7.5);
  panel("S", 56.5, base, 5.83, 2.5, 2.86, 0x353638, metal);
  panel("S", 56.5, 1.62, 5.85, 2.5, 0.095, 0x843c30);
}

// The cutaway map keeps its small selectable solids. Allocate the interior,
// its photo sheet and its reflection pass only on entry to a walk.
// The local floor stays at y=.32. Offset the actual lobby for the next floor
// when a flight is in use, preserving the positions of the doors and lifts.
function raised(mesh, dy) {
  const move = ([x, y, z]) => [x, y + dy, z];
  return {
    quad: (a, b, c, d, ...rest) => mesh.quad(move(a), move(b), move(c), move(d), ...rest),
    rod: (a, b, ...rest) => mesh.rod(move(a), move(b), ...rest),
    box: (x, y, z, ...rest) => mesh.box(x, y + dy, z, ...rest),
  };
}

export function createCollegeInterior(THREE, canvas, data, redraw) {
  const scene = new THREE.Scene();
  const shell = indoorMesh(THREE),
    tiles = indoorMesh(THREE);
  const parts = fixtures(shell, tiles);
  const trip = data.passage;
  const stairs = trip && (trip.id === "central" || trip.id === "west");
  const low = stairs ? Math.min(trip.from, trip.to) : 0;
  const hall = trip?.id === "hall";
  const level = hall ? 1 : trip ? Math.max(2, low || trip.from) : data.building.floor;
  const signs = stairs ? [] : data.rooms;
  const levels = stairs ? [low, low + 1] : level > 1 ? [level] : [];
  const sliding = [],
    displays = [];
  if (hall) {
    const lower = roamFloor(1, trip.config);
    entranceHall(lower, parts);
    liftLobby(lower, parts);
  } else if (trip) {
    drawPassage(parts, trip);
    if (stairs)
      for (const n of levels) {
        const dy = (n - low) * rise;
        const f = dy ? fixtures(raised(shell, dy), raised(tiles, dy)) : parts;
        const west = trip.id === "west",
          d = roamFloor(n, trip.config);
        if (west) westLanding(f, n, true);
        else upperHall(d, f, true);
        const rooms = d.rooms.filter((r) =>
          west ? r.doorX <= -56 : r.doorX >= -8 && r.doorX <= 8,
        );
        roomDoors({ ...d, rooms }, f, signs.length);
        signs.push(...rooms);
        if (!west)
          for (const obj of d.building.furniture || []) drawFurniture(obj, base, f.box);
      }
    if (trip.id === "lift") {
      for (const s of [-1, 1]) {
        const leaf = indoorMesh(THREE);
        leaf.box(0, 1.685, s * 0.505, 0.072, 2.73, 0.998, 0xb7aea2, metal);
        for (const sign of [-1, 1])
          leaf.box(0, 1.685, s * 0.505 + sign * 0.494, 0.076, 2.73, 0.009, 0x433d37);
        sliding.push({ leaf, s });
      }
    }
  } else if (level > 1) upperInterior(data, parts);
  else {
    entranceHall(data, parts);
    liftLobby(data, parts);
    westWing(parts);
    eastWing(parts);
  }
  roomDoors(data, parts);
  for (const item of data.building.furniture || []) {
    drawFurniture(item, level > 1 ? base : groundHeight(item.z), parts.box);
  }
  const plates = trip && !stairs ? null : makeDoorplates(THREE, signs, levels);
  const lighting = indoorLighting(
    THREE,
    canvas,
    plates,
    redraw,
    level,
    data.finishUrl,
    trip,
  );
  for (const entry of sliding) {
    entry.mesh = entry.leaf.mesh(lighting.material);
    scene.add(entry.mesh);
  }
  if (trip?.id === "lift") {
    for (let i = 1; i <= 8; i++) {
      const display = indoorMesh(THREE);
      digit(display.box, i, 0.23, 2.22, -1.17);
      digit(display.box, i, 0.211, 2.24, 1.17);
      const obj = display.mesh(lighting.material);
      scene.add(obj);
      displays.push(obj);
    }
  }
  const interior = shell.mesh(lighting.material);
  const ground = tiles.mesh(lighting.material);
  scene.add(interior, ground);
  let extraLight;
  const adjacent = [];
  // Keep the two atlases and their lighting in local floor coordinates.
  // Render just the adjacent lobby, without loading a second complete floor.
  const other = level === 1 ? 2 : 1;
  const d =
    hall || (!trip && level <= 2) || (trip?.id === "central" && low === 2)
      ? roamFloor(other, trip?.config || data.roamConfig)
      : null;
  if (d?.roamModel) {
    const offset = (other === 2 ? 1 : -1) * (entranceRise - base);
    const walls = indoorMesh(THREE),
      paving = indoorMesh(THREE);
    const f = fixtures(walls, paving);
    const visibleRooms =
      other === 2 ? d.rooms.filter((r) => r.doorX >= -17 && r.doorX <= 8.9) : [];
    if (other === 2) {
      upperHall(d, f, true);
      drawFlights(f, -8, 0, base, 2);
      for (const item of d.building.furniture || []) drawFurniture(item, base, f.box);
      roomDoors({ ...d, rooms: visibleRooms }, f);
    } else {
      entranceHall(d, f);
      liftLobby(d, f);
    }
    const labels = other === 2 ? makeDoorplates(THREE, visibleRooms, [2]) : null;
    extraLight = indoorLighting(
      THREE,
      canvas,
      labels,
      redraw,
      other,
      data.adjacentFinishUrl,
    );
    extraLight.material.uniforms.deckOffset.value = offset;
    adjacent.push(walls.mesh(extraLight.material), paving.mesh(extraLight.material));
    for (const mesh of adjacent) {
      mesh.position.y = offset;
      scene.add(mesh);
    }
  }
  return {
    render(renderer, camera, open = 0, floorNumber = 1) {
      displays.forEach((obj, i) => (obj.visible = i + 1 === floorNumber));
      for (const entry of sliding) entry.mesh.position.z = entry.s * open;
      ground.visible = false;
      if (level === 2) for (const obj of adjacent) obj.visible = false;
      if (!trip || trip.id === "lift")
        lighting.reflect(
          renderer,
          scene,
          camera,
          level > 1 ? base : groundHeight(camera.position.z),
        );
      if (level === 2) for (const obj of adjacent) obj.visible = true;
      ground.visible = true;
      renderer.render(scene, camera);
    },
    pick(ray) {
      const hit = ray.intersectObject(interior)[0];
      return hit && interior.userData.doorAt(hit.faceIndex);
    },
    dispose() {
      for (const obj of scene.children) obj.geometry.dispose();
      extraLight?.dispose();
      lighting.dispose();
    },
  };
}
