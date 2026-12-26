import { computed, ref, onMounted, onBeforeUnmount } from "vue";
import { createTrackpadGestures } from "../src/services/mapGestures.js";
import { clamp } from "./roomPosition.js";

// Rotate the floor before projecting it. The vertical axis of the 3D view stays upright.
export function floorAxes(degrees, oblique = false) {
  const angle = (degrees * Math.PI) / 180;
  const cos = Math.cos(angle),
    sin = Math.sin(angle);
  const [a, b, c, d] = oblique ? [0.94, -0.62, 0.32, 0.67] : [1, 0, 0, 1];
  const xx = a * cos + b * sin,
    xz = b * cos - a * sin;
  const yx = c * cos + d * sin,
    yz = d * cos - c * sin;
  const det = xx * yz - xz * yx;
  return {
    xx,
    xz,
    yx,
    yz,
    project(x, z, h = 0) {
      return [xx * x + xz * z, yx * x + yz * z - h];
    },
    inverse(x, y) {
      return { x: (yz * x - xz * y) / det, z: (xx * y - yx * x) / det };
    },
  };
}

export function useMapViewport(
  surface,
  bounds,
  { oblique = false, disabled = false } = {},
) {
  const size = ref([1, 1]);
  const scale = ref(1);
  const angle = ref(0);
  const axes = computed(() => floorAxes(angle.value, oblique));
  const center = () => {
    const { minX, maxX, minZ, maxZ } = bounds();
    return { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 };
  };
  const camera = ref(center());
  const unit = computed(() => {
    const { minX, maxX, minZ, maxZ } = bounds();
    const w = maxX - minX,
      h = maxZ - minZ;
    const [width, height] = size.value;
    // Fit the initial view only. Turning the map must not change the zoom level.
    const fit = oblique
      ? Math.min(width / (w * 0.94 + h * 0.62 + 2), height / (w * 0.32 + h * 0.67 + 9))
      : Math.min((Math.max(100, width) - 44) / w, (Math.max(100, height) - 56) / h);
    return Math.max(0.001, fit) * scale.value;
  });
  function lookAt(x, z) {
    const { minX, maxX, minZ, maxZ } = bounds();
    camera.value = { x: clamp(x, minX, maxX), z: clamp(z, minZ, maxZ) };
  }
  function reset() {
    camera.value = center();
    scale.value = 1;
    angle.value = 0;
  }
  function local({ clientX, clientY }) {
    const rect = surface.value.getBoundingClientRect();
    return {
      x: clientX - rect.left - rect.width / 2,
      y: clientY - rect.top - rect.height / 2,
    };
  }
  function offset(p) {
    return axes.value.inverse(p.x / unit.value, p.y / unit.value);
  }
  function world(p) {
    const delta = offset(p);
    return { x: camera.value.x + delta.x, z: camera.value.z + delta.z };
  }
  function panTo(anchor, p) {
    const delta = offset(p);
    lookAt(anchor.x - delta.x, anchor.z - delta.z);
  }
  function transform(factor, rotation, from, to = from) {
    const anchor = from && world(from);
    scale.value = clamp(scale.value * factor, 0.6, oblique ? 8 : 16);
    angle.value = ((((angle.value + rotation) % 360) + 540) % 360) - 180;
    if (anchor) panTo(anchor, to);
  }
  const zoom = (factor) => transform(factor, 0);
  const turn = (degrees) => transform(1, degrees);
  const pointers = new Map();
  let rotating = false,
    multiple = false;
  function begin(e) {
    pointers.set(e.pointerId, local(e));
    if (pointers.size > 1) multiple = true;
    else rotating = e.button === 2;
    return multiple || rotating;
  }
  function pair() {
    const [a, b] = pointers.values();
    return {
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
      length: Math.hypot(b.x - a.x, b.y - a.y),
      angle: Math.atan2(b.y - a.y, b.x - a.x),
    };
  }
  function gesture(e) {
    const last = pointers.get(e.pointerId);
    if (!last) return pointers.size > 0;
    const before = pointers.size === 2 && pair();
    const next = local(e);
    pointers.set(e.pointerId, next);
    if (before) {
      const after = pair();
      if (before.length > 8 && after.length > 8)
        transform(
          after.length / before.length,
          ((after.angle - before.angle) * 180) / Math.PI,
          before,
          after,
        );
    } else if (pointers.size === 1) {
      if (multiple) transform(1, 0, last, next);
      else if (rotating) turn((next.x - last.x) * 0.45);
    }
    return multiple || rotating;
  }
  function end(e) {
    if (!pointers.delete(e.pointerId)) return true;
    const used = multiple || rotating;
    if (!pointers.size) rotating = multiple = false;
    return used;
  }
  let pivot;
  const trackpad = createTrackpadGestures({
    transform: ({ scale, rotation }) =>
      transform(scale, (-rotation * 180) / Math.PI, pivot),
  });
  function wheel(e) {
    e.preventDefault();
    if (pointers.size) return;
    pivot = local(e);
    trackpad.wheel({ ctrlKey: true, deltaY: e.deltaY, deltaMode: e.deltaMode });
  }
  function nativeGesture(e) {
    e.preventDefault();
    if (e.type === "gestureend") return trackpad.end();
    if (pointers.size) return;
    if (e.type === "gesturestart") {
      pivot = Number.isFinite(e.clientX) ? local(e) : undefined;
      trackpad.start(e);
    } else trackpad.change(e);
  }
  const events = disabled
    ? {}
    : {
        wheel,
        gesturestart: nativeGesture,
        gesturechange: nativeGesture,
        gestureend: nativeGesture,
      };
  let observer;
  onMounted(() => {
    const el = surface.value;
    const resize = () => {
      if (el.clientWidth && el.clientHeight)
        size.value = [el.clientWidth, el.clientHeight];
    };
    resize();
    observer = new ResizeObserver(resize);
    observer.observe(el);
  });
  onBeforeUnmount(() => observer?.disconnect());
  return {
    camera,
    scale,
    unit,
    angle,
    axes,
    size,
    reset,
    zoom,
    turn,
    lookAt,
    point: (e) => world(local(e)),
    pan: (anchor, e) => panTo(anchor, local(e)),
    begin,
    gesture,
    end,
    events,
  };
}
