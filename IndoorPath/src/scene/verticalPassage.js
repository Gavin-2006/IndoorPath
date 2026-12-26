import { carAt, liftCars } from "../data/liftCars.js";
import { finish } from "./indoorMesh.js";
import { entranceFlight, entranceRise } from "../services/walkSpace.js";
import {
  arrival,
  destinations,
  landingOffset,
  stairLanding,
} from "../services/roamFloors.js";

import { drawFlights, rise, run } from "./stairwell.js";
const { metal, lit } = finish;
const half = rise / 2,
  steel = 0xb2b2af,
  ivory = 0xf2f0ed;
const clamp = (v) => Math.min(1, Math.max(0, v));
const smooth = (v) => clamp(v) ** 2 * (3 - 2 * clamp(v));
const pi = Math.PI;

export function drawPassage(p, trip) {
  // The hall shares its mesh with both floors. It has no separate shaft.
  if (trip.id === "hall") return;
  const { box, panel, lamp, rod, wall } = p;
  if (trip.id !== "lift") {
    const low = Math.min(trip.from, trip.to),
      west = trip.id === "west";
    return drawFlights(p, west ? -60.5 : -8, west ? -13 : 0, 0.32, low, west, low + 1);
  }
  const lobbyEnd = trip.to === 1 ? -10.5 : -8;
  p.slab(lobbyEnd, -5, 0, 5, 0.32, 0xc7c5c1);
  p.slab(0, -1.37, 2.9, 1.37, 0.32, 0x696761, 3.3);
  // The camera turns inside the car after the doors close. The opposite
  // wall seen on the way out must match the destination and the chosen car.
  const offset = -trip.arrival.z;
  if (trip.to === 1) {
    wall("E", lobbyEnd, 0, 10);
    p.board("E", lobbyEnd, 1.26, offset - 2.16, 4.2, 1.95, "faculty");
    p.board("E", lobbyEnd, 1.15, offset + 4.09, 2.92, 1.54, "research");
  } else {
    wall("E", lobbyEnd, (offset - 7.5) / 2, 2.5 + offset);
    wall("E", lobbyEnd, (offset + 7.5) / 2, 2.5 - offset);
    drawFlights(p, lobbyEnd, offset, 0.32, trip.to);
    p.exitSign("E", lobbyEnd + 0.09, 0.87, offset - 2.85);
  }
  for (const s of [-1, 1]) lamp(-4, s * 2.1, 3.98, 0.84, 0.78);
  for (const side of [-1, 1]) {
    for (let j = 0; j < 3; j++)
      box(0.028, 0.334, side * (0.07 + j * 0.16), 0.32, 0.013, 0.019, steel, metal);
    box(-0.311, 1.67, side * 1.47, 0.13, 0.71, 0.14, steel, metal);
    box(-0.38, 1.8, side * 1.47, 0.021, 0.23, 0.126, 0x252628);
    digit(box, trip.from, -0.394, 1.8, side * 1.47, 0.8, -1);
    box(-0.399, 1.52, side * 1.47, 0.02, 0.07, 0.069, 0xe3ded6, metal);
  }
  lamp(1.44, 0, 3.28, 1.94, 1.57);
  for (const s of [-1, 1]) {
    box(lobbyEnd / 2, 2, 5 * s, -lobbyEnd, 4, 0.1, ivory);
    box(-0.14, 1.95, 2.5 * s, 0.28, 3.35, 3, ivory);
    panel("W", -0.3, 0.32, s * 1.16, 0.32, 3, 0xb6a284, 0, "marble");
    box(1.45, 1.79, s * 1.38, 2.94, 3, 0.08, 0xaaa7a2, metal);
    for (let i = 0; i < 4; i++)
      box(i * 0.72 + 0.025, 1.79, s * 1.333, 0.011, 3, 0.012, 0x454646);
    rod([0.29, 1.3, s * 1.23], [2.73, 1.3, s * 1.23], 0.036, steel, metal);
    box(0.08, 1.76, s * 1.18, 0.13, 2.94, 0.34, 0x9b9a96, metal);
    panel("E", 0.155, 0.36, s * 1.19, 0.32, 2.81, steel, metal, "brushed");
    box(0.18, 1.78, s * 1.02, 0.062, 2.92, 0.034, 0x4a493d, metal);
    box(0.14, 3.12, s * 0.52, 0.15, 0.2, 1.04, 0x9b9a96, metal);
  }
  box(0, 3.47, 0, 0.4, 0.87, 2.71, ivory);
  box(2.93, 1.8, 0, 0.08, 3, 2.75, 0x999991, metal);
  panel("W", 2.87, 0.41, 0, 2.61, 2.79, steel, metal, "brushed");
  rod([2.76, 1.3, -1.27], [2.76, 1.3, 1.27], 0.038, steel, metal);
  box(0.177, 1.82, -1.17, 0.063, 1.23, 0.265, 0x5e5752, metal);
  for (let j = 0; j < 8; j++)
    box(
      0.214,
      1.41 + 0.12 * Math.floor(j / 2),
      -1.11 - 0.12 * (j % 2),
      0.025,
      0.079,
      0.073,
      !trip.boarding && j === trip.to - 1 ? 0xffc675 : steel,
      !trip.boarding && j === trip.to - 1 ? lit : metal,
    );
  box(0.211, 2.22, -1.17, 0.02, 0.22, 0.192, 0x231e1c);
  box(0.188, 2.24, 1.17, 0.025, 0.37, 0.189, 0x282625);
  box(0.22, 1.61, 1.17, 0.04, 0.069, 0.147, 0xeac176, metal);
}

export function journey(id, from, to, config, side = 1, curve, turnAtLanding = false) {
  const car = id === "lift" ? carAt(side) : liftCars.includes(id) ? id : null;
  if (!destinations(car || id, from, config).includes(to)) return null;
  if (car) {
    id = "lift";
    side = car === "lift-a" ? -1 : 1;
  }
  const up = to > from,
    delta = to - from;
  const steps = id === "hall" && entranceFlight(curve);
  const centers =
    steps &&
    steps.map(({ left, right }) => ({
      x: (left.x + right.x) / 2,
      z: (left.z + right.z) / 2,
    }));
  if (centers) {
    centers.unshift({ x: -19.3, z: 21 }, { x: -19.3, z: 20.5 });
    centers.push({ x: -11, z: 8.5 }, { x: -11, z: 8 }, { x: -11, z: 7.5 });
  }
  const baseDuration =
    id === "lift"
      ? 6.8 + Math.abs(delta) * 0.85
      : id === "hall"
        ? 9.3
        : turnAtLanding
          ? 9.2
          : 7.2;
  const stairX = id === "west" ? -60.5 : -8,
    stairZ = id === "west" ? -13 : 0;
  // Stretch only the last metre of level floor, keeping tread timing and the
  // U-turn on intermediate storeys unchanged.
  const cm = id === "lift" || turnAtLanding ? 0 : landingOffset(to, id, config);
  const landing = id === "lift" ? arrival(to, id, side) : stairLanding(to, id, from, cm);
  const tail = centers ? 2 / (centers.length - 1) : 0.38 / (1.1 + run);
  const duration = baseDuration * (1 + (tail * cm) / 100);
  function sample(progress, approach) {
    // Round the landing on foot before the next flight of a continuous climb.
    if (turnAtLanding && id !== "lift" && id !== "hall" && progress * duration > 7.2) {
      const t = clamp((progress * duration - 7.2) / 2),
        angle = pi * t;
      return {
        x: stairX + 1.1 + 1.26 * Math.sin(angle),
        z: stairZ + (up ? -1 : 1) * 1.26 * Math.cos(angle),
        eye: 2.09 + (up ? rise : 0),
        yaw: pi / 2 + (up ? angle : -angle),
        pitch: up ? -0.139 : -0.419,
      };
    }
    const elapsed =
      (progress * duration) /
      (turnAtLanding && id !== "lift" && id !== "hall" ? 7.2 : baseDuration);
    const extra = cm
      ? (cm / 100) * clamp((elapsed - 1 + tail) / (tail * (1 + cm / 100)))
      : 0;
    const t = clamp(elapsed - extra * tail),
      u = up ? t : 1 - t;
    if (id === "lift") {
      const time = t * duration,
        remaining = duration - time;
      const entry = smooth((time - 0.78) / 1.7),
        exit = 1 - smooth(remaining / 1.7);
      const open =
        smooth(time / 0.85) * (1 - smooth((time - 2.45) / 0.85)) +
        smooth((2.7 - remaining) / 0.92);
      const floor = from + Math.round(delta * smooth((time - 3.33) / (duration - 6.13)));
      return {
        x: -2.4 + 4.22 * entry - 4.1 * exit,
        z: 0,
        eye: 2.09,
        yaw: pi / 2 + pi * smooth((time - 1.94) / 1.47),
        pitch: -0.08,
        open,
        floor,
      };
    }
    if (steps) {
      const a = u * (centers.length - 1),
        i = Math.min(Math.floor(a), centers.length - 2),
        f = a - i;
      const start = centers[i],
        end = centers[i + 1];
      const prev = centers[Math.max(0, i - 1)],
        next = centers[Math.min(centers.length - 1, i + 2)];
      const yaw = Math.atan2(
        (end.x - prev.x) * (1 - f) + (next.x - start.x) * f,
        (prev.z - end.z) * (1 - f) + (start.z - next.z) * f,
      );
      const x = start.x + (end.x - start.x) * f;
      const z = start.z + (end.z - start.z) * f;
      const blend = approach ? 1 - smooth(t / 0.09) : 0;
      // Once both feet are on the gallery, face the open path into the lift lobby.
      const facing = yaw + (up ? landing.yaw * smooth((u - 0.895) / 0.105) : pi);
      const delta = (approach?.yaw ?? facing) - facing;
      const pitch = (up ? 0.14 : -0.44) * smooth(Math.min(u, 1 - u) / 0.13);
      return {
        x: x + blend * ((approach?.x ?? x) - centers[up ? 0 : centers.length - 1].x),
        z:
          z +
          (up ? -extra : extra) +
          blend * ((approach?.z ?? z) - centers[up ? 0 : centers.length - 1].z),
        eye: 1.77 + entranceRise * clamp((a - 2) / (steps.length - 1)),
        yaw: facing + blend * Math.atan2(Math.sin(delta), Math.cos(delta)),
        pitch: pitch + blend * ((approach?.pitch ?? pitch) - pitch),
      };
    }
    const turn = clamp((u - 0.38) / 0.24);
    // Finish aligning with the tread before reaching the first baluster.
    const d = clamp(Math.min(u, 1 - u) / 0.38);
    const x = 1.1 - (1.1 + run) * d - 1.07 * Math.sin(pi * turn);
    const height = half * clamp(-x / run);
    const turnYaw = smooth((u - 0.339) / 0.322);
    const face = up ? 1 : -1;
    // Approach from the actual joystick position / final route segment.
    // Keep the turn in front of the first post, never above the centre rail.
    const blend = approach ? 1 - smooth(t / 0.072) : 0;
    const dx = blend * (approach ? approach.x - stairX - 1.1 : 0);
    const dz = blend * (approach ? approach.z - stairZ - face * 1.26 : 0);
    const startYaw = up ? -pi / 2 : pi * 1.5;
    const deltaYaw = approach ? approach.yaw - startYaw : 0;
    return {
      x: stairX + (blend > 0 ? Math.max(0.16, x + dx) : x) + extra,
      z: stairZ + 1.26 * Math.cos(pi * turn) + dz,
      eye: 2.09 + (u <= 0.5 ? height : rise - height),
      yaw:
        -pi / 2 +
        pi * turnYaw +
        (up ? 0 : pi) +
        blend * Math.atan2(Math.sin(deltaYaw), Math.cos(deltaYaw)),
      pitch:
        (up ? -0.139 : -0.419) +
        (up ? -0.09 : 0.15) * Math.sin(pi * turnYaw) +
        blend * ((approach?.pitch ?? 0) + (up ? 0.139 : 0.419)) +
        0.056 * face * smooth((-x - 2.9) / 1.4) * (1 - Math.sin(pi * turnYaw)),
      travelled: t * 14.6 + extra,
    };
  }
  return { id, car, from, to, curve, duration, arrival: landing, sample, config };
}

// From the lobby the horizontal axis runs opposite to the one inside the car.
export function digit(box, n, x, y, z, scale = 1, facing = 1) {
  const pattern = [
    "",
    "bc",
    "abdeg",
    "abcdg",
    "bcfg",
    "acdfg",
    "acdefg",
    "abc",
    "abcdefg",
  ][n];
  for (const [i, [dx, dy]] of [
    [0, 1],
    [0.5, 0.5],
    [0.5, -0.5],
    [0, -1],
    [-0.5, -0.5],
    [-0.5, 0.5],
    [0, 0],
  ].entries()) {
    const on = pattern.includes("abcdefg"[i]);
    box(
      x,
      y + dy * 0.067 * scale,
      z - dx * 0.067 * scale * facing,
      0.006,
      (dx ? 0.063 : 0.01) * scale,
      (dx ? 0.01 : 0.064) * scale,
      on ? 0xff603b : 0x3f2c29,
      on ? lit : 0,
    );
  }
}
