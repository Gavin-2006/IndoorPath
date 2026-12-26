<template>
  <view
    class="atlas"
    @touchstart="touchStart"
    @touchmove.stop.prevent="move"
    @touchend.stop.prevent="end"
    @touchcancel="cancel"
    @mousedown="mouseStart"
    @mousemove="move"
    @mouseup="end"
    @mouseleave="cancel"
  >
    <!-- #ifdef H5 -->
    <view class="atlas-surface" />
    <!-- #endif -->
    <!-- #ifdef MP-WEIXIN -->
    <!-- A native canvas may float above the guide even with a lower z-index.
         While frozen, only an ordinary image participates in page compositing. -->
    <image
      v-if="frozen"
      class="atlas-surface"
      :src="preview || '/static/guide/campus.svg'"
      mode="aspectFit"
    />
    <canvas v-else type="2d" id="atlas-canvas" class="atlas-surface" />
    <!-- #endif -->
    <!-- #ifdef H5 -->
    <view
      v-for="(t, i) in tags"
      :key="i"
      class="atlas-tag"
      :class="{ large: t.large, landmark: t.landmark }"
      :style="{
        left: t.x + 'px',
        top: t.y + 'px',
        color: t.large ? '#fff' : t.landmark ? '#2c302e' : t.color,
        backgroundColor: t.large ? t.color : '#fff',
        borderColor: t.large ? t.color : t.landmark ? 'transparent' : t.color + '68',
        width: t.width + 'px',
        height: t.height + 'px',
        fontSize: t.font ? t.font + 'px' : '',
      }"
      :aria-label="t.text"
      :tabindex="t.action ? 0 : undefined"
      @keydown.enter.stop="t.action && emit('choose', t.action)"
      :role="t.action ? 'button' : 'text'"
      >{{ t.text }}</view
    >
    <!-- #endif -->
    <view v-if="mode === 'split'" class="track"
      ><view
        :style="{
          height: (100 * count) / atlasLevels.length + '%',
          bottom: (100 * position) / atlasLevels.length + '%',
        }"
    /></view>
    <view v-if="error" class="atlas-error"
      ><text>地图没加载出来</text><button @click="mountCanvas">再试一次</button
      ><button @click="openDirectory">房间目录</button></view
    >
  </view>
</template>
<script setup>
import {
  ref,
  getCurrentInstance,
  onMounted,
  onBeforeUnmount,
  nextTick,
  watch,
} from "vue";
import {
  paintAtlas,
  hitDisplayedAtlas,
  fitAtlas,
  interpolateAtlas,
} from "../scene/buildingAtlas.js";
import { status as passageStatus } from "../services/passages.js";
import { floorConnections } from "../data/floorConnections.js";
import { closedCars } from "../data/liftCars.js";
import { floorStack, atlasLevels } from "../data/atlasLevels.js";
// #ifdef MP-WEIXIN
import { paintAtlasLabels } from "../scene/atlasLabels.js";
// #endif
import { createFrameScheduler } from "../services/mapMotion.js";
const props = defineProps({
  mode: { type: String, default: "split" },
  wing: { type: String, default: "" },
  floor: { type: Number, default: 1 },
  anchor: { type: Number, default: 1 },
  selected: Object,
  route: Object,
  reducedMotion: Boolean,
  position: Object,
  numbers: Boolean,
  picking: Boolean,
  focusFloor: Number,
  focusStep: String,
  focusLeg: { type: Number, default: -1 },
  obscured: Boolean,
  frozen: Boolean,
});
const emit = defineEmits(["choose", "range", "expand", "zoom"]);
const owner = getCurrentInstance().proxy;
// #ifdef MP-WEIXIN
const preview = ref("");
// #endif
const tags = ref([]),
  count = ref(3),
  position = ref(0),
  error = ref(false);
let w = 0,
  h = 0,
  canvas,
  ctx,
  observer,
  bounds,
  gesture,
  animation,
  wheelTimer,
  disposed = false,
  lastTouch = 0,
  targets = [],
  lastRange = "";
let clock = createFrameScheduler(),
  pose,
  guideTag,
  currentMode = "",
  orbiting = false,
  lastTap,
  zoomed = false;
const defaults = { zoom: 1, panX: 0, panY: 0, rotation: 0, tilt: 0 };
const view = { ...defaults, offset: 0, anchor: 1 };
const savedViews = new Map();
const modeKey = () => props.mode + ":" + (props.wing || "");
const state = () => ({
  ...props,
  ...view,
  closedLifts: (n) => closedCars(floorConnections, passageStatus.value?.closed, n),
});
const clamp = (x, l, h) => Math.max(l, Math.min(h, x));
const frame = () => floorStack(w, h, props.wing);
// The guide uses the same projected tags as the canvas, including any
// displacement needed to avoid other labels or the user's position.
function guideMarker(mode, rect) {
  if (!guideTag || currentMode !== mode + ":" || transitionPending) return;
  if (Math.abs(w - rect.width) > 1 || Math.abs(h - rect.height) > 1) {
    resize();
    return;
  }
  const { text, action, x, y, width, height } = guideTag;
  const scale = Math.min(rect.width / w, rect.height / h);
  const hitWidth = Math.max(44, width * scale);
  const hitHeight = Math.max(44, height * scale);
  return {
    title: text,
    action,
    left: rect.left + rect.width / 2 + (x - w / 2) * scale - hitWidth / 2,
    top: rect.top + rect.height / 2 + (y - h / 2) * scale - hitHeight / 2,
    width: hitWidth,
    height: hitHeight,
  };
}
function draw(camera, moving = false) {
  if (!ctx || disposed || !w || !h) return;
  // #ifdef MP-WEIXIN
  if (props.obscured) {
    ctx.clearRect(0, 0, w, h);
    return;
  }
  // #endif
  if (zoomed !== view.zoom > 1.28) {
    zoomed = view.zoom > 1.28;
    emit("zoom", zoomed);
  }
  const spec = state();
  pose = camera || fitAtlas(w, h, spec);
  const chart = paintAtlas(ctx, w, h, { ...spec, moving }, pose);
  targets = chart.targets;
  // Doorplates in the wing views occupy the outer edges of each floor band.
  for (const p of chart.plates) {
    if (p.top + p.y + p.h / 2 < 0 || p.top + p.y - p.h / 2 > h) continue;
    const color =
      p.kind === "selected"
        ? "#ae4328"
        : p.zone === "wc"
          ? "#296052"
          : p.zone === "west"
            ? "#98451e"
            : "#255783";
    ctx.fillStyle = color;
    for (const s of p.segments) ctx.fillRect(s.x, p.top + s.y, s.width, s.height);
    ctx.beginPath();
    ctx.arc(p.pin.x, p.top + p.pin.y, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 1;
    ctx.stroke();
    chart.tags.push({
      x: p.x,
      y: p.y + p.top,
      width: p.w,
      height: p.h,
      color,
      text: p.text,
      action: { floor: p.floor, room: p.id },
      font: p.fontSize,
    });
  }
  if (props.frozen) {
    const candidates = chart.tags.filter((t) => t.action?.room && !t.large);
    guideTag =
      props.mode === "split"
        ? chart.tags.find((t) => t.text === "1F")
        : (candidates.find(
            (t) => t.action.room === (props.mode === "floor" ? "6107" : "6109"),
          ) ?? candidates[0]);
  }
  for (const t of chart.tags) {
    if (t.anchor) {
      ctx.lineWidth = 1.1;
      ctx.strokeStyle = t.color;
      ctx.fillStyle = t.color;
      ctx.beginPath();
      ctx.moveTo(...t.anchor);
      ctx.lineTo(t.x, t.y);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(...t.anchor, 2.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#fff";
      ctx.stroke();
    }
    if (t.action) {
      const { x, y, width, height } = t,
        a = width / 2 + 1,
        b = height / 2 + 2;
      targets.push({
        polygon: [
          [x - a, y - b],
          [x + a, y - b],
          [x + a, y + b],
          [x - a, y + b],
        ],
        action: t.action,
      });
    }
  }
  // #ifdef MP-WEIXIN
  // WeChat can composite the native canvas above sibling views. Draw
  // labels after all geometry, using the same rectangles as hit testing.
  paintAtlasLabels(ctx, chart.tags);
  if (props.frozen) {
    // Keep the preview in memory. Never write map positions to the photo album or disk.
    try {
      preview.value = canvas.toDataURL?.("image/png") || "";
    } catch {
      preview.value = "";
    }
  }
  // #endif
  // #ifdef H5
  if (chart.tags.length || tags.value.length) tags.value = chart.tags;
  // #endif
  position.value = view.offset;
  count.value = chart.layout.count;
  if (props.mode === "split") {
    const low = Math.round(view.offset) + 1,
      high = low + chart.layout.count - 1;
    const range = low + "-" + high + "-" + view.anchor;
    if (range !== lastRange) {
      lastRange = range;
      emit("range", { low, high, anchor: view.anchor });
    }
  }
}
function stop() {
  if (animation != null) clock.cancel(animation);
  animation = null;
  clearTimeout(wheelTimer);
  orbiting = false;
}
function fly(from = pose) {
  stop();
  const to = fitAtlas(w, h, state());
  if (!from || props.reducedMotion || props.frozen) return draw(to);
  const keys = Object.keys(to);
  if (keys.every((k) => Math.abs(to[k] - from[k]) < 0.001)) return draw(to);
  const duration = props.mode === "split" ? 370 : props.mode === "route" ? 320 : 540;
  // Preserve intermediate poses across a slow canvas resize, then catch
  // up with the original timeline as soon as frames are available.
  const started = Date.now();
  let t = 0;
  orbiting = true;
  function tick() {
    t = clamp((Date.now() - started) / duration, t, Math.min(1, t + 0.16));
    draw(interpolateAtlas(from, to, t), t < 1);
    if (t < 1) animation = clock.request(tick);
    else {
      animation = null;
      orbiting = false;
    }
  }
  tick();
}
function settle(offset, anchor) {
  stop();
  const { limit, count } = frame(),
    from = view.offset,
    to = clamp(Math.round(offset), 0, limit);
  view.anchor =
    anchor ??
    (to === 0 ? 1 : to === limit ? atlasLevels.length : to + Math.ceil(count / 2));
  if (props.reducedMotion || Math.abs(to - from) < 0.02) {
    view.offset = to;
    draw();
    return;
  }
  const begin = Date.now(),
    duration = Math.min(430, 145 + Math.abs(to - from) * 85);
  function tick() {
    const t = Math.min(1, (Date.now() - begin) / duration);
    view.offset = to + (from - to) * (1 - t) ** 3;
    draw();
    if (t < 1) animation = clock.request(tick);
  }
  tick();
}
function jump(n) {
  settle(n - 1 - Math.floor((frame().count - 1) / 2), n);
}
function reframe(restore) {
  const key = modeKey();
  if (restore && currentMode.startsWith("split:") && currentMode !== key)
    savedViews.set(currentMode, { ...view });
  currentMode = key;
  const prior = restore && savedViews.get(key);
  Object.assign(view, defaults, prior || {}, { anchor: props.anchor });
  const { count, limit } = frame();
  const priorOffset = prior && Math.round(prior.offset);
  const visible =
    prior && props.anchor > priorOffset && props.anchor <= priorOffset + count;
  const offset = visible ? priorOffset : props.anchor - 1 - Math.floor((count - 1) / 2);
  view.offset = clamp(offset, 0, limit);
  lastRange = "";
}
function reset() {
  reframe(false);
  fly();
}
function focusPosition() {
  if (!props.position) return reset();
  reframe(false);
  const camera = fitAtlas(w, h, state()),
    { x, z } = props.position;
  view.panX =
    -(
      (x - camera.ox) * Math.cos(camera.angle) -
      (z - camera.oz) * Math.sin(camera.angle)
    ) * camera.scale;
  view.panY =
    -(
      (x - camera.ox) * Math.sin(camera.angle) +
      (z - camera.oz) * Math.cos(camera.angle)
    ) *
    Math.sin(camera.tilt) *
    camera.scale;
  fly();
}
function zoomBy(factor) {
  stop();
  view.zoom = clamp(view.zoom * factor, 0.72, 3.2);
  if (view.zoom <= 1.28) {
    view.panX = 0;
    view.panY = 0;
  }
  draw();
}
function wheel(evt) {
  evt.preventDefault();
  if (!Number.isFinite(evt.deltaY)) return;
  const distance =
    evt.deltaY * (evt.deltaMode === 1 ? 16 : evt.deltaMode === 2 ? frame().step : 1);

  if (props.mode !== "split" || evt.ctrlKey || evt.metaKey)
    return zoomBy(Math.exp(-distance * 0.002));
  stop();
  view.offset = clamp(view.offset + distance / frame().step, 0, frame().limit);
  draw();
  wheelTimer = setTimeout(() => settle(view.offset), 125);
}
const point = (p) => [p.clientX ?? p.x, p.clientY ?? p.y];
const dist = (t) =>
  Math.hypot(point(t[1])[0] - point(t[0])[0], point(t[1])[1] - point(t[0])[1]) || 1;
const twist = (t) =>
  Math.atan2(point(t[1])[1] - point(t[0])[1], point(t[1])[0] - point(t[0])[0]);
function touchStart(e) {
  lastTouch = Date.now();
  start(e);
}
function mouseStart(e) {
  if (e.sourceCapabilities?.firesTouchEvents || Date.now() - lastTouch < 600) return;
  start(e);
}
function start(e) {
  if (!canvas || !bounds || props.frozen) return;
  if (orbiting) draw();
  stop();
  // #ifdef H5
  // uni-app subtracts the page header from pointer coordinates on H5.
  const rect = canvas.getBoundingClientRect();
  bounds = {
    left: rect.left,
    top: rect.top - (uni.getWindowInfo().windowTop || 0),
    width: rect.width,
    height: rect.height,
  };
  // #endif
  const [x, y] = point(e.touches?.[0] || e);
  const pinch = e.touches?.length > 1;
  gesture = {
    x,
    y,
    ...view,
    dist: pinch ? dist(e.touches) : 0,
    angle: pinch ? twist(e.touches) : 0,
    drag: false,
    lastY: y,
    lastMotion: e.timeStamp,
    speed: 0,
  };
}
function move(e) {
  if (!gesture) return;
  const g = gesture;
  if (e.touches?.length > 1) {
    if (!g.dist) {
      g.dist = dist(e.touches);
      g.angle = twist(e.touches);
    }
    g.drag = true;
    if (props.mode !== "route") view.rotation = g.rotation + twist(e.touches) - g.angle;
    view.zoom = clamp((g.zoom * dist(e.touches)) / g.dist, 0.72, 3.2);
    if (view.zoom <= 1.28) {
      view.panX = 0;
      view.panY = 0;
    }
    draw();
    return;
  }
  const [x, y] = point(e.touches?.[0] || e);
  const dx = x - g.x,
    dy = y - g.y;
  if (g.dist || (!g.drag && Math.hypot(dx, dy) < 5)) return;
  g.drag = true;
  g.vertical ??= props.mode === "split" && Math.abs(dy) > Math.abs(dx);
  if (g.vertical) {
    const speed = (y - g.lastY) / Math.max(12, e.timeStamp - g.lastMotion);
    g.speed = g.speed * 0.55 + speed * 0.45;
    g.lastY = y;
    g.lastMotion = e.timeStamp;
    view.offset = clamp(g.offset + dy / frame().step, 0, frame().limit);
  } else if (g.zoom > 1.28 || props.mode === "route") {
    view.panX = clamp(g.panX + dx, -w * view.zoom * 0.45, w * view.zoom * 0.45);
    if (props.mode !== "split") view.panY = clamp(g.panY + dy, -h * 0.6, h * 0.6);
  } else {
    view.rotation = g.rotation + dx * 0.009;
    if (props.mode !== "split") view.tilt = clamp(g.tilt - dy * 0.002, -0.75, 0.75);
  }
  draw();
}
function end(e) {
  if (!gesture) return;
  if (e.changedTouches) lastTouch = Date.now();
  const g = gesture;
  gesture = null;
  if (g.vertical) {
    const glide =
      !props.reducedMotion && e.timeStamp - g.lastMotion < 85
        ? clamp((g.speed * 87) / frame().step, -1.4, 1.4)
        : 0;
    return settle(view.offset + glide);
  }
  if (g.drag || g.dist) return;
  // #ifdef H5
  selectAt(g, bounds);
  // #endif
  // #ifdef MP-WEIXIN
  // On page entry WeChat may finish laying out its header after the first
  // draw, without a window resize event. Query only for taps, never for drags.
  const painted = targets;
  uni
    .createSelectorQuery()
    .in(owner)
    .select(".atlas")
    .boundingClientRect((rect) => {
      if (disposed || props.frozen || painted !== targets || !rect?.width || !rect.height)
        return;
      selectAt(g, rect);
      if (rect.width !== w || rect.height !== h) resize();
    })
    .exec();
  // #endif
}
function selectAt(g, rect) {
  const action = hitDisplayedAtlas(targets, g, rect, w, h);
  if (action) {
    lastTap = null;
    return emit("choose", action);
  }
  const now = Date.now();
  if (
    lastTap &&
    now - lastTap.time < 340 &&
    Math.hypot(g.x - lastTap.x, g.y - lastTap.y) < 30
  ) {
    lastTap = null;
    emit("expand");
  } else lastTap = { time: now, x: g.x, y: g.y };
}
function cancel() {
  if (gesture?.vertical) settle(view.offset);
  gesture = null;
}
let transitionPending = false,
  measure = 0;
function resize() {
  if (disposed || !canvas) return;
  const token = ++measure;
  // #ifdef MP-WEIXIN
  if (typeof wx.nextTick === "function") return wx.nextTick(() => measureAtlas(token));
  // #endif
  measureAtlas(token);
}
function measureAtlas(token) {
  if (disposed || token !== measure) return;
  uni
    .createSelectorQuery()
    .in(owner)
    .select(".atlas")
    .boundingClientRect((rect) => {
      if (disposed || token !== measure || !rect?.width || !rect?.height) return;
      const changed = w !== rect.width || h !== rect.height;
      const from = pose && {
        ...pose,
        bottom: pose.bottom + (bounds.top - rect.top),
        center: pose.center + (bounds.left - rect.left),
      };
      bounds = rect;
      if (!changed && !transitionPending) return;
      if (changed) {
        w = rect.width;
        h = rect.height;
        const scale = Math.min(
          2,
          uni.getSystemInfoSync().pixelRatio || 1,
          props.frozen ? 1280 / Math.max(w, h) : Infinity,
        );
        canvas.width = Math.round(w * scale);
        canvas.height = Math.round(h * scale);
        try {
          ctx = canvas.getContext("2d");
        } catch {
          ctx = null;
        }
        if (!ctx) {
          error.value = true;
          return;
        }
        if (ctx.setTransform) ctx.setTransform(scale, 0, 0, scale, 0, 0);
        else ctx.scale(scale, scale);
      }
      if (transitionPending || !pose) {
        reframe(true);
      } else if (props.mode === "split") {
        view.offset = clamp(
          view.anchor - 1 - Math.floor((frame().count - 1) / 2),
          0,
          frame().limit,
        );
      }
      transitionPending = false;
      fly(from);
    })
    .exec();
}
function openDirectory() {
  uni.navigateTo({ url: "/pages/search/search?entry=directory" });
}
async function mountCanvas() {
  error.value = false;
  w = 0;
  h = 0;
  pose = null;
  await nextTick();
  if (disposed) return;
  // #ifdef H5
  const host = owner.$el.querySelector(".atlas-surface");
  canvas = document.createElement("canvas");
  canvas.style.cssText = "width:100%;height:100%;display:block;touch-action:none";
  canvas.addEventListener("wheel", wheel, { passive: false });
  host.replaceChildren(canvas);
  if (typeof ResizeObserver !== "undefined") {
    observer?.disconnect();
    observer = new ResizeObserver(resize);
    observer.observe(host);
  }
  resize();
  // #endif
  // #ifdef MP-WEIXIN
  if (props.frozen) {
    try {
      canvas = wx.createOffscreenCanvas?.({ type: "2d", width: 1, height: 1 });
      if (canvas) resize();
    } catch {
      preview.value = "";
    }
    return;
  }
  uni
    .createSelectorQuery()
    .in(owner)
    .select("#atlas-canvas")
    .fields({ node: true })
    .exec((res) => {
      if (disposed || props.frozen) return;
      canvas = res?.[0]?.node;
      if (!canvas) {
        error.value = true;
        return;
      }
      clock = createFrameScheduler(canvas);
      resize();
    });
  // #endif
}
onMounted(() => {
  mountCanvas();
  uni.onWindowResize?.(resize);
});
watch(
  [
    () => props.mode,
    () => props.wing,
    () => props.floor,
    () => props.selected?.id,
    () => props.route,
    () => props.focusFloor,
    () => props.focusStep,
    () => props.focusLeg,
    () => passageStatus.value?.passageRevision,
  ],
  async () => {
    lastTap = null;
    gesture = null;
    stop();
    transitionPending = true;
    await nextTick();
    resize();
  },
);
watch(
  [() => props.numbers, () => props.position?.id, () => props.reducedMotion],
  ([numbers], [previous]) => {
    if (transitionPending) return;
    if (numbers !== previous) {
      reframe(false);
      fly();
      return;
    }
    stop();
    draw();
  },
  { flush: "post" },
);
// #ifdef MP-WEIXIN
watch(
  () => props.frozen,
  () => {
    stop();
    measure++;
    canvas = ctx = gesture = null;
    preview.value = "";
    mountCanvas();
  },
);
watch(
  () => props.obscured,
  () => draw(),
);
// #endif
onBeforeUnmount(() => {
  disposed = true;
  stop();
  canvas?.removeEventListener?.("wheel", wheel);
  observer?.disconnect();
  uni.offWindowResize?.(resize);
});
defineExpose({ jump, reset, resize, zoomBy, focusPosition, guideMarker });
</script>
<style scoped>
.atlas,
.atlas-surface {
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
  width: 100%;
  height: 100%;
  touch-action: none;
  overflow: hidden;
  user-select: none;
  cursor: grab;
}
.atlas,
.atlas-surface {
  z-index: 0;
}
.atlas-tag,
.atlas-error,
.track {
  z-index: 2;
}
.atlas:active {
  cursor: grabbing;
}
.atlas-tag {
  pointer-events: none;
  position: absolute;
  display: flex;
  align-items: center;
  justify-content: center;
  transform: translate(-50%, -50%);
  line-height: 1;
  border: 1px solid;
  border-radius: 5px;
  font-size: 13px;
  font-weight: 650;
  white-space: nowrap;
  box-shadow: 0 1px 3px #362a2212;
}
.atlas-tag:focus-visible {
  outline: 2px solid #22587a;
  outline-offset: 2px;
}
.atlas-tag.large {
  font-size: 15px;
  font-weight: 700;
  border-radius: 9px;
  box-shadow: 0 3px 8px #282d3540;
}
.atlas-tag.landmark {
  border-radius: 8px;
  background: white;
  font-weight: 680;
  box-shadow: 0 3px 8px #292c3224;
  letter-spacing: 0.3px;
}
.atlas-tag.landmark.large {
  font-size: 14px;
}
.atlas-tag[role="button"] {
  cursor: pointer;
}
.track {
  position: absolute;
  right: 5px;
  width: 3px;
  height: 70px;
  top: 43%;
  border-radius: 4px;
  background: #302e2a12;
  pointer-events: none;
}
.track > view {
  position: absolute;
  width: 100%;
  border-radius: 4px;
  background: #89857d;
}
.atlas-error {
  position: absolute;
  top: 40%;
  width: 100%;
  text-align: center;
}
.atlas-error button {
  color: var(--accent);
  padding: 10px;
}
</style>
