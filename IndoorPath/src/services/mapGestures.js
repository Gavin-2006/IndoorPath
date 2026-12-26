const metric = (points) => {
  const [a, b] = points,
    dx = b.x - a.x,
    dy = b.y - a.y;
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
    distance: Math.hypot(dx, dy),
    angle: Math.atan2(dy, dx),
  };
};
export function createMapGestures({
  transform,
  pick,
  toggleExpand,
  inertia,
  now = Date.now,
}) {
  let single = null,
    pair = null,
    lastTap = null;
  function start(points) {
    inertia?.stop();
    if (points.length >= 2) {
      pair = metric(points);
      single = null;
      lastTap = null;
    } else if (points.length === 1) {
      inertia?.start();
      single = { start: points[0], last: points[0], moved: false };
      pair = null;
    }
  }
  function move(points) {
    if (points.length >= 2) {
      const next = metric(points);
      if (pair && pair.distance > 8 && next.distance > 8) {
        const delta = next.angle - pair.angle;
        transform({
          dx: next.x - pair.x,
          dy: next.y - pair.y,
          scale: Math.max(0.8, Math.min(1.25, next.distance / pair.distance)),
          rotation: -Math.atan2(Math.sin(delta), Math.cos(delta)),
        });
      }
      pair = next;
      single = null;
      lastTap = null;
      return;
    }
    if (points.length !== 1 || !single) return;
    const point = points[0];
    if (Math.hypot(point.x - single.start.x, point.y - single.start.y) > 6)
      single.moved = true;
    if (single.moved) {
      inertia?.record(point.x - single.last.x, point.y - single.last.y);
      transform({
        dx: point.x - single.last.x,
        dy: point.y - single.last.y,
        scale: 1,
        rotation: 0,
      });
      lastTap = null;
    }
    single.last = point;
  }
  function end(remaining = []) {
    if (remaining.length >= 2) {
      start(remaining);
      return;
    }
    if (remaining.length === 1) {
      inertia?.start();
      single = { start: remaining[0], last: remaining[0], moved: true };
      pair = null;
      return;
    }
    if (single && !single.moved) {
      const p = single.start,
        time = now(),
        room = pick(p.x, p.y);
      if (room) lastTap = null;
      else if (
        lastTap &&
        time - lastTap.time < 320 &&
        Math.hypot(p.x - lastTap.x, p.y - lastTap.y) < 26
      ) {
        lastTap = null;
        toggleExpand();
      } else lastTap = { ...p, time };
    }
    if (single?.moved) inertia?.release();
    single = null;
    pair = null;
  }
  return {
    start,
    move,
    end,
    cancel() {
      inertia?.stop();
      single = null;
      pair = null;
      lastTap = null;
    },
  };
}

// Wheel and trackpad pinch both arrive as wheel events in Chromium browsers.
export function wheelZoomFactor(event) {
  const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1;
  return Math.exp(Math.max(-0.22, Math.min(0.22, -(event.deltaY || 0) * unit * 0.005)));
}

// Touchpads expose indirect wheel/GestureEvents rather than finger coordinates.
// Safari can emit both streams; suppress wheel while its native gesture is active.
export function createTrackpadGestures({ transform, now = Date.now }) {
  let previous = null,
    ignoreWheelUntil = 0;
  return {
    wheel(event) {
      if (previous || now() < ignoreWheelUntil) return;
      if (event.ctrlKey) {
        transform({ dx: 0, dy: 0, scale: wheelZoomFactor(event), rotation: 0 });
      } else {
        const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1;
        transform({
          dx: -(event.deltaX || 0) * unit,
          dy: -(event.deltaY || 0) * unit,
          scale: 1,
          rotation: 0,
        });
      }
    },
    start(event) {
      previous = {
        scale: event.scale > 0 ? event.scale : 1,
        rotation: event.rotation || 0,
      };
    },
    change(event) {
      if (!previous) return;
      const scale = event.scale > 0 ? event.scale : previous.scale;
      const rotation = event.rotation ?? previous.rotation;
      transform({
        dx: 0,
        dy: 0,
        scale: scale / previous.scale,
        rotation: (-(rotation - previous.rotation) * Math.PI) / 180,
      });
      previous = { scale, rotation };
    },
    end() {
      previous = null;
      ignoreWheelUntil = now() + 100;
    },
    cancel() {
      previous = null;
      ignoreWheelUntil = 0;
    },
  };
}
