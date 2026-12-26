// The sheet changes its real height so the map and native canvas share the space.
export function createSheetMotion({
  readHeight,
  writeHeight,
  request,
  cancel,
  now = Date.now,
}) {
  let frame = null;
  let drag = null;
  let stops = [88, 220, 400];
  function stop() {
    if (frame !== null) cancel(frame);
    frame = null;
  }
  function snap(index, reduced = false) {
    stop();
    const target = stops[index];
    const start = readHeight();
    const started = now();
    if (reduced || Math.abs(target - start) < 1) {
      writeHeight(target);
      return;
    }
    function tick() {
      const progress = Math.min(1, (now() - started) / 320);
      // A critically damped ease settles without hiding content behind overshoot.
      const amount = 1 - Math.pow(1 - progress, 3);
      writeHeight(start + (target - start) * amount);
      if (progress < 1) frame = request(tick);
      else frame = null;
    }
    frame = request(tick);
  }
  return {
    configure(values) {
      stops = values;
    },
    snap,
    stop,
    start(y) {
      stop();
      drag = { y, height: readHeight(), lastY: y, lastTime: now(), velocity: 0 };
    },
    move(y) {
      if (!drag) return;
      const time = now();
      drag.velocity = (y - drag.lastY) / Math.max(8, time - drag.lastTime);
      drag.lastY = y;
      drag.lastTime = time;
      const height = drag.height + drag.y - y;
      // Resist pulling beyond the first or last stop.
      const limited = Math.max(stops[0] - 16, Math.min(stops[2] + 16, height));
      writeHeight(limited);
    },
    end() {
      if (!drag) return null;
      const velocity = now() - drag.lastTime < 100 ? drag.velocity : 0;
      const projected = readHeight() - Math.max(-90, Math.min(90, velocity * 120));
      drag = null;
      return stops.reduce(
        (best, value, index) =>
          Math.abs(value - projected) < Math.abs(stops[best] - projected) ? index : best,
        0,
      );
    },
    cancel() {
      stop();
      drag = null;
    },
  };
}
