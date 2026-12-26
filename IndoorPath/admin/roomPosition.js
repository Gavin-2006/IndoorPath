import { roomOutline, roomParts } from "../src/services/floorGeometry.js";

// Floor-plan distances are relative. Keep the original precision of shared walls.
export function box(room) {
  return {
    x: room.x - room.width / 2,
    y: room.z - room.depth / 2,
    width: room.width,
    height: room.depth,
  };
}

export function snapCorner(point, walls, tolerance) {
  const result = { ...point };
  let dx = tolerance,
    dz = tolerance;
  for (const { x, y, width, height } of walls) {
    if (
      point.x < x - tolerance ||
      point.x > x + width + tolerance ||
      point.z < y - tolerance ||
      point.z > y + height + tolerance
    )
      continue;
    for (const edge of [x, x + width]) {
      const distance = Math.abs(edge - point.x);
      if (distance < dx) {
        result.x = edge;
        dx = distance;
      }
    }
    for (const edge of [y, y + height]) {
      const distance = Math.abs(edge - point.z);
      if (distance < dz) {
        result.z = edge;
        dz = distance;
      }
    }
  }
  return result;
}

export function rectangle(a, b) {
  return {
    x: (a.x + b.x) / 2,
    z: (a.z + b.z) / 2,
    width: Math.abs(a.x - b.x),
    depth: Math.abs(a.z - b.z),
  };
}

export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
export const measure = (n) => Number(n.toFixed(2));

export function doorOnWall(room, point, tolerance = Infinity) {
  const points = roomOutline(room);
  let closest = null;
  for (const [i, a] of points.entries()) {
    const b = points[(i + 1) % points.length];
    const doorX = clamp(point.x, Math.min(a.x, b.x), Math.max(a.x, b.x));
    const doorZ = clamp(point.z, Math.min(a.z, b.z), Math.max(a.z, b.z));
    const doorSide =
      a.z === b.z ? (a.x < b.x ? "north" : "south") : a.z < b.z ? "east" : "west";
    const distance = Math.hypot(doorX - point.x, doorZ - point.z);
    if (distance < tolerance) {
      tolerance = distance;
      closest = { doorSide, doorX, doorZ };
    }
  }
  return closest;
}

export function nearestNode(floor, x, z) {
  let closest,
    distance = Infinity;
  for (const node of floor.nodes) {
    if (node.navigationDisabled) continue;
    const length = Math.hypot(node.x - x, node.z - z);
    if (length < distance) {
      distance = length;
      closest = node;
    }
  }
  return closest;
}

export function withDoor(floor, shape, point) {
  const door = doorOnWall(shape, point);
  // Sliding a door along a surveyed wall must not silently switch it to the opposite room.
  const sameWall =
    shape.doorSide === door.doorSide &&
    (["north", "south"].includes(door.doorSide)
      ? Math.abs(shape.doorZ - door.doorZ) < 1e-7
      : Math.abs(shape.doorX - door.doorX) < 1e-7);
  if (sameWall && shape.anchor) return { ...shape, ...door };
  const node = nearestNode(floor, door.doorX, door.doorZ);
  return { ...shape, ...door, anchor: node?.id || "", zone: node?.zone || shape.zone };
}

// Translate the door, label, outline and each 3D piece with the same affine transform.
export function transformRoom(room, next) {
  const { x, z, width, depth } = next;
  if (x === room.x && z === room.z && width === room.width && depth === room.depth)
    return { ...room };
  const sx = width / room.width,
    sz = depth / room.depth;
  const X = (u) => x + (u - room.x) * sx;
  const Z = (v) => z + (v - room.z) * sz;
  const result = { ...room, x, z, width, depth };
  if (room.curve) {
    result.curve = room.curve.map((p) => ({ x: X(p.x), z: Z(p.z) }));
    result.treadWidth = room.treadWidth * Math.min(sx, sz);
  }
  if (room.objectId) return result;
  result.doorX = X(room.doorX);
  result.doorZ = Z(room.doorZ);
  if (room.outline) result.outline = room.outline.map((p) => ({ x: X(p.x), z: Z(p.z) }));
  if (room.parts)
    result.parts = room.parts.map((p) => ({
      x: X(p.x),
      z: Z(p.z),
      width: p.width * sx,
      depth: p.depth * sz,
    }));
  if (room.labelX != null) result.labelX = X(room.labelX);
  if (room.labelZ != null) result.labelZ = Z(room.labelZ);
  return result;
}

export function moveRoom(room, dx, dz, bounds, walls = [], tolerance = 0) {
  const { x, y, width, height } = box(room);
  let sx = tolerance,
    sz = tolerance,
    snapX = 0,
    snapZ = 0;
  for (const w of walls) {
    if (y + dz <= w.y + w.height + tolerance && y + height + dz >= w.y - tolerance)
      for (const a of [x, x + width])
        for (const b of [w.x, w.x + w.width]) {
          const distance = b - a - dx;
          if (Math.abs(distance) < sx) {
            sx = Math.abs(distance);
            snapX = distance;
          }
        }
    if (x + dx <= w.x + w.width + tolerance && x + width + dx >= w.x - tolerance)
      for (const a of [y, y + height])
        for (const b of [w.y, w.y + w.height]) {
          const distance = b - a - dz;
          if (Math.abs(distance) < sz) {
            sz = Math.abs(distance);
            snapZ = distance;
          }
        }
  }
  return transformRoom(room, {
    x: clamp(room.x + dx + snapX, bounds.minX + width / 2, bounds.maxX - width / 2),
    z: clamp(room.z + dz + snapZ, bounds.minZ + height / 2, bounds.maxZ - height / 2),
    width,
    depth: height,
  });
}

export function resizeRoom(room, handle, p, bounds, min) {
  const { x, y, width, height } = box(room);
  const w = handle.includes("w") ? clamp(p.x, bounds.minX, x + width - min) : x;
  const e = handle.includes("e") ? clamp(p.x, x + min, bounds.maxX) : x + width;
  const n = handle.includes("n") ? clamp(p.z, bounds.minZ, y + height - min) : y;
  const s = handle.includes("s") ? clamp(p.z, y + min, bounds.maxZ) : y + height;
  return transformRoom(room, rectangle({ x: w, z: n }, { x: e, z: s }));
}

export function overlap(a, b) {
  return roomParts(a).some((p) =>
    roomParts(b).some(
      (q) =>
        Math.abs(p.x - q.x) < (p.width + q.width) / 2 - 1e-7 &&
        Math.abs(p.z - q.z) < (p.depth + q.depth) / 2 - 1e-7,
    ),
  );
}

// Clip the doorway-to-node segment against each room interior. Touching a wall is fine.
export function crossedRoom(door, node, rooms) {
  if (!node) return;
  return rooms.find((room) =>
    roomParts(room).some((part) => {
      let enter = 0,
        exit = 1;
      for (const [from, to, center, span] of [
        [door.doorX, node.x, part.x, part.width],
        [door.doorZ, node.z, part.z, part.depth],
      ]) {
        const half = span / 2 - 1e-7;
        if (Math.abs(to - from) < 1e-9) {
          if (Math.abs(from - center) >= half) return false;
          continue;
        }
        const a = (center - half - from) / (to - from);
        const b = (center + half - from) / (to - from);
        enter = Math.max(enter, Math.min(a, b));
        exit = Math.min(exit, Math.max(a, b));
        if (enter >= exit) return false;
      }
      return true;
    }),
  );
}
