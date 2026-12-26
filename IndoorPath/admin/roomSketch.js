import { roomOutline } from "../src/services/floorGeometry.js";
import { rectangle } from "./roomPosition.js";

const same = (a, b) => a.x === b.x && a.z === b.z;

export function extendPath(points, target) {
  const last = points.at(-1);
  if (!last) return [target];
  const horizontal =
    points.length === 1
      ? Math.abs(last.x - target.x) >= Math.abs(last.z - target.z)
      : points.at(-2).x === last.x;
  const next = horizontal ? { x: target.x, z: last.z } : { x: last.x, z: target.z };
  return same(next, last) ? points : [...points, next];
}

// Align the last two walls with the first point, including a missing right-angle bend.
export function closePath(points) {
  if (points.length < 3) return null;
  const path = [...points];
  const a = path[0],
    b = path.at(-1);
  if (!same(a, b)) {
    if (a.x !== b.x && a.z !== b.z) {
      path.push(path.at(-2).x === b.x ? { x: a.x, z: b.z } : { x: b.x, z: a.z });
    }
  } else path.pop();
  // Drop intermediate points on a straight wall only when they don't backtrack.
  for (let i = path.length - 1; i >= 0 && path.length >= 4; i--) {
    const u = path.at(i - 1),
      v = path[i],
      w = path[(i + 1) % path.length];
    if (
      (u.x === v.x && v.x === w.x && (v.z - u.z) * (w.z - v.z) > 0) ||
      (u.z === v.z && v.z === w.z && (v.x - u.x) * (w.x - v.x) > 0)
    )
      path.splice(i, 1);
  }
  return footprint(path);
}

export function wallsOf(points) {
  return points.map((a, i) => {
    const b = points[(i + 1) % points.length];
    return {
      a,
      b,
      left: Math.min(a.x, b.x),
      right: Math.max(a.x, b.x),
      top: Math.min(a.z, b.z),
      bottom: Math.max(a.z, b.z),
    };
  });
}

export function footprint(points) {
  const n = points.length;
  if (n < 4 || n > 48 || n % 2 !== 0) return null;
  const walls = wallsOf(points);
  let area = 0;
  for (const [i, w] of walls.entries()) {
    const { a, b, left, right, top, bottom } = w;
    if (
      (left === right) === (top === bottom) ||
      (left === right) === (walls.at(i - 1).left === walls.at(i - 1).right)
    )
      return null;
    for (let j = i + 2; j < n; j++) {
      if (!i && j === n - 1) continue;
      const other = walls[j];
      if (
        left <= other.right &&
        right >= other.left &&
        top <= other.bottom &&
        bottom >= other.top
      )
        return null;
    }
    area += a.x * b.z - b.x * a.z;
  }
  const xs = [...new Set(points.map((p) => p.x))].sort((a, b) => a - b);
  const zs = points.map((p) => p.z);
  const shape = rectangle(
    { x: xs[0], z: Math.min(...zs) },
    { x: xs.at(-1), z: Math.max(...zs) },
  );
  if (n === 4) return shape;
  // The preview uses the same vertical strips as RoomOutline on the server.
  const parts = [];
  for (let i = 1; i < xs.length; i++) {
    const l = xs[i - 1],
      r = xs[i];
    const ys = walls
      .filter((w) => w.top === w.bottom && w.left <= l && w.right >= r)
      .map((w) => w.top)
      .sort((a, b) => a - b);
    for (let j = 0; j < ys.length; j += 2)
      parts.push(rectangle({ x: l, z: ys[j] }, { x: r, z: ys[j + 1] }));
  }
  const label = parts.reduce((a, b) => (a.width * a.depth >= b.width * b.depth ? a : b));
  return {
    ...shape,
    outline: area > 0 ? points : [...points].reverse(),
    parts,
    labelX: label.x,
    labelZ: label.z,
  };
}

export function moveWall(room, index, point) {
  const outline = roomOutline(room);
  const next = (index + 1) % outline.length;
  const axis = outline[index].x === outline[next].x ? "x" : "z";
  return footprint(
    outline.map((p, i) =>
      i === index || i === next ? { ...p, [axis]: point[axis] } : p,
    ),
  );
}
