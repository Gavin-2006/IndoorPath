import { floors } from "../../src/data/building.js";
import { placeNumbers } from "./numbers.js";
import { displayFloors, stackLayout } from "./stack.js";

// A common x,z survey plane for every view. y is height.
const plans = [
  [
    [-70, -18],
    [-66, -18],
    [-66, -26],
    [-55, -26],
    [-55, -19],
    [-7, -19],
    [-7, -13],
    [0, -13],
    [0, -4],
    [61, -4],
    [61, 19],
    [-7, 19],
    [-7, 28],
    [-23, 28],
    [-23, 4],
    [-55, 4],
    [-55, 6],
    [-70, 6],
  ],
  [
    [-70, -18],
    [-66, -18],
    [-66, -26],
    [-55, -26],
    [-55, -19],
    [1, -19],
    [1, -5],
    [73, -5],
    [73, 19],
    [1, 19],
    [1, 40],
    [-27, 40],
    [-27, 4],
    [-70, 4],
  ],
  [
    [-70, -19],
    [1, -19],
    [1, -5],
    [70, -5],
    [70, 19],
    [-6, 19],
    [-6, 24],
    [-24, 24],
    [-24, 4],
    [-70, 4],
  ],
];
// In the wing close-up, crop the slab at the lobby instead of displaying a
// strip of unrelated rooms from the other side of the building.
const wingPlans = {
  west: [
    [...plans[0].slice(0, 5), [-1, -19], [-1, 4], ...plans[0].slice(-3)],
    [...plans[1].slice(0, 6), [1, 4], [-70, 4]],
    [
      [-70, -19],
      [1, -19],
      [1, 4],
      [-70, 4],
    ],
  ],
  east: [
    [[-23, -4], ...plans[0].slice(9, 13), [-23, 28]],
    [[-27, -5], ...plans[1].slice(7, 12)],
    [[-24, -5], ...plans[2].slice(3, 8)],
  ],
};
const TAU = Math.PI * 2,
  cos = Math.cos,
  sin = Math.sin,
  clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function inPoly(x, y, pp) {
  let result = false;
  for (let i = 0, j = pp.length - 1; i < pp.length; j = i++) {
    const [a, b] = pp[i],
      [u, v] = pp[j];
    if (b > y != v > y && x < ((u - a) * (y - b)) / (v - b) + a) result = !result;
  }
  return result;
}
const rect = (x, z, w, d) => [
  [x - w / 2, z - d / 2],
  [x + w / 2, z - d / 2],
  [x + w / 2, z + d / 2],
  [x - w / 2, z + d / 2],
];
const hues = {
  blue: ["#94B8D5", "#567da4", "#6b92b4"],
  denim: ["#789dc2", "#3b5c81", "#52769b"],
  mist: ["#c4d9e7", "#86a1b7", "#a4bccd"],
  wheat: ["#efc998", "#bf8d59", "#d3a16b"],
  sand: ["#f3dab4", "#c8a375", "#dfbb8c"],
  sage: ["#96c7b4", "#507f72", "#67998a"],
  ash: ["#dddcd5", "#acaba4", "#c2c1ba"],
  chalk: ["#fffef9", "#c3c9ca", "#dcdedc"],
  coal: ["#6d7b85", "#3c4d5b", "#556571"],
  red: ["#ee8158", "#9f3f27", "#cc5935"],
  umber: ["#de996d", "#995436", "#b4764a"],
  glass: ["#c6d5d9", "#869aa3", "#9eb5bd"],
};
function points(p) {
  return p.outline ? p.outline.map((v) => [v.x, v.z]) : rect(p.x, p.z, p.width, p.depth);
}
const trees = [
  [-72, 16, 2.5],
  [-68, 18, 3.8],
  [-63, 20, 2.6],
  [-49, 14, 3.7],
  [-43, 14, 2.8],
  [-35, 17, 3],
  [-29, 24, 3],
  [-25, 35, 3.1],
  [4, 32, 3.5],
  [11, 30, 2.4],
  [26, 30, 3.2],
  [34, 29, 2.4],
  [39, 29, 3.7],
  [64, 28, 3.1],
  [70, 25, 2.6],
  [41, -13, 3.8],
  [33, -11, 2.5],
  [16, -16, 3.9],
  [12, -12, 2.4],
  [-40, -28, 2.9],
  [-45, -27, 2],
];
const foot = rect(0, 4, 160, 88);
const darker = "#2d302f",
  accent = "#ae4328",
  green = "#296052";
const reduce = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
  document.documentElement.classList.contains("still");
export class Model {
  constructor(canvas, act) {
    this.c = canvas;
    this.g = canvas.getContext("2d");
    this.act = act;
    this.hits = [];
    this.spec = {};
    this.resetStack();
    this.touches = new Map();
    this.resize = (redraw = true) => {
      let w = canvas.clientWidth,
        h = canvas.clientHeight;
      if (w < 5 || h < 5) return;
      let dpr = Math.max(2, Math.min(3, devicePixelRatio || 1));
      this.w = w;
      this.h = h;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      this.g.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (redraw && this.spec.mode) this.set(this.spec, true);
    };
    new ResizeObserver(() => {
      if (canvas.clientWidth !== this.w || canvas.clientHeight !== this.h) this.resize();
    }).observe(canvas);
    this.resize();
    this.bind();
  }
  resetStack() {
    this.stopScroll();
    this.anchorFloor = 1;
    this.poses = {};
  }
  stopScroll() {
    clearTimeout(this.wheelTimer);
    if (this.scrolling) cancelAnimationFrame(this.scrolling);
    this.scrolling = 0;
  }
  selectLevel(n) {
    if (this.moving) this.set(this.spec, true);
    const { rows, limit } = this.layout;
    this.settle(clamp(n - 1 - Math.floor((rows - 1) / 2), 0, limit), n);
  }
  shift(distance) {
    this.cam.offset = clamp(
      this.cam.offset + distance / this.layout.step,
      0,
      this.layout.limit,
    );
    this.draw();
  }
  settle(value = this.cam.offset, floor) {
    if (this.spec.mode !== "split") return;
    if (this.moving) this.set(this.spec, true);
    this.stopScroll();
    const { rows, limit } = this.layout;
    const from = this.cam.offset;
    const to = clamp(Math.round(value), 0, limit);
    this.anchorFloor =
      floor ??
      (to === 0 ? 1 : to === limit ? displayFloors.length : to + Math.ceil(rows / 2));
    const duration = Math.min(430, 145 + Math.abs(to - from) * 85);
    const start = performance.now();
    const slide = (now) => {
      const t = clamp((now - start) / duration, 0, 1);
      this.cam.offset = to + (from - to) * (1 - t) ** 3;
      this.scrolling = t < 1 ? requestAnimationFrame(slide) : 0;
      this.draw();
    };
    slide(reduce() || Math.abs(to - from) < 0.015 ? start + duration + 1 : start);
  }
  bind() {
    const c = this.c,
      pos = (e) => {
        let r = c.getBoundingClientRect();
        return [e.clientX - r.left, e.clientY - r.top];
      },
      dist = () => {
        let [a, b] = [...this.touches.values()];
        return a && b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 0;
      };
    const rotation = () => {
      let [a, b] = [...this.touches.values()];
      return a && b ? Math.atan2(b[1] - a[1], b[0] - a[0]) : 0;
    };
    c.onpointerdown = (e) => {
      if (!this.cam) return;
      if (this.spec.mode === "split") {
        if (this.moving) this.set(this.spec, true);
        this.stopScroll();
      }
      c.setPointerCapture(e.pointerId);
      let xy = pos(e);
      this.touches.set(e.pointerId, xy);
      this.prev = xy;
      this.startXY = xy;
      this.axis = "";
      this.lastMotion = e.timeStamp;
      this.velocity = 0;
      this.travel = this.touches.size > 1 ? 10 : 0;
      this.pinch = dist();
      this.rotation = rotation();
      this.dragging = true;
    };
    c.onpointermove = (e) => {
      if (!this.touches.has(e.pointerId) || !this.cam) return;
      let xy = pos(e),
        dx = xy[0] - this.prev[0],
        dy = xy[1] - this.prev[1];
      this.prev = xy;
      this.touches.set(e.pointerId, xy);
      this.travel += Math.abs(dx) + Math.abs(dy);
      if (this.travel < 4) return;
      cancelAnimationFrame(this.af);
      this.moving = false;
      if (this.touches.size > 1) {
        let d = dist();
        if (
          !this.spec.flat &&
          ["split", "whole", "floor", "room"].includes(this.spec.mode)
        )
          this.cam.angle += rotation() - this.rotation;
        this.rotation = rotation();
        if (this.pinch > 2) this.zoom(d / this.pinch);
        this.pinch = d;
        return;
      }
      if (this.spec.mode === "split") {
        // Lock direction after the touch slop so a swipe won't tilt the building.
        if (!this.axis) {
          dx = xy[0] - this.startXY[0];
          dy = xy[1] - this.startXY[1];
          if (Math.hypot(dx, dy) < 6) return;
          this.axis = Math.abs(dy) >= Math.abs(dx) ? "y" : "x";
        }
        if (this.axis === "y") {
          const speed = dy / Math.max(12, e.timeStamp - this.lastMotion);
          this.velocity = 0.55 * this.velocity + 0.45 * speed;
          this.lastMotion = e.timeStamp;
          this.shift(dy);
        } else {
          if (this.cam.zoom > 1.28)
            this.cam.panX = clamp(
              this.cam.panX + dx,
              (-this.w * this.cam.zoom) / 2,
              (this.w * this.cam.zoom) / 2,
            );
          else this.cam.angle += dx * 0.009;
          this.draw();
        }
        return;
      }
      if (
        this.spec.flat ||
        this.spec.mode === "go" ||
        this.cam.zoom > 1.28 ||
        this.spec.mode === "route"
      ) {
        this.cam.panX = clamp(
          this.cam.panX + dx,
          -this.w * this.cam.zoom,
          this.w * this.cam.zoom,
        );
        this.cam.panY = clamp(
          this.cam.panY + dy,
          -this.h * this.cam.zoom,
          this.h * this.cam.zoom,
        );
      } else {
        this.cam.angle += dx * 0.009;
        this.cam.pitch = clamp(this.cam.pitch - dy * 0.002, 0.19, 1.28);
      }
      this.draw();
    };
    c.onpointercancel = c.onlostpointercapture = (e) => {
      if (!this.touches.delete(e.pointerId)) return;
      this.dragging = !!this.touches.size;
      this.prev = this.startXY = this.touches.values().next().value;
      if (!this.dragging && this.spec.mode === "split") this.settle();
    };
    c.onpointerup = (e) => {
      if (!this.touches.delete(e.pointerId)) return;
      this.prev = this.startXY = this.touches.values().next().value;
      this.dragging = !!this.touches.size;
      if (this.dragging) {
        this.axis = "";
        this.travel = 10;
        return;
      }
      if (this.spec.mode === "split" && (this.axis || this.travel > 6)) {
        if (this.axis !== "y" && Number.isInteger(this.cam.offset)) {
          this.draw();
          return;
        }
        const momentum =
          this.axis === "y" && e.timeStamp - this.lastMotion < 85 && !reduce()
            ? clamp((this.velocity * 87) / this.layout.step, -1.4, 1.4)
            : 0;
        this.settle(this.cam.offset + momentum);
        return;
      }
      this.draw();
      if (this.travel > 6) return;
      let [x, y] = pos(e);
      const hit = this.hits
        .slice()
        .reverse()
        .find((h) =>
          h.pp
            ? inPoly(x, y, h.pp)
            : x >= h.x && y >= h.y && x <= h.x + h.w && y <= h.y + h.h,
        );
      if (hit) this.act(hit.action);
      else {
        if (this.spec.mode === "split" && !Number.isInteger(this.cam.offset))
          this.settle();
        let now = performance.now();
        if (this.tapped && now - this.tapped < 340) this.act("expand");
        this.tapped = now;
      }
    };
    c.onwheel = (e) => {
      e.preventDefault();
      if (this.spec.mode === "split" && !e.ctrlKey && !e.metaKey) {
        if (this.moving) this.set(this.spec, true);
        this.stopScroll();
        const unit = e.deltaMode === 1 ? 24 : e.deltaMode === 2 ? this.h : 1;
        this.shift(-e.deltaY * unit);
        this.wheelTimer = setTimeout(() => this.settle(), 130);
        return;
      }
      this.zoom(Math.exp(-e.deltaY * 0.0025));
    };
  }
  zoom(k) {
    if (!this.cam) return;
    cancelAnimationFrame(this.af);
    this.moving = false;
    this.cam.zoom = clamp(this.cam.zoom * k, 0.8, 3.6);
    if (this.cam.zoom < 1.1) {
      this.cam.panX = 0;
      this.cam.panY = 0;
    }
    this.draw();
  }
  fit(spec) {
    let { mode: m, floor: f, selected, flat, route, focus } = spec,
      w = this.w,
      h = this.h;
    let a = -0.68,
      p = 0.48,
      s = Math.min((w - 32) / 160, (h - 12) / 206),
      x = 0,
      z = 4,
      gap = 1,
      solo = 0,
      upper = 1,
      site = 1,
      detail = 1,
      routeStack = 0,
      offset = 0;
    let zoom = 1,
      panX = 0;
    if (m === "whole") {
      a = -0.74;
      p = 0.56;
      s = Math.min((w - 21) / 180, h / 122);
      gap = 0;
      detail = 0;
    }
    if (m === "split") {
      const west = spec.wing === "west";
      if (spec.wing) {
        a = -0.29;
        p = west ? Math.min(0.48, (0.27 * h) / w) : Math.min(0.62, (0.34 * h) / w);
        if (h < 455) p *= 0.82;
        x = west ? -31 : 20;
        z = west ? -8 : 11;
        site = 0;
        s = Math.min(west ? w / 65 : (w - 15) / 84, Math.max(5.3, h / 92));
      } else {
        a = -0.55;
        p = 0.45;
        s = Math.min((w - 23) / 164, h / 174);
      }
      const { rows, limit } = (this.layout = stackLayout(w, h, spec.wing));
      const pose = this.poses?.[spec.wing || "all"];
      if (pose) {
        a = pose.angle;
        zoom = pose.zoom;
        panX = pose.panX;
      }
      offset = clamp((this.anchorFloor || 1) - 1 - Math.floor((rows - 1) / 2), 0, limit);
    }
    if (m === "floor" || m === "room") {
      upper = 0;
      site = 0;
      solo = 1;
      a = flat ? 0 : 0.88;
      p = flat ? Math.PI / 2 : 0.85;
      z = f === 2 ? 6 : 2;
      if (m === "room") {
        x = selected.x * 0.87;
        z = selected.z * 0.63;
        a = flat ? 0 : 0.34;
        p = flat ? Math.PI / 2 : 1.04;
        s = Math.min(w / 57, h / 51);
      } else {
        s = flat
          ? Math.min((w - 25) / 146, h / 78)
          : Math.min((w - 32) / 104, (h - 26) / 122);
      }
    }
    if (m === "route" || m === "go") {
      upper = 0;
      site = 0;
      let seg = route.segments;
      let full = f === 0 && seg.length > 1;
      routeStack = full ? 1 : 0;
      solo = full ? 0 : 1;
      a = full ? -0.43 : 0;
      p = full ? 0.66 : Math.PI / 2;
      let dots = focus || seg.filter((q) => !f || q.floor === f).flatMap((q) => q.points);
      let xx = dots.map((d) => d.x),
        zz = dots.map((d) => d.z);
      x = (Math.min(...xx) + Math.max(...xx)) / 2;
      z = (Math.min(...zz) + Math.max(...zz)) / 2;
      let spanX = Math.max(...xx) - Math.min(...xx),
        spanZ = Math.max(...zz) - Math.min(...zz);
      if (full) {
        s = Math.min(w / (spanX + 83), (h - 65) / (spanZ + 74), w / 108);
        z -= 3;
      } else {
        s = Math.min(
          (w - 76) / (spanX + 11),
          (h - 81) / (spanZ + 11),
          m === "go" ? 12 : 9.5,
        );
        s = Math.max(1.45, s);
      }
    }
    return {
      angle: a,
      pitch: p,
      s,
      x,
      z,
      gap,
      solo,
      upper,
      site,
      detail,
      routeStack,
      offset,
      zoom,
      panX,
      panY: 0,
    };
  }
  set(spec, instant = false, reset = false) {
    this.stopScroll();
    const prev = this.spec;
    if (reset && spec.mode === "split") delete this.poses[spec.wing || "all"];
    else if (prev.mode === "split" && this.cam && !this.moving)
      this.poses[prev.wing || "all"] = this.cam;
    this.spec = spec;
    cancelAnimationFrame(this.af);
    if (!this.w || !this.h) return;
    let end = this.fit(spec),
      from = this.cam || { ...end, gap: 0, angle: end.angle - 0.18, detail: 0.3 };
    if (spec.mode === "split" && prev.mode !== "whole") {
      // Re-enter at the same floor and angle without flying past other floors.
      from = { ...end, angle: end.angle - 0.075 };
      if (prev.mode) instant = true;
    }
    if (reduce() || instant) {
      this.cam = end;
      this.moving = false;
      this.draw();
      return;
    }
    from = {
      ...from,
      angle:
        end.angle + Math.atan2(sin(from.angle - end.angle), cos(from.angle - end.angle)),
    };
    let start = performance.now(),
      duration = spec.mode === "go" ? 320 : spec.mode === "split" ? 370 : 540;
    const tick = (t) => {
      let k = clamp((t - start) / duration, 0, 1),
        a = k * k * (3 - 2 * k),
        v = 1 - (1 - k) ** 3;
      this.cam = {};
      for (let key in end)
        this.cam[key] =
          from[key] +
          (end[key] - from[key]) * (key === "angle" || key === "pitch" ? a : v);
      this.moving = k < 0.96;
      this.draw();
      if (k < 1) this.af = requestAnimationFrame(tick);
    };
    tick(start);
  }
  draw() {
    let { w, h, cam, g, spec } = this;
    if (!cam || !spec.mode) return;
    const { mode: m, floor: f, selected: room, route, focus, flat } = spec;
    const S = cam.s * cam.zoom,
      C = cos(cam.angle),
      A = sin(cam.angle),
      T = sin(cam.pitch) / (m === "split" ? Math.max(1, cam.zoom) : 1),
      H = Math.sqrt(Math.max(0, 1 - T * T));
    const cx = w / 2 + cam.panX,
      cy = h / 2 + cam.panY + (m === "route" && !f && route?.crossFloor ? 22 : 0),
      sd = cam.solo;
    const pr = (x, z, y = 0) => [
      cx + ((x - cam.x) * C - (z - cam.z) * A) * S,
      cy + (((x - cam.x) * A + (z - cam.z) * C) * T - y * H) * S,
    ];
    const proj = (pp, y) => pp.map((pt) => pr(pt[0], pt[1], y));
    this.hits = [];
    let tags = [];
    const layers = spec.levels || floors;
    const numbers = [],
      slabs = [],
      wing = spec.wing;
    const numbered =
      m === "split" || (m === "floor" && (cam.zoom > 1.28 || layers[f - 1]?.example));
    if (m === "split" && spec.range) {
      const low = Math.round(cam.offset) + 1;
      spec.range(
        low,
        Math.min(displayFloors.length, low + this.layout.rows - 1),
        cam.offset,
      );
    }
    g.clearRect(0, 0, w, h);
    g.lineCap = "round";
    g.lineJoin = "round";
    function poly(pp, fill, stroke, lineWidth = 0.65) {
      g.beginPath();
      pp.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      if (pp.length > 2) g.closePath();
      if (fill) {
        g.fillStyle = fill;
        g.fill();
      }
      if (stroke) {
        g.strokeStyle = stroke;
        g.lineWidth = lineWidth;
        g.stroke();
      }
    }
    function line(pp, col, thick = 1, dash = []) {
      g.beginPath();
      pp.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.lineWidth = thick;
      g.strokeStyle = col;
      g.setLineDash(dash);
      g.stroke();
      g.setLineDash([]);
    }
    function shadow(col, blur, off, fn) {
      g.save();
      g.shadowColor = col;
      g.shadowBlur = blur * (g.getTransform().a || 1);
      g.shadowOffsetY = off * (g.getTransform().a || 1);
      fn();
      g.restore();
    }
    function circ([x, y], r, fill, border, thick) {
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      g.fillStyle = fill;
      g.fill();
      if (border) {
        g.lineWidth = thick || 1;
        g.strokeStyle = border;
        g.stroke();
      }
    }
    function slab(pp, b, t, pal, edge = "#ffffffb0", ed = 0.64, windows = false) {
      const a = proj(pp, b),
        d = proj(pp, t);
      if ((t - b) * H > 0.04)
        for (let i = 0; i < pp.length; i++) {
          let j = (i + 1) % pp.length;
          if (d[i][0] < d[j][0]) continue;
          const face = [d[i], d[j], a[j], a[i]],
            col = Math.abs(pp[i][0] - pp[j][0]) < 0.1 ? pal[1] : pal[2];
          poly(face, col, col, 0.4);
          if (windows) {
            let l = Math.hypot(pp[i][0] - pp[j][0], pp[i][1] - pp[j][1]),
              n = Math.floor(l / 4.5);
            let pt = (k, y) =>
              pr(
                pp[i][0] + k * (pp[j][0] - pp[i][0]),
                pp[i][1] + k * (pp[j][1] - pp[i][1]),
                b + y * (t - b),
              );
            for (let q = 0; q < n; q++) {
              let x = (q + 0.13) / n,
                u = (q + 0.88) / n;
              poly(
                [pt(x, 0.21), pt(u, 0.21), pt(u, 0.84), pt(x, 0.84)],
                q % 4 === 0 ? "#708492" : "#8195a0",
              );
              line([pt(x, 0.77), pt(u, 0.77)], "#526b7b", 0.65);
              line([pt((u + x) / 2, 0.22), pt((u + x) / 2, 0.84)], "#c3cdd0", 0.55);
            }
          }
        }
      poly(d, pal[0], edge, ed);
    }
    const box = (x, z, ww, dd, b, t, p, ...o) => slab(rect(x, z, ww, dd), b, t, p, ...o);
    const tag = (text, point, action, color = "#fff", dx = 0, dy = -34, align = 0) =>
      tags.push({ text, point, action, color, dx, dy, align });
    const ht = cam.gap,
      target = f || route?.segments[0]?.floor || 1,
      spread = (num) => {
        let compact = (num - (displayFloors.length + 1) / 2) * 5.6;
        let open = (num - target) * 110;
        if (m === "split" || (m === "whole" && ht > 0 && this.layout && H > 0.01)) {
          const { bottom, step } = this.layout;
          open = (h / 2 - bottom + (num - 1 - cam.offset) * step) / (S * H);
        }
        let y = compact + (open - compact) * ht;
        y = y * (1 - cam.routeStack) + cam.routeStack * (num === 1 ? -25 : 25);
        return y * (1 - sd) + sd * (num - target) * 110;
      };
    const base = spread(1) - 2.3;
    if (cam.site > 0.01 && pr(0, 0, base)[1] < h + 100 * S) {
      g.save();
      g.globalAlpha = cam.site;
      shadow("#33454342", 16, 14, () => poly(proj(foot, base - 2), "#c2c5bd"));
      slab(foot, base - 2.3, base, ["#e6e9df", "#b1b8af", "#c6cbc3"]);
      [
        [-47, 9, 56, 5],
        [27, 24, 96, 5],
        [-13, 33, 10, 28],
        [-73, -7, 6, 53],
        [53, -9, 28, 4],
        [-39, -23, 57, 3],
        [68, 10, 6, 40],
      ].forEach((pt) => poly(proj(rect(...pt), base + 0.1), "#fffef7"));
      for (let i = 0; i < 5; i++)
        poly(proj(rect(-13, 45 - i * 1.7, 9, 0.4), base + 0.1), "#b5b8ac");
      for (let [x, z, r] of trees) {
        let tp = pr(x, z, base + r + 1);
        circ(pr(x, z, base), S * r * 0.99, "#53614327");
        line([pr(x, z, base), tp], "#846958", 1.5);
        circ(tp, r * S, "#92a48b");
        circ([tp[0] + 0.35 * S * r, tp[1] - 0.25 * S * r], r * S * 0.72, "#b2c2a2");
      }
      g.restore();
    }
    for (let n = 1; n <= displayFloors.length; n++) {
      let y = spread(n),
        pp = (wing ? wingPlans[wing] : plans)[Math.min(2, n - 1)],
        opacity = n === target ? 1 : n > 2 ? cam.upper : 1 - sd;
      if (opacity < 0.01) continue;
      let hitPoly = proj(pp, y);
      if (
        Math.min(...hitPoly.map((p) => p[1])) > h + 60 ||
        Math.max(...hitPoly.map((p) => p[1])) < -20
      )
        continue;
      if (numbered) slabs.push({ n, pp: hitPoly });
      g.save();
      g.globalAlpha = clamp(opacity, 0, 1);
      if ((n <= 2 && m === "whole") || (m === "split" && layers[n - 1]))
        this.hits.push({ pp: hitPoly, action: "view:" + n });
      if (!this.dragging && (n <= 2 || m !== "whole"))
        shadow("#273d5036", 8, 6, () => poly(hitPoly, "#e9e5df"));
      slab(
        pp,
        y - 1.6,
        y,
        n > 2 && m === "whole" ? ["#eceff0", "#a0aeb6", "#c4cdd2"] : hues.chalk,
        "#ffffff",
        0.75,
      );
      if (!layers[n - 1] || cam.detail < 0.45 || (m === "whole" && n > 2)) {
        if (ht < 0.92)
          slab(
            pp,
            y,
            y + (1 - ht) * 4,
            ["#faf8f3", "#b8b8af", "#e0ded6"],
            "#fff",
            0.75,
            true,
          );
        if (n === displayFloors.length) {
          let top = y + (1 - ht) * 4;
          slab(pp, top, top + 0.82, ["#f7f8f7", "#bfc7c8", "#d6dada"]);
          for (let [a, b, ww, dd] of [
            [-40, -8, 52, 15],
            [33, 7, 57, 15],
            [-12, 3, 16, 17],
          ]) {
            poly(proj(rect(a, b, ww, dd), top + 0.9), "#e4e8e8", "#c9d1d2", 0.6);
            if (ht < 0.6) {
              box(a, b, ww * 0.27, dd * 0.56, top + 0.9, top + 3.3, hues.chalk);
              box(a, b, ww * 0.23, dd * 0.35, top + 3.4, top + 3.8, hues.glass);
            }
          }
        } else if (ht > 0.25) {
          for (let path of [
            [
              [-67, -8],
              [-12, -8],
              [-12, 7],
              [67, 7],
            ],
          ])
            line(proj(path, y + 0.3), "#d8dee0", 1.5, [3, 4]);
        }
        if (n === 1 && ht < 0.5) {
          box(-14, 30, 13, 8, y + 2.6, y + 3.9, hues.umber);
          box(-14, 29, 10, 4, y - 1, y + 2.5, hues.coal);
        }
      } else {
        let floor = layers[n - 1],
          detailed = m === "go" || (Math.abs(H) < 0.15 && S > 3.8) || cam.zoom > 1.45;
        let cells = floor.rooms
          .filter((r) => !wing || r.zone === wing)
          .map((r, i) => {
            let pal = r.id.startsWith("wc")
              ? "sage"
              : r.zone === "east"
                ? ["blue", "denim", "mist"][i % 3]
                : ["sand", "wheat", "sand", "umber"][i % 4];
            if (r.id === "6207" || r.id === "6110") pal = "denim";
            return {
              r,
              pal,
              poly: points(r),
              picked: r === room || (room && room.floor === n && room.id === r.id),
            };
          })
          .sort((u, v) => (u.r.x - v.r.x) * A + (u.r.z - v.r.z) * C);
        for (let cell of cells) {
          let p = proj(cell.poly, y);
          poly(
            p.map(([u, v]) => [u + 1, v + 1.8]),
            "#70818d34",
          );
        }
        for (let { r, poly: pp, pal, picked } of cells) {
          let roof =
              y + (picked ? 5.35 : 3.55) * (m === "route" || m === "go" ? 0.54 : 1),
            hh = picked ? hues.red : hues[pal];
          if ((m === "route" || m === "go") && !picked) {
            g.save();
            g.globalAlpha *= 0.48;
          }
          slab(pp, y, roof, hh, "#ffffffeb", Math.max(0.65, Math.min(1.7, S * 0.3)));
          if (detailed || (m === "room" && S > 5)) {
            let off = Math.abs(r.z - r.doorZ) > Math.abs(r.x - r.doorX);
            line(
              [
                pr(r.doorX - (off ? 0.53 : 0), r.doorZ - (off ? 0 : 0.53), roof),
                pr(r.doorX + (off ? 0.53 : 0), r.doorZ + (off ? 0 : 0.53), roof),
              ],
              picked ? accent : "#5c6367",
              2.1,
            );
          }
          if ((m === "route" || m === "go") && !picked) g.restore();
          if (m === "floor" || m === "room" || (wing && r.zone === wing))
            this.hits.push({
              pp: proj(pp, roof),
              action: (r.example ? "sampleDoor:" : "room:") + n + ":" + r.id,
            });
          else if (m === "split")
            this.hits.push({ pp: proj(pp, roof), action: "view:" + n });
          if (
            numbered &&
            !this.moving &&
            (!wing || wing === r.zone) &&
            !r.id.startsWith("wc") &&
            spec.mark?.roomId !== r.id
          )
            numbers.push({ n, r, point: pr(r.x, r.z, roof), poly: proj(pp, roof) });
          if (
            detailed &&
            !numbered &&
            m !== "room" &&
            !picked &&
            !r.id.startsWith("wc") &&
            S * Math.min(r.depth, r.width) > 22 &&
            r !== room
          ) {
            let pt = pr(r.x, r.z, roof);
            g.fillStyle = "#414948";
            g.font = "550 11px -apple-system,sans-serif";
            g.textBaseline = "middle";
            g.textAlign = "center";
            g.save();
            g.translate(...pt);
            if (r.width * S >= 32) g.fillText(r.code.slice(1), 0, 0);
            g.restore();
          }
        }
        for (let q of floor.facilities) {
          if (wing && !inPoly(q.x, q.z, pp)) continue;
          let b = q.kind === "lift",
            rx = q.width,
            rz = q.depth;
          box(
            q.x,
            q.z,
            rx,
            rz,
            y,
            y + (b ? 4 : 1.2),
            b ? hues.coal : hues.ash,
            "#fffcf6",
            0.85,
          );
          if (q.navigationDisabled && m === "floor") {
            let cp = pr(q.x, q.z, y + 1.4);
            circ(cp, 6, "#9e4936", "white", 1.4);
            line(
              [
                [cp[0] - 3, cp[1]],
                [cp[0] + 3, cp[1]],
              ],
              "white",
              1.8,
            );
            this.hits.push({
              x: cp[0] - 9,
              y: cp[1] - 9,
              w: 18,
              h: 18,
              action: "closed",
            });
            continue;
          }
          if (!b) {
            for (let k = -2; k <= 2; k++)
              line(
                [
                  pr(q.x - rx * 0.37, q.z + k * rz * 0.16, y + 1.4),
                  pr(q.x + rx * 0.37, q.z + k * rz * 0.16, y + 1.4),
                ],
                "#aaa69e",
                Math.min(S * 0.25, 1.1),
              );
          } else
            line(
              [pr(q.x, q.z - rz * 0.31, y + 4.05), pr(q.x, q.z + rz * 0.31, y + 4.05)],
              "#e6f1f7",
              0.9,
            );
        }
        if (n === 1 && wing !== "west")
          for (let l = 1; l < 5; l++)
            box(-13, 27 + l * 0.72, 11, 0.7, y - 0.5 * l, y - 0.5 * l + 0.5, hues.chalk);
      }
      g.restore();
    }
    if (!this.moving && m === "split") {
      for (let { n } of slabs) {
        const pt =
          wing === "west"
            ? pr(n === 1 ? -20 : -21, 1.5, spread(n) + 3.55)
            : pr(wing ? 39 : 46, 17, spread(n) + 3.55);
        tag(
          n + "F",
          pt,
          "view:" + n,
          n === this.anchorFloor ? accent : "#345d83",
          wing ? 44 : 37,
          wing ? clamp(h / 10 - 6, 30, 45) : 38,
        );
      }
    }
    if (m === "whole")
      tag("主入口", pr(-13, 32, base), "origin:1:main-entry", green, 0, 36);
    if ((m === "floor" || m === "room") && !layers[f - 1].example) {
      let list = layers[f - 1].rooms;
      if (room && m === "room")
        tag(room.code, pr(room.x, room.z, 5), "selected", accent, 0, -40);
      for (let [rid, name, dx, dy] of f === 1
        ? [
            ["西6102", "心理咨询室", -18, -32],
            ["6110", "小型报告厅", 10, -36],
            ["6107", "教务办公室", 45, 32],
          ]
        : [
            ["6207", "报告厅", 0, 35],
            ["6214", "教室", 8, -32],
            ["西6211", "学院办公室", -19, -34],
          ]) {
        let r = list.find((q) => q.id === rid);
        if (
          numbered ||
          !r ||
          r === room ||
          m === "room" ||
          this.spec.mark?.roomId === rid
        )
          continue;
        tag(name, pr(r.x, r.z, 4), "room:" + f + ":" + rid, "#fff", dx, dy);
      }
      if (m === "floor") {
        if (f === 1 && this.spec.mark?.id !== "main-entry")
          tag("主入口", pr(-13, 26, 0), "origin:1:main-entry", green, -10, 38);
        if (this.spec.mark?.id !== "lift-start")
          tag(
            "电梯",
            pr(f === 2 ? 3 : -5, 0, 4),
            "origin:" + f + ":lift-start",
            "#fff",
            43,
            -39,
          );
        let wc = list.find((q) => q.id === "wc-east-men");
        if (wc)
          tag("卫生间", pr(wc.x, wc.z, 3), "search:" + f + "楼卫生间", "#fff", -35, 36);
      } else if (room) {
        let near = list
          .filter((r) => r !== room)
          .sort(
            (a, b) =>
              Math.hypot(a.x - room.x, a.z - room.z) -
              Math.hypot(b.x - room.x, b.z - room.z),
          );
        for (let r of near.slice(0, 4))
          if (!r.id.startsWith("wc") && Math.hypot(r.x - room.x, r.z - room.z) > 8)
            tag(
              r.code,
              pr(r.x, r.z, 3),
              "room:" + f + ":" + r.id,
              "#fff",
              0,
              r.z > room.z ? 31 : -30,
            );
      }
    }
    if (this.spec.mark && m === "floor") {
      let q = this.spec.mark;
      tag(
        "已选 · " + q.name.replace("（人工智能学院）", ""),
        pr(q.x, q.z, 4),
        "markPoint",
        green,
        -8,
        35,
      );
    }
    if ((m === "go" || m === "route") && route) {
      let segs = route.segments.filter((v) => !f || v.floor === f);
      const pp = segs.map((seg) =>
        seg.points.map((q) => pr(q.x, q.z, spread(seg.floor) + 2)),
      );
      if (segs.length > 1) {
        const a = pp[0].at(-1),
          b = pp[1][0];
        const left = (a[0] + b[0]) / 2 > w * 0.37;
        const trackX = left
          ? Math.max(42, Math.min(a[0], b[0]) - Math.min(99, w * 0.27))
          : Math.min(w - 48, Math.max(a[0], b[0]) + 85);
        const via = [a, [trackX, a[1]], [trackX, b[1]], b];
        line(via, "#fffffff0", 5);
        line(via, "#775539", 2.3, [5, 5]);
        tag(
          route.transitions[0].name.replace("门厅", ""),
          [trackX, (a[1] + b[1]) / 2],
          "",
          "#634934",
          0,
          0,
        );
      }
      const path = (pts, color, highlight = true) => {
        if (pts.length < 2) return;
        if (highlight) line(pts, "white", 8);
        line(pts, color, highlight ? 4.6 : 3, highlight ? [] : [5, 5]);
        if (highlight)
          for (let i = 1; i < pts.length; i++) {
            let [a, b] = pts[i - 1],
              [u, v] = pts[i],
              d = Math.hypot(u - a, v - b);
            if (d < 31) continue;
            let dx = (u - a) / d,
              dy = (v - b) / d;
            for (let j = 0; j < Math.floor(d / 70) + 1; j++) {
              let t = (j + 0.5) / (Math.floor(d / 70) + 1),
                x = a + (u - a) * t,
                y = b + (v - b) * t;
              line(
                [
                  [x - dx * 3 + dy * 2, y - dy * 3 - dx * 2],
                  [x + dx, y + dy],
                  [x - dx * 3 - dy * 2, y - dy * 3 + dx * 2],
                ],
                "#fff",
                1.6,
              );
            }
          }
      };
      for (let i = 0; i < segs.length; i++) {
        let s = segs[i],
          r = pp[i],
          first = s === route.segments[0],
          last = s === route.segments.at(-1);
        if (m === "go" && focus) {
          path(r, "#a7978d", false);
          r = focus.map((d) => pr(d.x, d.z, spread(s.floor) + 2));
        }
        path(r, accent);
        let o = r[0],
          d = r.at(-1);
        circ(d, 7, segs.length > 1 && !last ? "#896544" : accent, "white", 3);
        circ(o, 8, segs.length > 1 && !first ? "#896544" : green, "white", 3);
        let above = o[1] > d[1],
          side = o[0] > d[0] ? 1 : -1;
        if (first || segs.length === 1)
          tag(
            m === "go"
              ? spec.currentLabel
              : first
                ? (segs.length > 1 ? s.floor + "F · " : "") + spec.originLabel
                : route.transitions[0]?.name,
            o,
            "",
            green,
            side * 32,
            above ? 32 : -35,
          );
        if (m === "go" && spec.currentLabel === "电梯厅" && focus?.length > 2) {
          let corner = focus.findIndex((p) => p.id === "hall-center");
          if (corner > 0 && corner < r.length - 1)
            tag("中央门厅", r[corner], "", "#fff", -56, 27);
        }
        if ((last || segs.length === 1) && (m !== "go" || r.length > 1))
          tag(
            m === "go"
              ? spec.legName
              : last
                ? (segs.length > 1 ? s.floor + "F · " : "") + room.code
                : route.transitions[0]?.name,
            d,
            "",
            accent,
            -side * 39,
            above ? -33 : 32,
          );
      }
    }
    const occupied = this.labels(this.moving ? [] : tags);
    if (numbers.length) {
      if (m === "split" && !wing) occupied.push({ x: 0, y: h - 102, w: 58, h: 102 });
      if (m === "floor")
        occupied.push(
          { x: w - 60, y: h - 126, w: 60, h: 126 },
          { x: 0, y: h - 102, w: 58, h: 102 },
        );
      this.plates(
        placeNumbers(numbers, slabs, occupied, {
          w,
          h,
          wing,
          overview: m === "split" && !wing && cam.zoom < 1.3,
        }),
      );
    }
  }
  labels(tags) {
    const g = this.g,
      { w, h } = this,
      used = [];
    let existing = [];
    for (let {
      text,
      point: [px, py],
      action,
      color,
      dx,
      dy,
    } of tags) {
      if (px < -4 || px > w + 4 || py < -6 || py > h + 6) continue;
      let level = /^\d+F$/.test(text),
        normal = color === "#fff";
      g.font =
        (level ? "bold 16px" : normal ? "550 12px" : "600 13px") +
        ' -apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif';
      let bw = Math.ceil(g.measureText(text).width) + (level ? 27 : 18),
        bh = level ? 33 : normal ? 27 : 29;
      let x,
        y,
        valid = false;
      for (let [a, b] of [
        [dx, dy],
        [dx, -dy],
        [-dx, dy],
        [0, -55],
        [0, 54],
        [66, 0],
        [-66, 0],
        [39, -52],
        [-39, 52],
      ]) {
        x = clamp(px + a - bw / 2, 9, w - bw - 9);
        y = clamp(py + b - bh / 2, 5, h - bh - 6);
        if (
          (this.spec.mode === "floor" ||
            this.spec.mode === "room" ||
            this.spec.mode === "go" ||
            this.spec.mode === "route") &&
          x + bw > w - 60 &&
          y + bh > h - 122
        )
          continue;
        if (
          this.spec.mode === "route" &&
          !this.spec.floor &&
          this.spec.route?.crossFloor &&
          x < 177 &&
          y < 63
        )
          continue;
        if (
          used.some(
            (v) =>
              x < v.x + v.w + 6 &&
              y < v.y + v.h + 5 &&
              x + bw + 6 > v.x &&
              y + bh + 5 > v.y,
          )
        )
          continue;
        if (
          color !== "#634934" &&
          tags.some(
            ({ point: [a, b] }) =>
              a > x - 4 && a < x + bw + 4 && b > y - 4 && b < y + bh + 4,
          )
        )
          continue;
        valid = true;
        break;
      }
      if (!valid) continue;
      used.push({ x, y, w: bw, h: bh });
      existing.push({ x, y, bw, bh, normal, color, level, text, font: g.font });
      const ex = clamp(px, x + 6, x + bw - 6),
        ey = clamp(py, y + 4, y + bh - 4);
      let ink = normal ? "#707573" : color;
      g.beginPath();
      g.moveTo(px, py);
      g.lineTo(ex, ey);
      g.strokeStyle = "#ffffffea";
      g.lineWidth = 3;
      g.stroke();
      g.lineWidth = 1.3;
      g.strokeStyle = ink;
      g.stroke();
      if (action) {
        g.beginPath();
        g.arc(px, py, 3.2, 0, TAU);
        g.fillStyle = ink;
        g.fill();
        g.strokeStyle = "white";
        g.lineWidth = 1.5;
        g.stroke();
        this.hits.push({ x: x - 5, y: y - 7, w: bw + 10, h: bh + 14, action });
      }
    }
    for (let { x, y, bw, bh, normal, color, level, text, font } of existing) {
      g.save();
      g.shadowColor = "#1e211f24";
      g.shadowBlur = 14;
      g.shadowOffsetY = 5;
      g.beginPath();
      g.roundRect(x, y, bw, bh, level ? 9 : 7);
      g.fillStyle = color;
      g.fill();
      g.restore();
      g.fillStyle = normal ? darker : "#fff";
      g.font = font;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(text, x + bw / 2, y + bh / 2 + 0.6);
    }
    return used;
  }
  plates(items) {
    const g = this.g;
    g.save();
    for (const { y, h, px, py, west } of items) {
      g.beginPath();
      g.moveTo(px, py);
      g.lineTo(px, y + h);
      g.strokeStyle = "#ffffffed";
      g.lineWidth = 2.5;
      g.stroke();
      g.strokeStyle = west ? "#a46136" : "#37678b";
      g.lineWidth = 0.9;
      g.stroke();
      g.beginPath();
      g.arc(px, py, 2.35, 0, TAU);
      g.fillStyle = g.strokeStyle;
      g.fill();
      g.strokeStyle = "#ffffff";
      g.lineWidth = 1.1;
      g.stroke();
    }
    for (const { x, y, w, h, west, text, font, action } of items) {
      g.beginPath();
      g.roundRect(x, y, w, h, 5);
      g.fillStyle = "#fff";
      g.shadowColor = "#2230301f";
      g.shadowBlur = 6;
      g.shadowOffsetY = 2;
      g.fill();
      g.shadowColor = "transparent";
      g.strokeStyle = west ? "#e3bd99" : "#aec7d9";
      g.lineWidth = 0.85;
      g.stroke();
      g.fillStyle = west ? "#803e1c" : "#224e73";
      g.font =
        "600 " + font + 'px -apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif';
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(text, x + w / 2, y + h / 2 + 0.5);
      this.hits.push({ x: x - 2, y: y - 2, w: w + 4, h: h + 4, action });
    }
    g.restore();
  }
}
