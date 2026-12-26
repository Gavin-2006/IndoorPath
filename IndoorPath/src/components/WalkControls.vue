<template>
  <view class="walk-hud">
    <view
      class="move-pad"
      role="group"
      aria-label="移动摇杆，拖动行走，松开停止"
      @touchstart.stop.prevent="press"
      @touchmove.stop.prevent="drag"
      @touchend.stop.prevent="release"
      @touchcancel.stop.prevent="stop"
      @mousedown.stop.prevent="mousePress"
      @contextmenu.prevent
    >
      <view
        v-for="n in 4"
        :key="n"
        class="pad-tick"
        :style="{ transform: 'rotate(' + (n - 1) * 90 + 'deg)' }"
      />
      <view
        class="stick"
        :class="{ held }"
        :style="{ transform: 'translate(' + dx + 'px,' + dy + 'px)' }"
      />
    </view>
    <view class="walk-actions">
      <slot />
      <text class="walk-hint">{{
        hint || (keyboard ? "WASD 移动 · 拖动转向" : "摇杆移动 · 拖动转向")
      }}</text>
    </view>
  </view>
</template>
<script setup>
defineProps({ hint: String });
import { ref, getCurrentInstance, onMounted, onBeforeUnmount } from "vue";
defineOptions({ options: { virtualHost: true } });
const emit = defineEmits(["steer"]);
const instance = getCurrentInstance();
const dx = ref(0),
  dy = ref(0),
  held = ref(false);
const keys = new Set();
let keyboard = false;
let pointer, center;
const radius = 36;
function steer() {
  const axis = (positive, negative) =>
    Number(keys.has(positive)) - Number(keys.has(negative));
  emit("steer", {
    right: dx.value / radius + axis("KeyD", "KeyA"),
    forward: -dy.value / radius + axis("KeyW", "KeyS") + axis("ArrowUp", "ArrowDown"),
    turn: axis("ArrowRight", "ArrowLeft"),
  });
}
function update(p) {
  const x = p.clientX - center.x,
    y = p.clientY - center.y;
  const r = Math.hypot(x, y);
  const gain = r < 4 ? 0 : Math.min(1, radius / r);
  dx.value = Math.round(x * gain);
  dy.value = Math.round(y * gain);
  steer();
}
function start(p, id) {
  if (held.value) return;
  held.value = true;
  pointer = id;
  center = { x: p.clientX, y: p.clientY };
  const query = uni.createSelectorQuery().in(instance.proxy);
  query
    .select(".move-pad")
    .boundingClientRect((rect) => {
      if (!rect || !held.value || pointer !== id) return;
      center = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      if (!dx.value && !dy.value) update(p);
    })
    .exec();
}
function press(e) {
  const p = e.changedTouches[0];
  if (p) start(p, p.identifier);
}
function drag(e) {
  const p = Array.from(e.changedTouches).find((t) => t.identifier === pointer);
  if (held.value && p) update(p);
}
function release(e) {
  if (Array.from(e.changedTouches).some((t) => t.identifier === pointer)) releasePad();
}
function releasePad() {
  held.value = false;
  pointer = null;
  dx.value = dy.value = 0;
  steer();
}
function stop() {
  keys.clear();
  releasePad();
}
function mousePress(e) {
  if (e.button === 0 && !e.sourceCapabilities?.firesTouchEvents) start(e, "mouse");
}
// #ifdef H5
keyboard = window.matchMedia("(pointer: fine)").matches;
function mouseMove(e) {
  if (pointer === "mouse") update(e);
}
function mouseUp() {
  if (pointer === "mouse") releasePad();
}
function key(e) {
  if (e.type === "keyup") {
    if (keys.delete(e.code)) steer();
    return;
  }
  if (
    e.altKey ||
    e.ctrlKey ||
    e.metaKey ||
    e.isComposing ||
    e.target?.matches?.("input,textarea,[contenteditable]")
  )
    return;
  if (!/^(Key[WASD]|Arrow(Left|Right|Up|Down))$/.test(e.code)) return;
  e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  steer();
}
const handlers = {
  keydown: key,
  keyup: key,
  mousemove: mouseMove,
  mouseup: mouseUp,
  blur: stop,
};
onMounted(() => {
  for (const [name, fn] of Object.entries(handlers)) window.addEventListener(name, fn);
});
onBeforeUnmount(() => {
  for (const [name, fn] of Object.entries(handlers)) window.removeEventListener(name, fn);
});
// #endif
onBeforeUnmount(stop);
</script>
<style scoped>
.walk-hud {
  position: absolute;
  z-index: 4;
  left: 0;
  right: 0;
  bottom: 0;
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  padding: 28px 21px calc(24px + env(safe-area-inset-bottom));
  background: linear-gradient(transparent, #191a2129);
  pointer-events: none;
  user-select: none;
}
.move-pad,
.walk-actions {
  pointer-events: auto;
}
.move-pad {
  width: 116px;
  height: 116px;
  border-radius: 50%;
  flex: none;
  background: radial-gradient(circle, #1318235e, #191e2891);
  border: 1.5px solid #ffffff9e;
  box-shadow:
    0 4px 16px #12141e26,
    inset 0 0 0 6px #ffffff0e;
  display: flex;
  justify-content: center;
  align-items: center;
  position: relative;
  touch-action: none;
  cursor: grab;
}
.pad-tick {
  width: 100%;
  height: 100%;
  position: absolute;
  pointer-events: none;
}
.pad-tick:before {
  content: "";
  position: absolute;
  top: 10px;
  left: 50%;
  width: 8px;
  height: 8px;
  border-top: 2px solid white;
  border-left: 2px solid white;
  transform: translateX(-50%) rotate(45deg);
}
.stick {
  width: 45px;
  height: 45px;
  border-radius: 50%;
  pointer-events: none;
  background: linear-gradient(145deg, #fff, #e5e6e9);
  box-shadow: 0 2px 7px #10131e69;
}
.stick.held {
  background: #ffede4;
  border: 3px solid white;
}
.walk-actions {
  display: flex;
  align-items: flex-end;
  gap: 9px;
  flex-direction: column;
}
.walk-hint {
  color: white;
  font-size: 12px;
  background: #171d29ab;
  padding: 6px 11px;
  border-radius: 18px;
  pointer-events: none;
}
/* #ifdef MP-WEIXIN */
.walk-hud {
  height: var(--walk-space);
  box-sizing: border-box;
  padding: 10px 21px;
  align-items: center;
  background: var(--surface);
}
.walk-hint {
  background: transparent;
  color: var(--ink-secondary);
  padding: 0;
}
.move-pad {
  width: 108px;
  height: 108px;
  background: radial-gradient(circle, #757981, #414750);
  border: 1px solid #353c44;
}
/* #endif */
@media (max-height: 550px) {
  .walk-hud {
    padding: 12px 15px;
  }
  .move-pad {
    width: 100px;
    height: 100px;
  }
  .walk-hint {
    display: none;
  }
}
</style>
