import { routeTrace } from "./walkSpace.js";

// Motion uses the same relative plan coordinates as routing, not measured metres.
export const ROOM_PREVIEW_MS = 6000;
export function createPanInertia({
  transform,
  request,
  cancel,
  enabled = () => true,
  now = Date.now,
}) {
  let frame = null;
  let sample = null;
  function stop() {
    if (frame !== null) cancel(frame);
    frame = null;
    sample = null;
  }
  return {
    stop,
    start() {
      stop();
      sample = { time: now(), vx: 0, vy: 0 };
    },
    record(dx, dy) {
      if (!sample) return;
      const time = now(),
        elapsed = Math.max(8, time - sample.time);
      sample = { time, vx: dx / elapsed, vy: dy / elapsed };
    },
    release() {
      if (!sample || !enabled() || now() - sample.time > 90) {
        stop();
        return;
      }
      let vx = Math.max(-1.2, Math.min(1.2, sample.vx));
      let vy = Math.max(-1.2, Math.min(1.2, sample.vy));
      stop();
      if (Math.hypot(vx, vy) < 0.08) return;
      const started = now();
      let previous = started;
      function tick() {
        if (!enabled()) {
          frame = null;
          return;
        }
        const time = now(),
          elapsed = Math.min(32, time - previous);
        previous = time;
        const decay = Math.pow(0.82, elapsed / 16);
        vx *= decay;
        vy *= decay;
        transform({ dx: vx * elapsed, dy: vy * elapsed, scale: 1, rotation: 0 });
        if (time - started < 220 && Math.hypot(vx, vy) > 0.025) frame = request(tick);
        else frame = null;
      }
      frame = request(tick);
    },
  };
}
export const ROUTE_REVEAL_MS = 650;
export function revealedRoutePoints(nodes = [], amount = 1) {
  const motion = buildRouteMotion(nodes);
  const points = motion.points;
  if (points.length < 2 || amount >= 1) return points;
  let remaining = motion.length * Math.max(0, amount);
  const visible = [points[0]];
  for (let index = 1; index < points.length; index++) {
    const a = points[index - 1],
      b = points[index];
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    if (length <= remaining) {
      visible.push(b);
      remaining -= length;
      continue;
    }
    const fraction = length ? remaining / length : 0;
    visible.push({ x: a.x + (b.x - a.x) * fraction, z: a.z + (b.z - a.z) * fraction });
    break;
  }
  return visible;
}
export function routeViewBounds(points, fallback) {
  if (!points?.length) return fallback;
  const xs = points.map((point) => point.x);
  const zs = points.map((point) => point.z);
  return {
    minX: Math.min(...xs) - 10,
    maxX: Math.max(...xs) + 10,
    minZ: Math.min(...zs) - 10,
    maxZ: Math.max(...zs) + 10,
  };
}
export function previewFrame(elapsed) {
  const t = Math.max(0, elapsed);
  const ease = (value) => value * value * (3 - 2 * value);
  if (t < 2000) return { phase: "zoom-in", amount: ease(t / 2000) };
  if (t < 4000) return { phase: "details", amount: 1 };
  if (t < ROOM_PREVIEW_MS)
    return { phase: "zoom-out", amount: 1 - ease((t - 4000) / 2000) };
  return { phase: "done", amount: 0 };
}
export function mixView(from, to, amount) {
  return Object.fromEntries(
    Object.keys(from).map((key) => [key, from[key] + (to[key] - from[key]) * amount]),
  );
}
export function canWalkRoute(route) {
  return !!route?.segments.some(
    ({ points, directions }) =>
      points.some((p) => p.x !== points[0].x || p.z !== points[0].z) &&
      directions.some((step) => step.to > step.from),
  );
}
export function buildRouteMotion(nodes = []) {
  const { points, indices } = routeTrace(nodes);
  const segments = [];
  const distances = [0];
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i];
    const size = Math.hypot(b.x - a.x, b.z - a.z);
    if (!Number.isFinite(size) || size < 0.001) {
      distances.push(length);
      continue;
    }
    segments.push({
      x: a.x,
      z: a.z,
      dx: (b.x - a.x) / size,
      dz: (b.z - a.z) / size,
      start: length,
      size,
    });
    length += size;
    distances.push(length);
  }
  const start = nodes[0]?.roomId ? Math.min(length * 0.35, 1.32) : 0;
  return {
    points,
    start,
    distances: indices.map((i) => distances[i]),
    segments,
    length,
    count: length > 0 ? Math.min(8, Math.max(1, Math.ceil(length / 24))) : 0,
  };
}
export function routeArrowPositions(motion, elapsedMs) {
  if (!motion?.length) return [];
  const distance = (Math.max(0, elapsedMs) / 1000) * 8;
  return Array.from({ length: motion.count }, (_, index) => {
    const at = (distance + (index * motion.length) / motion.count) % motion.length;
    const segment =
      motion.segments.find((s) => at < s.start + s.size) ||
      motion.segments[motion.segments.length - 1];
    const along = Math.max(0, Math.min(segment.size, at - segment.start));
    return {
      x: segment.x + segment.dx * along,
      z: segment.z + segment.dz * along,
      dx: segment.dx,
      dz: segment.dz,
      distance: at,
    };
  });
}
export function routePointAtProgress(motion, progress) {
  const distance = motion.length * Math.max(0, Math.min(1, progress));
  const segment =
    motion.segments.find((part) => distance < part.start + part.size) ||
    motion.segments.at(-1);
  if (!segment) return null;
  const along = distance - segment.start;
  return { x: segment.x + segment.dx * along, z: segment.z + segment.dz * along };
}
export function walkthroughLength(motion) {
  const isDoor = motion.points?.at(-1)?.id?.endsWith("-door");
  const stop = isDoor ? 1.32 : 0.65;
  return Math.max(motion.length * 0.4, motion.length - stop) - (motion.start || 0);
}

// The camera stops just before the door. Use the same curve length for
// seeking and for the overlay, without treating the simulation as a GPS fix.
export function walkthroughCues(segment) {
  if (!segment?.directions?.length) return [];
  const motion = buildRouteMotion(segment.points);
  const length = walkthroughLength(motion);
  return segment.directions.map((step) => ({
    progress:
      step.kind === "transfer" || !length
        ? 1
        : Math.max(0, Math.min(1, (motion.distances[step.from] - motion.start) / length)),
    step,
  }));
}

// Look through a corner before arriving there. The last turn faces the
// destination plate even when the final approach is shorter than one stride.
export function walkRoutePose(motion, progress) {
  const length = walkthroughLength(motion);
  const distance = motion.start + length * progress;
  const position = (offset) =>
    routePointAtProgress(motion, (distance + offset) / motion.length);
  const current = position(0),
    behind = position(-0.72),
    ahead = position(1.55),
    next = position(0.72);
  const end = motion.points.at(-1);
  const nearDoor = end.id?.endsWith("-door");
  const remaining = length * (1 - progress);
  const blend = nearDoor ? Math.max(0, 1 - remaining / 1.45) : 0;
  const approach =
    nearDoor && end.id !== "@main-entry-door" ? Math.max(0, 1 - remaining / 3.5) : 0;
  const dx = (ahead.x - behind.x) * (1 - blend) + (end.x - current.x) * blend;
  const dz = (ahead.z - behind.z) * (1 - blend) + (end.z - current.z) * blend;
  return {
    x:
      current.x +
      (behind.x + next.x - 2 * current.x) *
        0.19 *
        (1 - blend) *
        Math.min(1, progress * length),
    z:
      current.z +
      (behind.z + next.z - 2 * current.z) *
        0.19 *
        (1 - blend) *
        Math.min(1, progress * length),
    yaw: Math.atan2(dx, -dz),
    pitch: -0.055 + 0.18 * blend,
    travelled: length * progress,
    plate: approach * approach * (3 - 2 * approach),
  };
}

export function walkStartPose(floorData, origin, points = []) {
  if (Number.isFinite(origin.yaw)) return { x: origin.x, z: origin.z, yaw: origin.yaw };
  const corridor = floorData.nodes.find((node) => node.id === origin.anchor) || origin;
  const dx = corridor.x - origin.x;
  const dz = corridor.z - origin.z;
  const clearance = Math.hypot(dx, dz);
  // Keep the camera on the corridor side when the selected position is a door.
  const offset = clearance
    ? Math.min(1, (corridor.id === "west-wc" ? 1.2 : 0.7) / clearance)
    : 0;
  const index = points.findIndex((point) => point.id === corridor.id);
  let facing =
    origin.id === "main-entry"
      ? floorData.nodes.find((node) => node.id === "hall-south")
      : index >= 0
        ? points[index + 1]
        : null;
  if (!facing) {
    let longest = 0;
    for (const [a, b] of floorData.edges) {
      const neighbor = a === corridor.id ? b : b === corridor.id ? a : null;
      const node = neighbor && floorData.nodes.find((point) => point.id === neighbor);
      if (!node) continue;
      const span = Math.hypot(node.x - corridor.x, node.z - corridor.z);
      if (span > longest) {
        facing = node;
        longest = span;
      }
    }
  }
  return {
    x:
      origin.x +
      dx * offset -
      (floorData.building.floor === 2 && origin.kind === "lift" ? 0.4 : 0),
    z: origin.z + dz * offset,
    yaw: facing ? Math.atan2(facing.x - corridor.x, corridor.z - facing.z) : 0,
  };
}
// Canvas-node RAF on WeChat; window RAF in the browser. No background timer left behind.
export function createFrameScheduler(canvas) {
  if (canvas?.requestAnimationFrame)
    return {
      request: (fn) => canvas.requestAnimationFrame(fn),
      cancel: (id) => canvas.cancelAnimationFrame(id),
    };
  if (typeof requestAnimationFrame === "function")
    return {
      request: (fn) => requestAnimationFrame(fn),
      cancel: (id) => cancelAnimationFrame(id),
    };
  return {
    request: (fn) => setTimeout(fn, 33),
    cancel: (id) => clearTimeout(id),
  };
}
