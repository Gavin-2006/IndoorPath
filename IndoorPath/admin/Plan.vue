<script setup>
import { carLetter } from "../src/data/liftCars.js";
import { ref, computed, watch } from "vue";
import { useMapViewport } from "./mapViewport.js";
import MapRotation from "./MapRotation.vue";
import { placeLabels } from "./roomLabels.js";
import { objectKey, objectTitle } from "./floorObjects.js";
import { facingOf, stairStep } from "../src/services/mapObjects.js";
import { curvedStairSections } from "../src/services/floorGeometry.js";
const props = defineProps({
  showCodes: Boolean,
  pickObjects: Boolean,
  highlighted: Array,
  highlightFloor: Boolean,
  floor: Object,
  selected: String,
  decoration: Boolean,
  closures: Array,
  closedLifts: Array,
});
const emit = defineEmits(["select"]);
const surface = ref();
const {
  size,
  unit,
  scale,
  angle,
  axes,
  camera,
  reset: home,
  lookAt,
  turn,
  zoom,
  point,
  pan,
  begin,
  gesture,
  end,
  events,
} = useMapViewport(surface, () => props.floor.building.bounds, {
  oblique: true,
  disabled: props.decoration,
});
const hovered = ref("");
let drag,
  moved = false;
function reset() {
  hovered.value = "";
  home();
}
watch(() => props.floor, reset);

watch(
  () => props.highlighted,
  (ids) => {
    if (ids?.length) reset();
  },
);
watch(
  () => props.selected,
  (id) => {
    if (!id || scale.value <= 1) return;
    const room = props.floor.rooms.find((r) => r.id === id);
    if (room) lookAt(room.x, room.z);
  },
);
function start(e) {
  if (props.decoration || e.button > 2) return;
  if (begin(e)) {
    drag = null;
    moved = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    return;
  }
  moved = false;
  drag = { x: e.clientX, y: e.clientY, anchor: point(e) };
}
function move(e) {
  if (props.decoration || gesture(e) || !drag) return;
  if (!moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return;
  if (!moved) e.currentTarget.setPointerCapture(e.pointerId);
  moved = true;
  pan(drag.anchor, e);
}
function finish(e) {
  end(e);
  drag = null;
}
function preventDragClick(e) {
  if (moved && e.detail && !e.target.closest("button")) e.stopPropagation();
}
function project(x, z, h) {
  return axes.value.project(x, z, h);
}
const boxes = computed(() => {
  const f = props.floor;
  const list = [];
  function add(p, kind, item, heightOverride) {
    const { x, z, width: w, depth: d } = p;
    if (![x, z, w, d].every(Number.isFinite)) return;
    const base = kind === "hall" ? 0 : 0.75;
    const height =
      heightOverride ?? (kind === "hall" ? 0.75 : kind === "facility" ? 2 : 3);
    const corners = [
      [x - w / 2, z - d / 2],
      [x + w / 2, z - d / 2],
      [x + w / 2, z + d / 2],
      [x - w / 2, z + d / 2],
    ];
    const points = (h) => corners.map(([a, b]) => project(a, b, h));
    const bottom = points(base),
      top = points(base + height);
    const side = (i) => {
      const j = (i + 1) % 4;
      return [top[i], top[j], bottom[j], bottom[i]].join(" ");
    };
    const tint =
      kind === "facility"
        ? item.kind
        : kind !== "room"
          ? kind
          : item.code.includes("厕")
            ? "wc"
            : item.zone;
    const boundary = ["north", "east", "south", "west"].indexOf(facingOf(item));
    const frontLine = ["lift", "exit", "water-dispenser"].includes(item.kind)
      ? [top[boundary], top[(boundary + 1) % 4]].join(" ")
      : null;
    const letter = item.kind === "lift" && carLetter(item.id);
    const blocked = !!letter && props.closedLifts?.includes(item.id);
    list.push({
      letter,
      blocked,
      center: letter && project(x, z, base + height),
      id: kind === "room" ? item.id : objectKey(item.kind, item.id),
      frontLine,
      kind,
      tint,
      top: top.join(" "),
      end: side(axes.value.xz < 0 ? 1 : 3),
      front: side(axes.value.xx < 0 ? 0 : 2),
      depth: Math.max(...bottom.map((p) => p[1])),
      name: letter
        ? letter + " 梯" + (blocked ? " · 已封闭" : "")
        : kind === "room"
          ? item.code + " · " + item.name
          : objectTitle(item),
    });
  }
  f.building.corridors.forEach((r, i) =>
    add(r, "hall", { ...r, id: r.id || "slab-" + i, kind: "corridor" }),
  );
  for (const r of f.facilities) {
    if (r.kind === "stairs")
      for (let i = 0; i < 8; i++) add(stairStep(r, i), "facility", r, 0.25 + i * 0.23);
    else if (r.curve) {
      const steps = curvedStairSections(r);
      for (let i = 1; i < steps.length; i++) {
        const { left, right } = steps[i];
        add(
          {
            x: (left.x + right.x) / 2,
            z: (left.z + right.z) / 2,
            width: r.treadWidth,
            depth: r.depth / 12,
          },
          "facility",
          r,
          0.18 + i * 0.14,
        );
      }
    } else add(r, "facility", r, r.kind === "exit" ? 0.5 : 2.9);
  }
  for (const r of f.rooms) for (const part of r.parts || [r]) add(part, "room", r);
  for (const r of f.building.furniture || []) add(r, "facility", r, r.height || 1.15);
  return list.sort(
    (a, b) => Number(a.kind !== "hall") - Number(b.kind !== "hall") || a.depth - b.depth,
  );
});
const origin = computed(() => project(camera.value.x, camera.value.z));
const view = computed(() => {
  const [w, h] = size.value.map((n) => n / unit.value);
  const [x, y] = origin.value;
  return [x - w / 2, y - h / 2, w, h].join(" ");
});
function roomPoint(room) {
  const p = room.parts?.length
    ? room.parts.reduce((a, b) => (a.width * a.depth > b.width * b.depth ? a : b))
    : room;
  return project(p.x, p.z, 3.75);
}
const focusPoints = computed(() =>
  (props.highlighted || [])
    .map(
      (id) =>
        props.floor.facilities.find((f) => f.id === id && carLetter(id)) ||
        props.floor.nodes.find((n) => n.id === id),
    )
    .filter(Boolean)
    .map((n) => project(n.x, n.z, 1)),
);
const badges = computed(() => {
  if (!props.showCodes || !size.value[0]) return [];
  const [x, y] = origin.value;
  const [width, height] = size.value;
  const points = props.floor.rooms
    .map((room) => {
      const [a, b] = roomPoint(room);
      return {
        id: room.id,
        code: room.code,
        name: room.name,
        zone: room.code.includes("厕") ? "wc" : room.zone,
        ax: (a - x) * unit.value,
        ay: (b - y) * unit.value,
        direction: project(room.doorX, room.doorZ, 3.75)[1] >= b ? -1 : 1,
      };
    })
    .filter((p) => Math.abs(p.ax) <= width / 2 && Math.abs(p.ay) <= height / 2);
  return placeLabels(points, width, height);
});
const activeBadge = computed(() =>
  badges.value.find((b) => b.id === (hovered.value || props.selected)),
);
const pin = computed(() => {
  const room = props.floor.rooms.find((r) => r.id === props.selected);
  if (!room) return null;
  const [x, y] = roomPoint(room);
  const chars = Array.from(room.code);
  const code = chars.length > 10 ? chars.slice(0, 9).join("") + "…" : room.code;
  const width = Math.max(72, Array.from(code).length * 15 + 16);
  return { x, y, code, width };
});
const closed = computed(() =>
  (props.closures || [])
    .map((c) => [c.from, c.to].map((id) => props.floor.nodes.find((n) => n.id === id)))
    .filter((pair) => pair.every(Boolean))
    .map((pair) => pair.map((n) => project(n.x, n.z, 1)).join(" ")),
);
</script>
<template>
  <div
    class="plan"
    :class="{ decoration, interactive: !decoration, 'floor-focus': highlightFloor }"
    v-on="events"
    @contextmenu="!decoration && $event.preventDefault()"
    @click.capture="preventDragClick"
    @pointerdown="start"
    @pointermove="move"
    @pointerup="finish"
    @pointercancel="finish"
    @lostpointercapture.self="finish"
  >
    <div ref="surface" class="canvas">
      <svg
        class="diagram"
        :viewBox="view"
        role="img"
        :aria-label="floor.building.floor + '楼地图'"
      >
        <g
          v-for="(b, i) in boxes"
          :key="i"
          :class="[
            'block',
            b.tint,
            {
              chosen: b.id === selected,
              blocked: b.blocked,
              selectable: !decoration && (b.kind === 'room' || pickObjects),
            },
          ]"
          @click="
            !decoration && (b.kind === 'room' || pickObjects) && emit('select', b.id)
          "
        >
          <title v-if="!decoration">{{ b.name }}</title>
          <polygon :points="b.front" class="face" />
          <polygon :points="b.end" class="side" />
          <polygon :points="b.top" class="top" />
          <text
            v-if="b.letter"
            :x="b.center[0]"
            :y="b.center[1]"
            dy=".34em"
            text-anchor="middle"
            font-size="1.8"
            font-weight="700"
            fill="white"
            pointer-events="none"
          >
            {{ b.letter }}{{ b.blocked ? " ×" : "" }}
          </text>
          <polyline
            v-if="b.frontLine"
            :points="b.frontLine"
            stroke="#39495d"
            stroke-width=".42"
          />
        </g>
        <polyline
          v-for="line in closed"
          :key="line"
          :points="line"
          stroke="#b54227"
          stroke-width="1.25"
          stroke-dasharray="2 1"
        />
        <g
          v-if="pin && !showCodes"
          :transform="'translate(' + pin.x + ' ' + pin.y + ') scale(' + 1 / unit + ')'"
          pointer-events="none"
        >
          <path d="M0 0V-34" stroke="#a83519" stroke-width="2" />
          <circle r="5" fill="#ae3b20" stroke="white" stroke-width="2" />
          <rect
            :x="-pin.width / 2"
            y="-60"
            :width="pin.width"
            height="30"
            rx="7"
            fill="#a63a20"
          />
          <text
            y="-40"
            font-size="14"
            font-weight="650"
            fill="white"
            text-anchor="middle"
          >
            {{ pin.code }}
          </text>
        </g>
        <g
          v-if="focusPoints.length && size[0]"
          class="focus-marker"
          pointer-events="none"
        >
          <polyline
            v-if="focusPoints.length > 1"
            :points="focusPoints.join(' ')"
            stroke="white"
            :stroke-width="decoration ? 7 : 10"
            vector-effect="non-scaling-stroke"
            fill="none"
          />
          <polyline
            v-if="focusPoints.length > 1"
            :points="focusPoints.join(' ')"
            stroke="#b83f1a"
            :stroke-width="decoration ? 3.5 : 5"
            vector-effect="non-scaling-stroke"
            fill="none"
          />
          <g
            v-for="point in focusPoints"
            :key="point.join()"
            :transform="
              'translate(' +
              point.join(' ') +
              ') scale(' +
              (decoration ? 0.65 : 1) / unit +
              ')'
            "
          >
            <circle r="15" fill="#d54d1e" fill-opacity=".25" />
            <circle r="7" fill="#b83f1a" stroke="white" stroke-width="2.5" />
            <path
              v-if="focusPoints.length === 1"
              d="M0 -9Q-15 -24 -15 -33a15 15 0 1 1 30 0Q15 -24 0 -9Z"
              fill="#b83f1a"
              stroke="white"
              stroke-width="2"
            />
            <circle v-if="focusPoints.length === 1" cy="-33" r="5" fill="white" />
          </g>
        </g>
      </svg>
      <svg
        v-if="showCodes && size[0] && size[1]"
        class="badges"
        :viewBox="[-size[0] / 2, -size[1] / 2, ...size].join(' ')"
      >
        <g v-for="b in badges" :key="b.id" :class="['leader', b.zone]">
          <line :x1="b.ax" :y1="b.ay" :x2="b.x" :y2="b.y" stroke="currentColor" />
          <circle :cx="b.ax" :cy="b.ay" r="2.4" fill="currentColor" stroke="white" />
        </g>
        <g
          v-for="b in badges"
          :key="'code-' + b.id"
          :class="['room-badge', b.zone, { active: b.id === selected }]"
          :transform="'translate(' + b.x + ' ' + b.y + ')'"
          role="button"
          tabindex="0"
          :aria-label="b.code + ' ' + b.name"
          @keydown.enter.prevent="emit('select', b.id)"
          @keydown.space.prevent="emit('select', b.id)"
          @mouseenter="hovered = b.id"
          @mouseleave="hovered = ''"
          @click="emit('select', b.id)"
        >
          <title>{{ b.code }} · {{ b.name }}</title>
          <rect
            :x="-b.w / 2"
            :y="-b.h / 2"
            :width="b.w"
            :height="b.h"
            rx="4"
            stroke="currentColor"
          />
          <text
            text-anchor="middle"
            dy=".35em"
            :font-size="b.h === 18 ? 10 : 12"
            font-weight="600"
          >
            {{ b.text }}
          </text>
        </g>
        <g v-if="activeBadge" class="badge-trace" aria-hidden="true">
          <line
            :x1="activeBadge.ax"
            :y1="activeBadge.ay"
            :x2="activeBadge.x"
            :y2="activeBadge.y"
            stroke="#b54829"
            stroke-width="2"
          />
          <circle
            :cx="activeBadge.ax"
            :cy="activeBadge.ay"
            r="4"
            fill="#b54829"
            stroke="white"
          />
          <rect
            :x="activeBadge.x - activeBadge.w / 2"
            :y="activeBadge.y - activeBadge.h / 2"
            :width="activeBadge.w"
            :height="activeBadge.h"
            rx="4"
            fill="#b54829"
            stroke="white"
          />
          <text
            text-anchor="middle"
            :x="activeBadge.x"
            :y="activeBadge.y"
            dy=".35em"
            :font-size="activeBadge.h === 18 ? 10 : 12"
            font-weight="600"
            fill="white"
          >
            {{ activeBadge.text }}
          </text>
        </g>
      </svg>
    </div>
    <div v-if="!decoration" class="zoom" @pointerdown.stop>
      <MapRotation :angle="angle" @turn="turn" />
      <button aria-label="放大" title="放大 · 可用滚轮或双指缩放" @click="zoom(1.25)">
        <Icon name="plus" /></button
      ><button aria-label="缩小" title="缩小" @click="zoom(0.8)">
        <Icon name="minus" /></button
      ><button aria-label="还原视图" title="还原视图" @click="reset">
        <Icon name="restore" />
      </button>
    </div>
  </div>
</template>
<style scoped>
.plan {
  position: relative;
  overflow: hidden;
  width: 100%;
  height: 100%;
  user-select: none;
}
.canvas {
  position: relative;
  width: 100%;
  height: 100%;
}
.floor-focus {
  box-shadow: inset 0 0 0 3px var(--accent);
}
.badges {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}
.leader,
.room-badge {
  color: #645c51;
}
.badges .west {
  color: #8b4813;
}
.badges .east {
  color: #24577a;
}
.badges .wc {
  color: #23614e;
}
.room-badge {
  pointer-events: auto;
  cursor: pointer;
}
.room-badge rect {
  fill: #fff;
}
.room-badge text {
  fill: currentColor;
}
.room-badge:hover rect,
.room-badge.active rect {
  fill: var(--accent);
  stroke: white;
}
.room-badge:hover text,
.room-badge.active text {
  fill: white;
}
.diagram {
  display: block;
  width: 100%;
  height: 100%;
  overflow: visible;
  filter: drop-shadow(0 9px 6px #5e4f4020);
}
.block {
  --fill: #dbd7cb;
  fill: var(--fill);
}
.west {
  --fill: #edbd86;
}
.east {
  --fill: #87afcd;
}
.hall {
  --fill: #fffef8;
}
.stairs,
.curved-stairs {
  --fill: #a8a99e;
}
.lift {
  --fill: #596597;
}
.lift.blocked {
  --fill: #b43f27;
}
.bin,
.exit,
.equipment,
.water-dispenser {
  --fill: #539486;
}
.wc {
  --fill: #81b59e;
}
.top {
  stroke: #fffefa;
  stroke-width: 0.36;
  stroke-linejoin: round;
}
.side {
  filter: brightness(0.72);
}
.face {
  filter: brightness(0.86);
}
.selectable {
  cursor: pointer;
}
.selectable:hover {
  --fill: #d97a56;
}
.chosen {
  --fill: #c65330;
}
.interactive {
  touch-action: none;
  cursor: grab;
}
.zoom {
  position: absolute;
  right: var(--map-gap);
  bottom: var(--map-gap);
  display: flex;
  background: white;
  box-shadow: 0 2px 10px #41341f10;
  border: 1px solid var(--line);
  border-radius: 9px;
}
.zoom :deep(button) {
  width: var(--zoom-size, 36px);
  height: var(--zoom-size, 36px);
  min-height: 0;
  padding: 0;
  border: 0;
  background: none;
}
.zoom :deep(button:hover) {
  color: var(--accent);
}
</style>
