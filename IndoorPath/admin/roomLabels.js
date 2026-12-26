// Place badges in screen pixels so zooming the building never scales its text.
export function placeLabels(points, width, height) {
  const small = width < 480;
  const h = small ? 18 : 21;
  const gap = small ? 2 : 4;
  const placed = [];
  const fits = (x, y, w) =>
    !placed.some(
      (p) => Math.abs(p.x - x) < (p.w + w) / 2 + gap && Math.abs(p.y - y) < h + gap,
    );
  // Process rooms in projected order, independent of the directory sort.
  for (const point of points.slice().sort((a, b) => a.ax - b.ax)) {
    const { ax, ay, direction } = point;
    const chars = Array.from(point.code);
    const text = chars.length > 8 ? chars.slice(0, 7).join("") + "…" : point.code;
    const w = Math.min(
      width,
      Math.ceil(
        Array.from(text).reduce(
          (n, c) => n + (/[ -~]/.test(c) ? (small ? 6.8 : 7.8) : small ? 11 : 13),
          small ? 8 : 12,
        ),
      ),
    );
    let best = null,
      score = Infinity;
    function offer(x, y) {
      if (
        Math.abs(x) + w / 2 > width / 2 ||
        Math.abs(y) + h / 2 > height / 2 ||
        !fits(x, y, w)
      )
        return;
      const dx = x - ax,
        dy = y - ay;
      let cost = Math.hypot(dx, dy) + Math.abs(dx + dy * 0.32) * 0.65;
      if (dy * direction < 0) cost += 40;
      if (
        points.some(
          (p) =>
            p !== point &&
            Math.abs(p.ax - x) < w / 2 + 2 &&
            Math.abs(p.ay - y) < h / 2 + 2,
        )
      )
        cost += 100;
      if (cost < score) {
        score = cost;
        best = { ...point, x, y, w, h, text };
      }
    }
    // Align adjacent labels to rows. Prefer the side opposite the door and
    // keep a clear band over the room footprints for selection.
    const step = h + gap;
    const margin = small ? 20 : 34;
    const xStep = (small ? 47 : 57) + gap + (small ? 1 : 5);
    const cols = Math.max(1, Math.floor((width + gap) / xStep));
    for (let i = 0; i < cols; i++) {
      const x = (i - (cols - 1) / 2) * xStep;
      if (Math.abs(x - ax) > score) continue;
      const close = points.filter((p) => Math.abs(p.ax - x) < w / 2 + gap);
      const edge =
        direction < 0
          ? Math.min(ay, ...close.map((p) => p.ay))
          : Math.max(ay, ...close.map((p) => p.ay));
      const row = Math.ceil((edge * direction + margin) / step);
      for (let j = 0; j < 8; j++) {
        const y = direction * (row + j) * step;
        if (Math.abs(y - ay) > score) break;
        offer(x, y);
      }
    }
    if (!best) {
      for (let y = (h - height) / 2; y <= (height - h) / 2; y += h + gap)
        for (let x = (w - width) / 2; x <= (width - w) / 2; x += w + gap) offer(x, y);
    }
    if (best) placed.push(best);
  }
  return placed;
}
