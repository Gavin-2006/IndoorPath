<script setup>
import { computed, onMounted, onUnmounted, ref } from "vue";
import { carFromLink, closedCars } from "../src/data/liftCars.js";
import Plan from "./Plan.vue";

const props = defineProps({
  row: Object,
  anchor: HTMLElement,
  floors: Array,
  connections: Array,
  closed: Object,
});
const emit = defineEmits(["enter", "leave", "dismiss"]);
const card = ref(null);
const levels = computed(() =>
  props.row.floors.map((n) => {
    const floor = props.floors.find((f) => f.building.floor === n);
    const car = carFromLink(props.row.item?.id);
    const ids = car
      ? [car]
      : props.row.nodes.filter((p) => p.floor === n).map((p) => p.nodeId);
    return { n, floor, ids };
  }),
);

function dismiss() {
  emit("dismiss");
}
function onScroll(e) {
  if (e.target !== card.value) dismiss();
}
function onKey(e) {
  if (e.key === "Escape") dismiss();
}
onMounted(() => {
  const target = props.anchor.getBoundingClientRect();
  const el = card.value;
  const gap = 12;
  const right = target.right;
  const width = document.documentElement.clientWidth;
  const height = document.documentElement.clientHeight;
  const tableTop = props.anchor.closest(".table-wrap").getBoundingClientRect().top;
  let left = right;
  let top = Math.max(tableTop, (target.top + target.bottom - el.offsetHeight) / 2);
  // Narrow windows need the preview above or below the link to keep it hoverable.
  if (right + el.offsetWidth > width - gap) {
    left = Math.max(gap, Math.min(target.left, width - el.offsetWidth - gap));
    const below = height - target.bottom >= target.top;
    const space = below ? height - target.bottom : target.top;
    el.style.maxHeight = Math.max(0, space - 2 * gap) + "px";
    top = below ? target.bottom + gap : target.top - el.offsetHeight - gap;
  }
  el.style.left = left + "px";
  el.style.top = Math.max(gap, Math.min(top, height - gap - el.offsetHeight)) + "px";
  window.addEventListener("scroll", onScroll, true);
  window.addEventListener("resize", dismiss);
  window.addEventListener("blur", dismiss);
  window.addEventListener("keydown", onKey);
});
onUnmounted(() => {
  window.removeEventListener("scroll", onScroll, true);
  window.removeEventListener("resize", dismiss);
  window.removeEventListener("blur", dismiss);
  window.removeEventListener("keydown", onKey);
});
</script>
<template>
  <Teleport to="body">
    <div
      id="passage-preview"
      role="tooltip"
      ref="card"
      @pointerenter="emit('enter')"
      @pointerleave="emit('leave')"
    >
      <div class="map-title">
        <Icon name="pin" :size="17" /><strong>{{ row.name }}</strong>
        <span v-if="row.blocked">{{ row.label }}</span>
      </div>
      <figure v-for="{ n, floor, ids } in levels" :key="n" class="mini-map">
        <Plan
          v-if="floor"
          :floor="floor"
          :closed-lifts="closedCars(connections, closed, n)"
          :highlighted="ids"
          decoration
        />
        <span v-else>本层暂无地图</span>
        <b v-if="row.kind !== 'floor'">{{ n }}F</b>
      </figure>
    </div>
  </Teleport>
</template>
<style scoped>
#passage-preview {
  position: fixed;
  z-index: 4;
  width: min(clamp(320px, 36vw, 366px), calc(100vw - 24px));
  max-height: calc(100vh - 24px);
  overflow: auto;
  overscroll-behavior: contain;
  background: white;
  border: 1px solid var(--line);
  border-radius: 13px;
  box-shadow:
    0 8px 30px #3029191a,
    0 2px 6px #3029190d;
}
.map-title {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 11px 15px;
  color: var(--green);
}
.map-title strong {
  font-weight: 600;
  color: var(--ink);
}
.map-title span {
  margin-left: auto;
  flex: none;
  color: var(--accent);
  font-size: 12px;
  font-weight: 600;
}
.mini-map {
  margin: 0;
  position: relative;
  height: clamp(160px, 24vh, 200px);
  display: grid;
  place-items: center;
  background:
    radial-gradient(#dfdbd1 0.8px, transparent 1px) center/18px 18px,
    #faf9f6;
  border-top: 1px solid var(--line);
  color: var(--muted);
}
.mini-map:only-of-type {
  height: clamp(180px, 30vh, 230px);
}
.mini-map b {
  position: absolute;
  top: 10px;
  left: 12px;
  font-weight: 600;
  font-size: 12px;
  padding: 2px 8px;
  background: #e7f1eb;
  color: var(--green);
  border-radius: 5px;
}
.mini-map .plan {
  pointer-events: none;
}
</style>
