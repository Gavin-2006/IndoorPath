// Projected coordinates are in CSS pixels, so neither zoom nor camera angle
// changes the type size or makes a leader tilt.
const clamp = (x, a, b) => Math.max(a, Math.min(x, b));
const doorAction = (r, n) => (r.example ? "sampleDoor:" : "room:") + n + ":" + r.id;
function bounds(poly, left, right) {
  let top = Infinity,
    bottom = -Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [x, y] = poly[i],
      [u, v] = poly[j];
    if (Math.min(x, u) > right || Math.max(x, u) < left) continue;
    for (let edge of [left, right]) {
      let t = u === x ? (edge === left ? 0 : 1) : clamp((edge - x) / (u - x), 0, 1);
      const z = y + (v - y) * t;
      top = Math.min(top, z);
      bottom = Math.max(bottom, z);
    }
  }
  return { top, bottom };
}
function pins(rooms, w) {
  // Resolve coincident front/back columns inside the actual roof. Move
  // towards the extreme vertices, never off the room into a neighbouring one.
  let sorted = rooms
    .map(({ n, r, point, poly }) => {
      const [cx, cy] = point;
      const xs = poly.map((a) => a[0]);
      const min = cx + (Math.min(...xs) - cx) * 0.63;
      const max = cx + (Math.max(...xs) - cx) * 0.63;
      return { n, r, poly, cx, cy, min, max, px: cx };
    })
    .sort((a, b) => a.cx - b.cx);
  for (let step = 0; step < 5; step++)
    for (let i = 1; i < sorted.length; i++) {
      const a = sorted[i - 1],
        b = sorted[i];
      let slack = 10 - (b.px - a.px);
      if (slack <= 0) continue;
      a.px = Math.max(a.min, a.px - slack / 2);
      b.px = Math.min(b.max, a.px + 10);
      a.px = Math.max(a.min, b.px - 10);
    }
  return sorted
    .map((p) => {
      const { px, poly, cy } = p;
      const { top, bottom } = bounds(poly, px, px);
      return {
        ...p,
        py: clamp(cy, top + (bottom - top) * 0.29, bottom - (bottom - top) * 0.29),
      };
    })
    .filter(({ px }) => px >= 6 && px <= w - 6);
}

const overlaps = (a, b, margin = 5) =>
  a.x < b.x + b.w + margin &&
  a.x + a.w + margin > b.x &&
  a.y < b.y + b.h + margin &&
  a.y + a.h + margin > b.y;
const crossing = (p, b) =>
  p.px > b.x - 2 && p.px < b.x + b.w + 2 && p.py > b.y && p.y + p.h < b.y + b.h;

// Lay out a whole wing in horizontal rows, starting at the roof and moving up.
// At each height track the rightmost obstacle. A vertical stem must clear the
// rows below its label, and leaves those rows unavailable to later labels.
function rows(list, above, occupied, { w, width, height, font, wing }) {
  if (!list.length) return null;
  const compact = font < 14;
  const pad = compact ? 3.5 : 4.5,
    gap = compact ? 5 : 8;
  const start = Math.max(5, Math.min(...list.map((p) => p.min)) - width);
  const end = Math.min(w - 5, Math.max(...list.map((p) => p.max)) + width);
  const bottom =
    Math.min(...list.map((p) => Math.min(...p.poly.map((v) => v[1])))) -
    (compact ? 9 : 15);
  const top = Math.max(
    5,
    above ? bounds(above.pp, start, end).bottom + 6 : 0,
    ...occupied.filter((b) => b.y + b.h < bottom).map((b) => b.y + b.h + 6),
  );
  const step = height + gap;
  const tiers = Math.min(5, Math.floor((bottom - top + gap) / step));
  if (tiers < 1) return null;
  let paths = [{ limit: Array(tiers).fill(5), px: -20, score: 0 }];
  for (const p of list) {
    const next = [];
    for (const parent of paths) {
      let low = Math.max(parent.px + 6.5, p.min);
      for (let i = 0; i < tiers; i++) {
        const left = parent.limit[i];
        const min = Math.max(low, left + pad),
          max = Math.min(p.max, w - pad - 5);
        low = Math.max(low, left);
        if (min > max || left + width > w - 5) continue;
        for (const center of [false, true]) {
          const px = center ? clamp(p.cx, min, max) : min;
          if (center && px === min) continue;
          const x = Math.max(left, px - width + pad);
          const limit = parent.limit.slice();
          limit.fill(px + pad, 0, i);
          limit[i] = x + width + pad;
          const score =
            parent.score +
            i * i * 3 +
            Math.abs(px - p.cx) * 0.85 +
            Math.abs(px - x - width / 2) * 0.3;
          next.push({ parent, i, px, x, limit, score });
        }
      }
    }
    if (!next.length) return null;
    next.sort((a, b) => a.score - b.score);
    paths = [];
    for (let state of next) {
      if (
        paths.some(
          (t) => t.px <= state.px && t.limit.every((v, i) => v <= state.limit[i]),
        )
      )
        continue;
      paths.push(state);
      if (paths.length >= 96) break;
    }
  }
  let state = paths[0],
    result = [];
  for (let k = list.length - 1; k >= 0; k--) {
    const { n, r, cy, poly } = list[k];
    const { px, i } = state;
    const { top, bottom: edge } = bounds(poly, px, px);
    const py = clamp(cy, top + 0.35 * (edge - top), edge - 0.35 * (edge - top));
    const right = result.reduce(
      (v, q) => Math.min(v, q.i > i ? q.px - pad : q.i === i ? q.x - pad : v),
      w - 5,
    );
    const x = clamp(px - width / 2, state.x, right - width);
    const q = {
      x,
      y: bottom - i * step - height,
      w: width,
      h: height,
      px,
      py,
      i,
      n,
      font,
      west: r.zone === "west",
      text: wing ? r.code.slice(1) : r.code,
      action: doorAction(r, n),
    };
    if (occupied.some((b) => overlaps(q, b, 3) || crossing(q, b))) return null;
    result.push(q);
    state = state.parent;
  }
  return result;
}

export function placeNumbers(rooms, slabs, occupied, { w, h, wing, overview }) {
  let result = [];
  const compact = w < 355 || (h < 490 && wing);
  const font = compact ? 13 : 14;
  const width = Math.ceil(font * 2.35) + (wing ? (compact ? 6 : 9) : font + 10);
  const height = compact ? 21 : 23;
  for (const n of [...new Set(rooms.map((p) => p.n))].sort((a, b) => b - a)) {
    const level = rooms.filter((p) => p.n === n);
    if (!level.length) continue;
    const above = slabs.find((a) => a.n === n + 1);
    const base = slabs.find((a) => a.n === n);
    let list = pins(level, w).filter(
      (p) =>
        p.py > height + 12 &&
        p.py < h - 3 &&
        !occupied.some((b) => overlaps({ x: p.px - 3, y: p.py - 3, w: 6, h: 6 }, b, 1)) &&
        (!above || bounds(above.pp, p.px - 1, p.px + 1).bottom + 5 < p.py),
    );
    if (!overview) {
      const all =
        rows(list, above, occupied, { w, width, height, font, wing }) ||
        (wing &&
          (rows(list, above, occupied, { w, width: 36, height: 20, font: 13, wing }) ||
            rows(list, above, occupied, { w, width: 34, height: 20, font: 13, wing })));
      if (all) {
        result.push(...all);
        continue;
      }
    }
    if (overview) {
      // A few widely spaced landmarks in the all-building view. Both wings
      // include room 6102, so retain the full prefix on this shared map.
      const preferred = [
        "东6207",
        "西6102",
        "东6102",
        "东6110",
        "西6114",
        "西6201",
        "东6214",
        "西6211",
        "东6211",
      ];
      const rank = (s) => (preferred.includes(s) ? preferred.indexOf(s) : 100);
      list.sort((a, b) => rank(a.r.code) - rank(b.r.code));
    } else {
      list.sort((a, b) => a.py - b.py);
    }
    for (const p of list) {
      const { px, py, r } = p;
      if (
        result.some((q) => q.n === n && Math.abs(q.px - px) < (overview ? width + 3 : 4))
      )
        continue;
      const center = px - width / 2;
      let best = null,
        cost = Infinity;
      for (let shift of [0, -1, 1, -0.55, 0.55]) {
        const x = clamp(center + shift * (width / 2 - 4), 5, w - 5 - width);
        if (x > px - 2 || x + width < px + 2) continue;
        const clear = above ? bounds(above.pp, x - 3, x + width + 3).bottom + 7 : 0;
        const roof = base ? bounds(base.pp, x - 2, x + width + 2).top : Infinity;
        let bottom = Math.min(py - 14, roof - 10);
        let top = Math.max(6, clear);
        if (overview && top + height < bottom) {
          bottom -= Math.min(38, (bottom - top - height) * 0.52);
        }
        for (let y = bottom - height; y >= top; y -= height + 6) {
          let q = { x, y, w: width, h: height, px, py };
          if (
            occupied.some((b) => overlaps(q, b) || crossing(q, b)) ||
            result.some((b) => overlaps(q, b))
          )
            continue;
          if (result.some((b) => crossing(q, b) || crossing(b, q))) continue;
          const price = bottom - height - y + Math.abs(x - center) * 1.4;
          if (price < cost) {
            cost = price;
            best = q;
          }
        }
      }
      if (best)
        result.push({
          ...best,
          n,
          font,
          west: r.zone === "west",
          text: wing ? r.code.slice(1) : r.code,
          action: doorAction(r, n),
        });
    }
  }
  return result;
}
