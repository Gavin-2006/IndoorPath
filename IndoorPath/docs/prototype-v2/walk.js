// First-person storyboard. Segment timing follows the floor graph; walls and fittings are illustrative.
export function paintWalk(c, part, percent, sync) {
  const points = part.points;
  const sections = points
    .slice(1)
    .map((p, i) => Math.hypot(p.x - points[i].x, p.z - points[i].z));
  const length = sections.reduce((a, b) => a + b, 0);
  let travel = (length * percent) / 100;
  if (sync >= 0) travel = (sections[0] || 1) * [0, 0.55, 0.86, 0.86][sync];
  let i = 0,
    d = travel;
  while (i < sections.length - 1 && d > sections[i]) {
    d -= sections[i];
    i++;
  }
  const next = points[i + 1] || points[0];
  const name = next.name?.replace("（人工智能学院）", "") || "本层终点";
  const w = c.clientWidth,
    h = c.clientHeight;
  if (!w || !h) return name;
  const pixel = Math.min(3, Math.max(2, window.devicePixelRatio || 1));
  if (c.width !== Math.floor(w * pixel) || c.height !== Math.floor(h * pixel)) {
    c.width = w * pixel;
    c.height = h * pixel;
  }
  const g = c.getContext("2d");
  g.setTransform(pixel, 0, 0, pixel, 0, 0);
  const cx = w / 2,
    cy = h * 0.48,
    f = Math.max(w * 0.86, h * 0.72);
  const pr = (x, y, z) => [cx + (f * x) / z, cy + (f * y) / z];
  function path(vertices, fill, stroke, line = 1) {
    g.beginPath();
    for (let p of vertices) g.lineTo(...p);
    g.closePath();
    if (fill) {
      g.fillStyle = fill;
      g.fill();
    }
    if (stroke) {
      g.strokeStyle = stroke;
      g.lineWidth = line;
      g.stroke();
    }
  }
  const panel = (x, top, bottom, z, end, color, edge) =>
    path(
      [pr(x, top, z), pr(x, top, end), pr(x, bottom, end), pr(x, bottom, z)],
      color,
      edge,
    );
  const flat = (y, l, r, z, end, color) =>
    path([pr(l, y, z), pr(r, y, z), pr(r, y, end), pr(l, y, end)], color);
  const gradient = (a, b, c1, c2) => {
    let m = g.createLinearGradient(0, a, 0, b);
    m.addColorStop(0, c1);
    m.addColorStop(1, c2);
    return m;
  };
  g.fillStyle = gradient(0, cy, "#e3e6e5", "#fff");
  g.fillRect(0, 0, w, h);
  g.fillStyle = gradient(cy, h, "#f3f3ec", "#c9c6bc");
  g.fillRect(0, cy, w, h - cy);
  for (let x = -2; x <= 2; x += 0.75) flat(1.55, x, x + 0.009, 1, 35, "#bdbab0");
  for (let side of [-1, 1]) {
    let x = side * 2.02;
    panel(x, -1.9, 1.55, 0.7, 30, side < 0 ? "#f0ebdf" : "#e4e8e7");
    panel(x, 0.48, 0.53, 0.7, 30, side < 0 ? "#ba784d" : "#607f97");
    panel(x, 1.4, 1.55, 0.7, 30, "#8c8e87");
  }
  for (let k = 29; k > 0; k--) {
    let z = k - (travel % 1);
    if (z < 0.45) continue;
    flat(1.55, -2.02, 2.02, z, z + 0.012, "#c8c7be");
    flat(-1.9, -2.02, 2.02, z, z + 0.012, "#d4d4cd");
  }
  for (let k = 7; k >= 0; k--) {
    let z = 3.8 * k + 2.7 - (travel % 3.8);
    if (z < 0.55) continue;
    flat(-1.89, -0.65, 0.65, z, z + 0.54, "#fff");
    for (let side of [-1, 1]) {
      let x = side * 2,
        at = z + (side > 0 ? 0.9 : 0);
      panel(x, -1.1, 1.55, at, at + 1.34, "#756c5e");
      panel(x, -1.03, 1.55, at + 0.095, at + 1.25, side < 0 ? "#bba084" : "#9daea9");
      panel(x, -0.9, -0.34, at + 0.25, at + 1.08, "#e3eded");
      panel(x, 0.3, 0.39, at + 0.82, at + 1.18, "#55595a");
      panel(x, -0.34, -0.04, at + 1.42, at + 2.06, "#514c45");
    }
  }
  let glow = g.createRadialGradient(cx, cy, 0, cx, cy, w * 0.55);
  glow.addColorStop(0, "#fffffffa");
  glow.addColorStop(0.7, "#fff0");
  glow.addColorStop(1, "#fff0");
  g.fillStyle = glow;
  g.fillRect(0, 0, w, h);
  for (let k = 7; k >= 0; k--) {
    let z = 3 + k * 2.3 - (travel % 2.3);
    if (z < 0.6) continue;
    path(
      [
        [-0.39, z],
        [0, z + 0.98],
        [0.39, z],
        [0.39, z - 0.41],
        [0, z + 0.5],
        [-0.39, z - 0.41],
      ].map(([x, v]) => pr(x, 1.54, v)),
      "#bc4d2e",
      "#fffbf0",
      1.2,
    );
  }
  const fs = Math.min(16, w / 22),
    sw = Math.min(w - 56, 67 + fs * name.length),
    top = Math.max(47, cy * 0.5 - 12);
  g.fillStyle = "#28554e";
  g.beginPath();
  g.roundRect(cx - sw / 2, top, sw, 39, 5);
  g.fill();
  g.fillStyle = "#fff";
  g.font = "600 " + fs + "px -apple-system,sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText("↑  " + name, cx, top + 20, sw - 18);
  if (sync > 0) {
    let x = cx,
      y = h * 0.79;
    g.beginPath();
    g.arc(x, y, 14, 0, Math.PI * 2);
    g.fillStyle = sync === 3 ? "#858989" : "#346cba";
    g.fill();
    g.strokeStyle = "white";
    g.lineWidth = 3;
    g.stroke();
  }
  return name;
}
