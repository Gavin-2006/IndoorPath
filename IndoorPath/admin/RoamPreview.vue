<script setup>
import { onMounted, onBeforeUnmount, ref, watch } from "vue";
import * as THREE from "three";
import { createCollegeInterior } from "../src/scene/collegeInterior.js";
import { createWalkSpace, groundHeight } from "../src/services/walkSpace.js";
import { surveyOrigin } from "../src/services/roamFloors.js";
import lowerUrl from "../src/static/walk/college-1f.jpg?url";
import upperUrl from "../src/static/walk/upper.jpg?url";

const props = defineProps({
  model: Object,
  selected: String,
  point: [String, Object],
  trip: Object,
});
const emit = defineEmits(["select", "arrive", "cancel"]);
const progress = ref(0),
  playing = ref(false);
const viewport = ref(null),
  fullscreenButton = ref(null),
  expanded = ref(false),
  canvas = ref(null),
  error = ref("");
const camera = new THREE.PerspectiveCamera(68, 1, 0.07, 140);
let renderer, interior, space, observer, pose, pitch, drag;
const keys = new Set();
const stick = ref({ x: 0, y: 0 });
let pad;
let frame = null,
  last = 0;
const moving = () => keys.size || stick.value.x || stick.value.y;
function walk(now) {
  // Match the visitor's walking and turning speeds, including diagonal movement
  // and the upper bound on elapsed time when a frame stalls.
  const seconds = Math.min(100, Math.max(0, now - last)) / 1000;
  last = Math.max(now, last);
  const held = (key) => Number(keys.has(key));
  const turn = held("ArrowRight") - held("ArrowLeft");
  const right = held("KeyD") - held("KeyA") + stick.value.x;
  const forward =
    held("KeyW") - held("KeyS") + held("ArrowUp") - held("ArrowDown") - stick.value.y;
  pose.yaw += turn * 2.1 * seconds;
  space.move(pose, pose.yaw, right, forward, 2.35 * seconds);
}
// Manual input, texture updates and passage playback share one pending frame.
function requestRender() {
  if (renderer && frame === null) frame = requestAnimationFrame(advance);
}
function advance(now) {
  frame = null;
  if (playing.value && props.trip) {
    progress.value = Math.min(
      1,
      progress.value +
        Math.max(0, Math.min(150, now - last)) / (1000 * props.trip.duration),
    );
    last = now;
    pose = props.trip.sample(progress.value);
  } else if (moving() && !props.trip) walk(now);
  render();
  if (playing.value && progress.value >= 1) {
    pause();
    emit("arrive", props.trip);
  } else if (playing.value || moving()) requestRender();
}
function pause() {
  playing.value = false;
}
function play() {
  if (playing.value || !props.trip) return;
  last = performance.now();
  playing.value = true;
  requestRender();
}
function seek(e) {
  pause();
  progress.value = Number(e.target.value);
  pose = props.trip.sample(progress.value);
  requestRender();
}
function renderAt(view, look) {
  const { x, z, yaw } = view,
    y = view.eye ?? 1.77 + (props.model.building.floor === 1 ? groundHeight(z) : 0.32),
    angle = Math.min(1.4, Math.max(-1.4, look + (view.pitch || 0)));
  camera.position.set(x, y, z);
  camera.lookAt(x + Math.sin(yaw), y + Math.tan(angle), z - Math.cos(yaw));
  camera.updateMatrixWorld(true);
  interior.render(renderer, camera, view.open, view.floor);
}
function render() {
  if (renderer && pose && interior) renderAt(pose, pitch);
}
// Copy the stair views in the same frame and restore the camera before paint.
// Never take a screenshot of the surrounding management page or chat.
function references(views) {
  if (!renderer || !pose || !interior || props.trip || !canvas.value.width) return [];
  try {
    return views.map(({ id, view }) => {
      renderAt(view, 0);
      const frame = document.createElement("canvas");
      const scale = Math.min(1, 480 / Math.max(canvas.value.width, canvas.value.height));
      frame.width = Math.round(canvas.value.width * scale);
      frame.height = Math.round(canvas.value.height * scale);
      frame.getContext("2d").drawImage(canvas.value, 0, 0, frame.width, frame.height);
      return { id, frame };
    });
  } finally {
    render();
  }
}
function focus() {
  if (!space || props.trip) return;
  stopInput();
  const floor = props.model.building.floor;
  const r = props.model.rooms.find((d) => d.id === props.selected);
  pitch = 0;
  if (r) {
    const yaw = { north: Math.PI, south: 0, west: Math.PI / 2, east: -Math.PI / 2 }[
      r.doorSide
    ];
    for (let dist = 2.46; dist >= 0.41; dist -= 0.12) {
      pose = {
        x: r.doorX - Math.sin(yaw) * dist,
        z: r.doorZ + Math.cos(yaw) * dist,
        yaw,
      };
      if (space.canStand(pose.x, pose.z)) break;
    }
    pitch = 0.03;
  } else if (typeof props.point === "object") pose = { ...props.point };
  else if (props.point === "west") pose = { x: -8.85, z: -8, yaw: -Math.PI / 2 };
  else if (props.point === "atrium") pose = { x: -11, z: 6.6, yaw: -2.89 };
  else pose = surveyOrigin(floor, props.point);
  requestRender();
}
function rebuild() {
  if (!renderer) return;
  pause();
  stopInput();
  interior?.dispose();
  const model = props.model,
    trip = props.trip;
  const lower = trip ? trip.id === "hall" : model.building.floor === 1;
  space = createWalkSpace(model);
  interior = createCollegeInterior(
    THREE,
    canvas.value,
    {
      ...(trip ? { passage: trip, building: {}, rooms: [], facilities: [] } : model),
      finishUrl: lower ? lowerUrl : upperUrl,
      adjacentFinishUrl: lower ? upperUrl : lowerUrl,
    },
    requestRender,
  );
  if (trip) {
    pitch = 0;
    progress.value = 0;
    pose = trip.sample(0);
    play();
  } else focus();
}
function resize() {
  const { clientWidth: w, clientHeight: h } = canvas.value;
  if (!w || !h) return;
  // Limit GPU work when filling a high-density display.
  const ratio = Math.min(2, window.devicePixelRatio, Math.sqrt(3_000_000 / (w * h)));
  renderer.setDrawingBufferSize(w, h, ratio);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  render();
}
function activate() {
  canvas.value.focus({ preventScroll: true });
}
function setExpanded(value) {
  stopInput();
  expanded.value = value;
  activate();
}
function syncFullscreen() {
  if (viewport.value) setExpanded(document.fullscreenElement === viewport.value);
}
async function toggleFullscreen() {
  const el = viewport.value;
  if (document.fullscreenElement === el) {
    await document.exitFullscreen().catch(syncFullscreen);
  } else if (expanded.value) {
    setExpanded(false);
  } else {
    // Some embedded pages and mobile browsers can only fill the current tab.
    if (el.requestFullscreen && document.fullscreenEnabled) {
      try {
        await el.requestFullscreen();
        return;
      } catch {
        if (!el.isConnected) return;
      }
    }
    setExpanded(true);
  }
}
function viewportKey(e) {
  if (error.value || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
  if (
    (e.code === "KeyF" && e.target === canvas.value) ||
    (expanded.value && e.key === "Escape")
  ) {
    e.preventDefault();
    if (!e.repeat) toggleFullscreen();
  } else if (expanded.value && e.key === "Tab") {
    // Keep keyboard focus on visible controls even in windowed fullscreen.
    if (e.shiftKey && e.target === canvas.value) {
      e.preventDefault();
      fullscreenButton.value.focus();
    } else if (!e.shiftKey && e.target === fullscreenButton.value) {
      e.preventDefault();
      activate();
    }
  }
}
function start(e) {
  if (drag || e.button !== 0) return;
  activate();
  canvas.value.setPointerCapture(e.pointerId);
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
}
function move(e) {
  if (drag?.id !== e.pointerId || !pose) return;
  const x = e.clientX - drag.x,
    y = e.clientY - drag.y;
  if (!drag.moved && Math.hypot(x, y) < 4) return;
  drag.x = e.clientX;
  drag.y = e.clientY;
  drag.moved = true;
  pose.yaw += x * 0.008;
  pitch = Math.max(-1.2, Math.min(1.35, pitch - y * 0.007));
  requestRender();
}
function cancelDrag(e) {
  if (drag?.id === e.pointerId) drag = null;
}
function select(e) {
  if (drag?.id !== e.pointerId) return;
  const click = !drag.moved;
  drag = null;
  if (!click || !interior || props.trip) return;
  const rect = canvas.value.getBoundingClientRect(),
    ray = new THREE.Raycaster();
  ray.setFromCamera(
    new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      1 - ((e.clientY - rect.top) / rect.height) * 2,
    ),
    camera,
  );
  const id = interior.pick(ray);
  if (id) emit("select", id);
}
function key(e) {
  if (!pose || props.trip) return;
  if (e.type === "keydown") {
    if (
      e.metaKey ||
      e.ctrlKey ||
      e.altKey ||
      e.isComposing ||
      !/^(Key[WASD]|Arrow(Left|Right|Up|Down))$/.test(e.code)
    )
      return;
    e.preventDefault();
    if (e.repeat || keys.has(e.code)) return;
    if (!moving()) last = performance.now();
    keys.add(e.code);
  } else {
    if (!keys.has(e.code)) return;
    // Include a quick tap that started and ended between animation frames.
    walk(performance.now());
    keys.delete(e.code);
  }
  requestRender();
}
function pressPad(e) {
  if (pad || props.trip || !pose) return;
  activate();
  const el = e.currentTarget;
  el.setPointerCapture(e.pointerId);
  const rect = el.getBoundingClientRect();
  pad = { id: e.pointerId, x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  steer(e);
}
function steer(e) {
  if (pad?.id !== e.pointerId) return;
  const x = e.clientX - pad.x,
    y = e.clientY - pad.y;
  const len = Math.hypot(x, y),
    gain = len < 4 ? 0 : 1 / Math.max(len, 28);
  if (!moving()) last = performance.now();
  stick.value = { x: x * gain, y: y * gain };
  requestRender();
}
function releasePad(e) {
  if (!pad || (e && pad.id !== e.pointerId)) return;
  pad = null;
  stick.value = { x: 0, y: 0 };
}
function stopInput() {
  drag = null;
  keys.clear();
  releasePad();
}
onMounted(() => {
  try {
    renderer = new THREE.WebGLRenderer({ canvas: canvas.value, antialias: true });
    window.addEventListener("blur", stopInput);
    document.addEventListener("visibilitychange", stopInput);
    observer = new ResizeObserver(resize);
    observer.observe(canvas.value);
    resize();
    rebuild();
  } catch {
    error.value = "无法显示三维预览，请检查浏览器的图形加速设置。";
  }
});
watch([() => props.model, () => props.trip], rebuild);
watch(
  () => props.trip,
  () => {
    if (expanded.value) activate();
  },
);
watch(
  () => [props.selected, props.point],
  () => {
    if (space) focus();
  },
);
onBeforeUnmount(() => {
  pause();
  stopInput();
  window.removeEventListener("blur", stopInput);
  document.removeEventListener("visibilitychange", stopInput);
  if (frame !== null) cancelAnimationFrame(frame);
  observer?.disconnect();
  interior?.dispose();
  renderer?.dispose();
  renderer?.forceContextLoss?.();
  renderer = null;
});
defineExpose({ focus, activate, references });
</script>
<template>
  <div class="preview-area">
    <div
      ref="viewport"
      class="preview-frame"
      :class="{ expanded }"
      @fullscreenchange="syncFullscreen"
      @keydown="viewportKey"
    >
      <canvas
        ref="canvas"
        tabindex="0"
        aria-label="漫游预览，按 WASD 行走，方向键转向，F 切换全屏"
        @pointerdown="start"
        @pointermove="move"
        @pointerup="select"
        @pointercancel="cancelDrag"
        @lostpointercapture="cancelDrag"
        @blur="stopInput"
        @keydown="key"
        @keyup="key"
      ></canvas>
      <slot v-if="expanded && !trip" name="locations" />
      <div
        v-if="!trip && !error"
        class="move-pad"
        role="group"
        aria-label="拖动摇杆行走，松开停止"
        @pointerdown.prevent="pressPad"
        @pointermove="steer"
        @pointerup="releasePad"
        @pointercancel="releasePad"
        @lostpointercapture="releasePad"
        @contextmenu.prevent
      >
        <span
          :style="{
            transform: 'translate(' + stick.x * 28 + 'px,' + stick.y * 28 + 'px)',
          }"
        ></span>
      </div>
      <div v-if="trip" class="transport">
        <button @click="playing ? pause() : play()">
          {{ playing ? "暂停" : "继续" }}
        </button>
        <span>{{ trip.from }}F → {{ trip.to }}F</span>
        <input
          type="range"
          min="0"
          max="1"
          step="0.001"
          :value="progress"
          aria-label="换层进度"
          @input="seek"
        />
        <span>{{ Math.round(progress * 100) }}%</span>
        <button @click="emit('cancel')">退出试走</button>
      </div>
      <div v-if="error" role="alert">{{ error }}</div>
      <button
        v-else
        ref="fullscreenButton"
        class="fullscreen-toggle"
        type="button"
        :title="expanded ? '退出全屏（Esc）' : '全屏（F）'"
        @click="toggleFullscreen"
      >
        <Icon :name="expanded ? 'shrink' : 'expand'" :size="17" />
        {{ expanded ? "退出全屏" : "全屏" }}
      </button>
    </div>
  </div>
</template>
<style scoped>
.preview-area {
  height: clamp(290px, 45vh, 620px);
}
.preview-frame {
  position: relative;
  height: 100%;
  border-radius: 12px;
  overflow: hidden;
  background: #f4f3ef;
}
.preview-frame.expanded {
  position: fixed;
  inset: 0;
  z-index: 100;
  border-radius: 0;
  overscroll-behavior: contain;
}
.fullscreen-toggle,
:slotted(.locations) {
  position: absolute;
  top: max(12px, env(safe-area-inset-top));
  color: white;
  background-color: #13251fce;
  border: 1px solid #ffffff55;
  font-size: 14px;
  font-weight: 500;
}
.fullscreen-toggle {
  right: max(12px, env(safe-area-inset-right));
  padding: 7px 11px;
}
.fullscreen-toggle:hover,
:slotted(.locations:hover) {
  background-color: #13251ff5;
}
.fullscreen-toggle:focus-visible,
:slotted(.locations:focus-visible) {
  outline: 2px solid white;
}
canvas {
  display: block;
  width: 100%;
  height: 100%;
  touch-action: none;
  cursor: grab;
}
canvas:active {
  cursor: grabbing;
}
.move-pad {
  display: none;
  position: absolute;
  bottom: max(16px, env(safe-area-inset-bottom));
  left: max(16px, env(safe-area-inset-left));
  width: 90px;
  height: 90px;
  border: 1px solid #ffffffbd;
  border-radius: 50%;
  touch-action: none;
  background: #16241e55;
  place-items: center;
}
.move-pad span {
  border-radius: 50%;
  width: 34px;
  height: 34px;
  background: #fffffff2;
  box-shadow: 0 2px 8px #18261444;
  pointer-events: none;
}
@media (any-pointer: coarse) {
  .move-pad {
    display: grid;
  }
}
.transport {
  position: absolute;
  inset: auto max(8px, env(safe-area-inset-right)) max(8px, env(safe-area-inset-bottom))
    max(8px, env(safe-area-inset-left));
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px;
  border-radius: 10px;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  background: #ffffffed;
}
.transport input {
  flex: 1;
  min-width: 24px;
  accent-color: var(--green);
}
.transport button {
  padding: 5px 8px;
}
@media (max-width: 520px) {
  .transport {
    flex-wrap: wrap;
  }
  .transport input {
    flex-basis: 100%;
    order: -1;
  }
  .transport button:last-child {
    margin-left: auto;
  }
}
.preview-frame [role="alert"] {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
}
</style>
