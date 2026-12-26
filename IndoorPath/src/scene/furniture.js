import { facingOf } from "../services/mapObjects.js";

// Both the cutaway and the surveyed entrance hall draw from the same footprint.
// Box dimensions and positions are in floor coordinates, with y measured from the slab.
export function drawFurniture(f, base, box) {
  const { x, z, width, depth, kind } = f;
  if (kind === "bin" || kind === "equipment") {
    const bin = kind === "bin";
    box(x, base + 0.51, z, width * 0.92, 1.02, depth * 0.92, bin ? 0x507e6a : 0x749e9e);
    box(x, base + 1.08, z, width, 0.12, depth, bin ? 0x355248 : 0x527571);
    if (bin) box(x, base + 1.155, z, width * 0.65, 0.04, depth * 0.36, 0x243831);
    return;
  }
  if (kind === "water-dispenser") {
    const side = facingOf(f);
    const across = side === "east" || side === "west";
    const sign = side === "north" || side === "west" ? -1 : 1;
    const w = across ? depth : width,
      d = across ? width : depth;
    const h = f.height || 1.6;
    box(x, base + h / 2, z, width, h, depth, 0xb7c1bb);
    function front(offset, y, protrusion, span, height, thickness, color) {
      const outward = sign * (d / 2 + protrusion);
      if (across) box(x + outward, base + y, z + offset, thickness, height, span, color);
      else box(x + offset, base + y, z + outward, span, height, thickness, color);
    }
    front(0, 0.93, 0.02, w * 0.8, 0.65, 0.06, 0x56665d);
    for (const dx of [-w * 0.22, w * 0.22])
      front(dx, 0.9, 0.1, Math.min(0.12, w * 0.1), 0.12, 0.16, 0xdee3db);
    front(0, 0.5, 0, w * 0.85, 0.08, 0.3, 0x56665d);
    return;
  }
  if (kind === "table") {
    const study = f.id?.startsWith("platform-table-");
    const top = study ? 0.79 : 0.95,
      thickness = study ? 0.077 : 0.18;
    box(x, base + top, z, width, thickness, depth, study ? 0x8c5636 : 0xbda383);
    const leg = Math.min(study ? 0.067 : 0.12, width / 4, depth / 4);
    for (const dx of [-1, 1])
      for (const dz of [-1, 1])
        box(
          x + dx * (width / 2 - Math.min(0.2, width / 4)),
          base + (top - thickness / 2) / 2,
          z + dz * (depth / 2 - Math.min(0.2, depth / 4)),
          leg,
          top - thickness / 2,
          leg,
          study ? 0x563626 : 0x796f63,
        );
  }
}

// IMG_2175 00:05 / 03:45, IMG_2182 00:16 and IMG_2183 00:20.
// Rounded chair backs follow the seat arc, with each chair facing the table.
export function teaSet({ quad, rod }, x, y, z, wicker, compact = false) {
  const timber = 0x9c623a,
    leg = wicker ? 0x302520 : timber;
  const surface = wicker ? 0x443637 : 0xc38853;
  const circular = (at, r, b, t, c, top = c) => {
    for (let j = 0; j < 24; j++) {
      const a = (Math.PI * j) / 12,
        d = (Math.PI * (j + 1)) / 12;
      const point = (u, h, rad = r) => at(rad * Math.cos(u), h, rad * Math.sin(u));
      quad(point(a, t, 0.001), point(a, t), point(d, t), point(d, t, 0.001), top, 5);
      quad(point(a, b), point(d, b), point(d, t), point(a, t), c, 5);
    }
  };
  const at = (dx, h, dz) => [x + dx, y + h, z + dz];
  circular(
    at,
    compact ? 0.615 : 0.675,
    0.813,
    0.862,
    surface,
    wicker ? 0x514344 : 0xe5b678,
  );
  for (let i = 0; i < 4; i++) {
    const a = Math.PI * (0.25 + i / 2);
    const foot = (r, h) => at(r * Math.cos(a), h, r * Math.sin(a));
    rod(foot(0.425, 0.01), foot(0.29, 0.82), wicker ? 0.033 : 0.047, leg, 5);
    if (!wicker) rod(foot(0.362, 0.36), at(0, 0.36, 0), 0.02, leg);
  }
  for (const angle of compact ? [0, Math.PI, -Math.PI / 2] : [0, Math.PI, Math.PI / 2]) {
    const cos = Math.cos(angle),
      sin = Math.sin(angle);
    const pt = (r, h, d) =>
      at((0.895 + r) * cos + d * sin, h, (0.895 + r) * sin - d * cos);
    circular(pt, 0.247, 0.41, 0.479, leg, wicker ? 0x49383a : 0x82574c);
    for (const s of [-1, 1]) {
      for (const k of [-1, 1])
        rod(
          pt(0.188 * s, 0.007, k * 0.19),
          pt(0.144 * s, 0.42, k * 0.147),
          0.022,
          leg,
          5,
          6,
        );
      rod(pt(0.116, 0.445, s * 0.196), pt(0.177, 0.942, s * 0.223), 0.021, leg, 5, 6);
    }
    for (let j = 0; j < 12; j++) {
      const shape = (i, h) => {
        const a = (i / 6 - 1) * 1.37;
        return pt((0.231 + h * 0.057) * Math.cos(a), h, Math.sin(a) * 0.296);
      };
      const b = wicker ? 0.45 : 0.685;
      quad(
        shape(j, b),
        shape(j + 1, b),
        shape(j + 1, 0.937),
        shape(j, 0.937),
        wicker ? 0x443233 : 0xa46a41,
        5,
      );
      rod(shape(j, 0.94), shape(j + 1, 0.94), 0.011, leg, 5, 4);
    }
  }
}
