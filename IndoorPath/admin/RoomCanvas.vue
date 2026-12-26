<script setup>
import { ref, computed, watch, toRaw } from "vue";
import { roomOutline, roomParts } from "../src/services/floorGeometry.js";
import {
  box,
  clamp,
  measure,
  moveRoom,
  nearestNode,
  rectangle,
  resizeRoom,
  snapCorner,
  withDoor,
} from "./roomPosition.js";
import { extendPath, closePath, wallsOf, moveWall } from "./roomSketch.js";
import { palette, availableStarts } from "./floorObjects.js";
import MapGlyph from "./MapGlyph.vue";
import MapRotation from "./MapRotation.vue";
import { useMapViewport } from "./mapViewport.js";

const props = defineProps({
  floor: Object,
  elements: Array,
  active: Object,
  tool: String,
  snap: Boolean,
  busy: Boolean,
  closures: Array,
  closedLifts: Array,
  pointId: String,
});
const emit = defineEmits([
  "point-add",
  "point-select",
  "point-link",
  "move-node",
  "select",
  "draw",
  "change",
  "tool",
  "error",
]);
const svg = ref();
const bounds = props.floor.building.bounds;
const { minX, maxX, minZ, maxZ } = bounds;
const spanX = maxX - minX,
  spanZ = maxZ - minZ;
const {
  size,
  camera,
  scale,
  angle,
  axes,
  unit,
  reset,
  zoom,
  turn,
  lookAt,
  point,
  pan,
  begin,
  gesture,
  end: endGesture,
  events,
} = useMapViewport(svg, () => bounds);
const px = computed(() => 1 / unit.value);
const view = computed(() => {
  const [w, h] = size.value.map((n) => n * px.value);
  return [camera.value.x - w / 2, camera.value.z - h / 2, w, h].join(" ");
});
function screenDelta(x, y) {
  const delta = axes.value.inverse(x, y);
  return [delta.x, delta.z];
}
function resizeCursor(key) {
  const directions = ["ew", "nwse", "ns", "nesw"];
  const base = { e: 0, w: 0, nw: 1, se: 1, n: 2, s: 2, ne: 3, sw: 3 }[key];
  return directions[(base + Math.round(angle.value / 45) + 4) % 4] + "-resize";
}
function focusRoom(room) {
  if (!room) return;
  const fit = Math.min(spanX / room.width, spanZ / room.depth);
  scale.value = clamp(fit * 0.52, 1.3, 6);
  lookAt(room.x, room.z);
}
const cursor = ref(null),
  drag = ref(null),
  ghost = ref(null),
  path = ref([]),
  invalid = ref(false);
const placing = computed(() => Object.hasOwn(palette, props.tool));
const drawing = computed(() => placing.value || ["draw", "polygon"].includes(props.tool));
const target = computed(() => ghost.value || (!drawing.value && props.active));
const nodes = computed(() => props.floor.nodes.filter((n) => !n.navigationDisabled));
const closed = computed(() =>
  (props.closures || [])
    .map((edge) =>
      [edge.from, edge.to].map((id) => props.floor.nodes.find((n) => n.id === id)),
    )
    .filter((p) => p.every(Boolean)),
);
const source = computed(() =>
  drag.value?.kind === "move" ? drag.value.room : props.active,
);
const obstacles = computed(() => [
  ...props.elements
    .filter(
      (r) =>
        (drawing.value || r.id !== source.value?.id) &&
        (r.kind !== "corridor" || !placing.value),
    )
    .flatMap((r) => roomParts(r).map(box)),
]);
const starts = computed(() =>
  props.active?.objectId ? availableStarts(props.floor, props.active.kind) : nodes.value,
);
const anchor = computed(
  () =>
    (drag.value?.kind === "node" &&
      drag.value.node.id === (target.value?.nodeId || target.value?.anchor) &&
      drag.value.node) ||
    (target.value &&
      nodes.value.find(
        (n) =>
          n.id === (target.value.objectId ? target.value.nodeId : target.value.anchor),
      )),
);
const rest = computed(() => props.elements.filter((r) => r.id !== target.value?.id));
const grid = computed(() => 2 ** Math.round(Math.log2(19 * px.value)));
const fitPoint = (p) => ({ x: clamp(p.x, minX, maxX), z: clamp(p.z, minZ, maxZ) });
function snap(p, e) {
  p = fitPoint(p);
  const step = grid.value / 8;
  if (!props.snap || e.altKey) return p;
  return fitPoint(
    snapCorner(
      { x: Math.round(p.x / step) * step, z: Math.round(p.z / step) * step },
      obstacles.value,
      5 * px.value,
    ),
  );
}
const stringOf = (points) => points.map((p) => p.x + "," + p.z).join(" ");
const shapeOf = (r) => stringOf(roomOutline(r));
const tint = (r) =>
  r.objectId ? "map-object " + r.kind : r.code?.includes("厕") ? "wc" : r.zone;
function label(room) {
  if (room.objectId || !room.id) return null;
  const r = roomParts(room).reduce((a, b) =>
    a.width * a.depth >= b.width * b.depth ? a : b,
  );
  const text = room.code?.trim() || "新房间";
  const vertical = r.width * unit.value < 42 && r.depth > r.width * 1.25;
  const w = (vertical ? r.depth : r.width) * unit.value,
    h = (vertical ? r.width : r.depth) * unit.value;
  const len = text.replace(/[^\x00-\xff]/g, "aa").length;
  const font = Math.min(14, (w - 4) / (len * 0.57), h - 5);
  if (font < 8) return null;
  return { x: r.x, z: r.z, vertical, font: font * px.value, text };
}
function labelAngle(label) {
  const base = label.vertical ? -90 : 0;
  // Keep room codes upright without changing their alignment to the walls.
  const facing = angle.value + base;
  return base + (facing > 90 || facing < -90 ? 180 : 0);
}
const layer = (r) => (r.kind === "corridor" ? 0 : r.objectId ? 2 : 1);
const items = computed(() =>
  rest.value
    .slice()
    .sort((a, b) => layer(a) - layer(b))
    .map((r) => ({ r, label: label(r), points: shapeOf(r) })),
);
const pickedLabel = computed(() => target.value && label(target.value));
const handles = computed(() => {
  const r = target.value;
  if (!r || drawing.value || props.tool !== "select") return [];
  const { x, y, width, height } = box(r);
  const handles =
    width * unit.value >= 23 && height * unit.value >= 23
      ? [
          ["nw", x, y],
          ["ne", x + width, y],
          ["se", x + width, y + height],
          ["sw", x, y + height],
        ]
      : [];
  handles.push(
    ["n", r.x, y],
    ["s", r.x, y + height],
    ["w", x, r.z],
    ["e", x + width, r.z],
  );
  return handles;
});
const outlineHandles = computed(() =>
  target.value?.outline && props.tool === "select"
    ? wallsOf(target.value.outline)
        .map((w, i) => ({ ...w, i }))
        .filter((w) => {
          const b = box(target.value);
          return w.left === w.right
            ? w.left > b.x + 1e-7 && w.right < b.x + b.width - 1e-7
            : w.top > b.y + 1e-7 && w.bottom < b.y + b.height - 1e-7;
        })
    : [],
);
const pathPreview = computed(() =>
  cursor.value && path.value.length ? extendPath(path.value, cursor.value) : path.value,
);
const pathShape = computed(() => closePath(pathPreview.value));
const editingPoints = computed(() =>
  ["points", "addPoint", "linkPoint"].includes(props.tool),
);
const picking = computed(() => props.tool === "points" || props.tool === "select");
const showPoints = computed(() => editingPoints.value || props.tool === "select");
const movingId = computed(() =>
  drag.value?.kind === "node" ? drag.value.node.id : props.pointId,
);
// Two doors on opposite sides of the corridor can have almost identical anchors.
const choices = ref(null);
const candidates = computed(() => (props.tool === "link" ? starts.value : nodes.value));
const spacing = computed(() => {
  const distances = new Map();
  const list = candidates.value;
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    for (let j = 0; j < i; j++) {
      const b = list[j];
      const half = Math.hypot(a.x - b.x, a.z - b.z) / 2;
      distances.set(a.id, Math.min(distances.get(a.id) ?? Infinity, half));
      distances.set(b.id, Math.min(distances.get(b.id) ?? Infinity, half));
    }
  }
  return distances;
});
function pointRadius(n) {
  if (n.id === movingId.value) return 8;
  const start = props.floor.startIds.includes(n.id);
  const desired =
    props.tool === "link"
      ? 9
      : n.id === anchor.value?.id
        ? 6.5
        : editingPoints.value
          ? start
            ? 6.5
            : 5
          : clamp(unit.value * 0.65, 2.8, 4.5) + (start ? 1 : 0);
  return Math.min(
    desired,
    Math.max(3, (spacing.value.get(n.id) ?? Infinity) * unit.value),
  );
}
function hitPoints(p, e, room) {
  const linking = props.tool === "link" || props.tool === "linkPoint";
  if (!picking.value && !linking) return [];
  const direct = e.target.dataset.start || e.target.dataset.pointId;
  if (!direct && !linking && room?.kind !== "corridor") return [];
  const tolerance = (e.pointerType === "touch" ? 13 : linking ? 10 : 6) * px.value;
  const distance = (n) => Math.hypot(n.x - p.x, n.z - p.z);
  const nearest = nearestNode({ nodes: candidates.value }, p.x, p.z);
  if (!nearest || (!direct && distance(nearest) > tolerance)) return [];
  const gap = (e.pointerType === "touch" ? 7 : 3) * px.value;
  return candidates.value
    .filter((n) => n === nearest || Math.hypot(n.x - nearest.x, n.z - nearest.z) < gap)
    .sort((a, b) => distance(a) - distance(b));
}
function pickPoint(id) {
  choices.value = null;
  if (props.busy) return;
  if (props.tool === "linkPoint") return emit("point-link", id);
  if (props.tool === "link") {
    emit("change", props.active.objectId ? { nodeId: id } : { anchor: id });
    emit("tool", "select");
  } else emit("point-select", id);
}
watch([view, angle, () => props.active, () => props.pointId], () => {
  choices.value = null;
});
const visiblePoints = computed(() =>
  nodes.value.map((n) =>
    drag.value?.kind === "node" && drag.value.node?.id === n.id ? drag.value.node : n,
  ),
);
const visibleLines = computed(() => {
  const index = new Map(visiblePoints.value.map((n) => [n.id, n]));
  return props.floor.edges
    .map(([a, b]) => [index.get(a), index.get(b)])
    .filter(([a, b]) => a && b);
});
const hint = computed(() => {
  if (props.tool === "addPoint") return "点击地图新增导航点 · Esc 取消";
  if (props.tool === "linkPoint") return "选择另一个导航点建立连接";
  if (props.tool === "points") return "拖动绿点调整位置，点击房间或设施可直接编辑";
  if (props.tool === "link") return "点选绿色圆点绑定导航点，按 Esc 取消";
  if (props.tool === "position" || drag.value?.kind === "node")
    return "在通道上放置导航点，所有共用此点的路线将随之调整";
  if (placing.value) return "点击放置" + palette[props.tool][0] + "，或拖出所需大小";
  if (invalid.value) return "墙边不能交叉或折回，请换个位置";
  if (props.tool === "draw") return "在图内拖出房间，松开完成绘制";
  if (props.tool === "polygon")
    return !path.value.length
      ? "点击第一个墙角，沿墙逐点绘制"
      : "点下一个转角，点起点或按回车闭合";
  if (props.tool === "door")
    return "点墙边或拖动门点 · " + (anchor.value?.name || "请选择门外连接点");
  if (props.tool === "pan") return "拖动平移 · 滚轮缩放 · 右键拖动旋转";
  if (props.active)
    return props.active.objectId
      ? "拖动移动，拖边改尺寸，按 T 旋转"
      : "拖左右边调宽，选「房门」移门";
  return size.value[0] < 500
    ? "点选房间或绿点，双指缩放、旋转"
    : "点击房间或绿点编辑 · 滚轮缩放 · 右键拖动旋转";
});
function geometryDone(room) {
  if (room.objectId) return room;
  if (room.doorX === source.value?.doorX && room.doorZ === source.value?.doorZ)
    return room;
  const node = nearestNode(props.floor, room.doorX, room.doorZ);
  if (node) {
    room.anchor = node.id;
    if (node.zone !== nodes.value.find((n) => n.id === source.value?.anchor)?.zone)
      room.zone = node.zone;
  }
  return room;
}
function cancel() {
  choices.value = null;
  drag.value = null;
  ghost.value = null;
  path.value = [];
  invalid.value = false;
  cursor.value = null;
}
watch(() => props.tool, cancel);
function escape() {
  if (choices.value) {
    choices.value = null;
    return true;
  }
  const transient = !!drag.value || !!path.value.length || props.tool !== "select";
  cancel();
  if (transient) emit("tool", "select");
  return transient;
}
function finishPath() {
  const shape = closePath(path.value);
  if (!shape) {
    emit("error", "请至少画两条垂直的边，墙边不能交叉或折回。");
    return;
  }
  cancel();
  emit("draw", shape);
}
function addVertex(p) {
  const start = path.value[0];
  if (
    start &&
    path.value.length >= 3 &&
    Math.hypot(start.x - p.x, start.z - p.z) < 11 * px.value
  )
    return finishPath();
  if (path.value.length >= 48)
    return emit("error", "每间房最多 48 个墙角，请先闭合轮廓。");
  path.value = extendPath(path.value, p);
}
function undoVertex() {
  if (!path.value.length) return false;
  path.value = path.value.slice(0, -1);
  return true;
}
function ensureHandles(item) {
  if (!item) return;
  const span = Math.min(item.width, item.depth) * unit.value;
  if (span < 19 && scale.value < 16) {
    scale.value = Math.min(16, (scale.value * 36) / span);
    lookAt(item.x, item.z);
  }
}
defineExpose({
  screenDelta,
  focusRoom,
  ensureHandles,
  escape,
  undoVertex,
  finishPath,
  reset,
});
function down(e) {
  if (props.busy || e.button > 2) return;
  choices.value = null;
  svg.value.focus({ preventScroll: true });
  svg.value.setPointerCapture(e.pointerId);
  if (begin(e)) {
    drag.value = ghost.value = cursor.value = null;
    invalid.value = false;
    return;
  }
  const p = point(e);
  emit("error", "");
  const { id, wall } = e.target.dataset;
  const handle = e.target.dataset.handle || e.target.dataset.edge;
  const room = props.elements.find((r) => r.id === id);
  const hits = hitPoints(p, e, room);
  const selectedHit = hits.find((n) => n.id === props.pointId);
  const pointTarget = selectedHit || hits[0];
  let kind = "pan";
  if (e.button !== 1 && props.tool !== "pan" && !e.shiftKey) {
    if (props.tool === "addPoint") {
      if (p.x < minX || p.x > maxX || p.z < minZ || p.z > maxZ)
        return emit("error", "请在楼层范围内放置导航点。");
      kind = "placePoint";
    } else if (
      props.tool === "linkPoint" ||
      props.tool === "link" ||
      (hits.length > 1 && !selectedHit)
    ) {
      if (pointTarget) kind = "pickPoint";
    } else if (props.tool === "position") {
      if (!anchor.value) return;
      kind = "node";
    } else if (picking.value && pointTarget) {
      kind = "node";
    } else if (drawing.value) {
      if (p.x < minX || p.x > maxX || p.z < minZ || p.z > maxZ)
        return emit("error", "请在楼层边界内起笔。");
      kind = placing.value ? "place" : props.tool;
    } else if (props.tool === "door" && props.active) kind = "door";
    else if (handle) kind = "resize";
    else if (wall != null) kind = "wall";
    else if (room) kind = "move";
  }
  const start = kind === "draw" || kind === "place" ? snap(p, e) : p;
  drag.value = {
    kind,
    node: kind === "node" ? pointTarget || anchor.value : null,
    hits,
    offset: pointTarget
      ? { x: pointTarget.x - p.x, z: pointTarget.z - p.z }
      : { x: 0, z: 0 },
    selection: props.active,
    start,
    handle,
    wall,
    room: kind === "move" ? room : props.active,
    x: e.clientX,
    y: e.clientY,
    moved: false,
    panOnly: e.shiftKey || e.button === 1,
  };
}
function draggedNode(d, p) {
  return { x: p.x + d.offset.x, z: p.z + d.offset.z };
}
function move(e) {
  if (gesture(e)) return;
  const d = drag.value;
  if (!d && !drawing.value) return;
  const p = point(e);
  if (drawing.value) cursor.value = snap(p, e);
  if (!d) return;
  const dx = e.clientX - d.x,
    dy = e.clientY - d.y;
  if (!d.moved && Math.hypot(dx, dy) < 3) return;
  d.moved = true;
  if (d.kind === "placePoint") return;
  if (["pan", "pickPoint"].includes(d.kind)) {
    pan(d.start, e);
    return;
  }
  if (d.kind === "node") {
    d.node = { ...d.node, ...fitPoint(draggedNode(d, p)) };
    return;
  }
  const r = d.room;
  invalid.value = false;
  if (d.kind === "draw" || d.kind === "place") {
    const rect = rectangle(d.start, cursor.value);
    ghost.value =
      d.kind === "place" ? { ...rect, kind: props.tool, objectId: "preview" } : rect;
  }
  if (d.kind === "door") ghost.value = withDoor(props.floor, r, p);
  if (d.kind === "move")
    ghost.value = geometryDone(
      moveRoom(
        r,
        p.x - d.start.x,
        p.z - d.start.z,
        bounds,
        obstacles.value,
        props.snap && !e.altKey ? 4 * px.value : 0,
      ),
    );
  if (d.kind === "resize") {
    const side = box(r);
    const edgeX = d.handle.includes("w") ? side.x : side.x + side.width;
    const edgeZ = d.handle.includes("n") ? side.y : side.y + side.height;
    const dest = { x: edgeX + p.x - d.start.x, z: edgeZ + p.z - d.start.z };
    const snapped = snap(dest, e);
    // Break away from the old shared wall immediately, even with snapping enabled.
    if (Math.abs(snapped.x - edgeX) < 1e-7) snapped.x = dest.x;
    if (Math.abs(snapped.z - edgeZ) < 1e-7) snapped.z = dest.z;
    ghost.value = resizeRoom(
      r,
      d.handle,
      snapped,
      bounds,
      Math.min(r.width, r.depth, 5 * px.value),
    );
  }
  if (d.kind === "wall") {
    const shape = moveWall(r, Number(d.wall), snap(p, e));
    invalid.value = !shape;
    if (shape)
      ghost.value = withDoor(props.floor, { ...r, ...shape }, { x: r.doorX, z: r.doorZ });
  }
}
function end(e, interrupted = false) {
  if (endGesture(e)) return;
  const d = drag.value,
    r = ghost.value;
  const bad = invalid.value;
  drag.value = ghost.value = null;
  invalid.value = false;
  if (!d || interrupted || props.busy || toRaw(d.selection) !== toRaw(props.active))
    return;
  // Commit taps on release so a second finger can take over without selecting,
  // linking or changing a floor object.
  if (
    d.kind === "pickPoint" ||
    (d.kind === "node" && !d.moved && props.tool !== "position")
  ) {
    if (d.moved) return;
    if (d.hits.length === 1) return pickPoint(d.hits[0].id);
    const rect = svg.value.getBoundingClientRect();
    choices.value = {
      items: d.hits,
      left: clamp(e.clientX - rect.left - 80, 6, rect.width - 178),
      top: clamp(
        e.clientY - rect.top + 12,
        6,
        rect.height - Math.min(174, d.hits.length * 36 + 14) - 6,
      ),
    };
    return;
  }
  if (bad) return emit("error", "墙边不能交叉或折回。");
  if (d.kind === "pan") {
    if (!d.moved && !d.panOnly && props.tool === "points") emit("point-select", "");
    if (!d.moved && !d.panOnly && props.tool === "select") emit("select", "");
    return;
  }
  if (d.kind === "placePoint") return emit("point-add", fitPoint(point(e)));
  if (d.kind === "polygon") return addVertex(snap(point(e), e));
  if (d.kind === "place") {
    const shape =
      r && Math.min(r.width, r.depth) >= 3 * px.value
        ? { x: r.x, z: r.z, width: r.width, depth: r.depth }
        : null;
    emit("draw", shape, d.start);
    return;
  }
  if (d.kind === "draw") {
    if (!r || Math.min(r.width, r.depth) < 5 * px.value)
      return emit("error", "按住并拖出一个房间。位置太小时，可以先放大。");
    emit("draw", r);
    return;
  }
  if (d.kind === "node") {
    const p = draggedNode(d, point(e));
    if (p.x < minX || p.x > maxX || p.z < minZ || p.z > maxZ)
      return emit("error", "请把导航点放在楼层范围内。");
    if (props.tool !== "position" && d.node.id !== props.active?.nodeId)
      emit("point-select", d.node.id);
    emit("move-node", { id: d.node.id, ...p });
    if (props.tool === "position") emit("tool", "select");
    return;
  }
  if (d.kind === "move") {
    emit("select", d.room.id);
    if (!d.moved) ensureHandles(d.room);
  }
  if (d.kind === "door" && !r) {
    const p = point(e),
      result = withDoor(props.floor, d.room, p);
    if (Math.hypot(p.x - result.doorX, p.z - result.doorZ) > 18 * px.value)
      return emit("error", "请在选中房间的墙边放置房门。");
    emit("change", result);
  } else if (r) emit("change", r);
  if (d.kind === "door") emit("tool", "select");
}
</script>
<template>
  <div class="drawing-area">
    <svg
      ref="svg"
      class="floor-canvas"
      :viewBox="view"
      tabindex="0"
      role="application"
      aria-label="楼层建模画布"
      :class="{
        drawing: drawing || tool === 'door',
        panning: tool === 'pan',
        moving: drag?.moved,
      }"
      @pointerdown.prevent="down"
      @pointermove="move"
      @pointerup="end"
      @pointercancel="end($event, true)"
      @pointerleave="cursor = null"
      v-on="events"
      @contextmenu.prevent
      @lostpointercapture.self="end($event, true)"
      @dblclick.prevent="tool === 'select' && focusRoom(active)"
      @keydown.enter.prevent="tool === 'polygon' && finishPath()"
    >
      <defs>
        <pattern
          id="floor-dots"
          patternUnits="userSpaceOnUse"
          :width="grid"
          :height="grid"
          :x="minX"
          :y="minZ"
        >
          <circle :cx="px" :cy="px" :r="0.9 * px" fill="#d8d6ce" />
        </pattern>
      </defs>
      <g
        class="floor-content"
        :transform="'rotate(' + angle + ' ' + camera.x + ' ' + camera.z + ')'"
      >
        <rect
          :x="minX"
          :y="minZ"
          :width="spanX"
          :height="spanZ"
          fill="#fffefa"
          stroke="#d2d0c6"
          stroke-width="1"
          stroke-dasharray="5 4"
          vector-effect="non-scaling-stroke"
        />
        <rect
          :x="minX"
          :y="minZ"
          :width="spanX"
          :height="spanZ"
          fill="url(#floor-dots)"
        />
        <polyline
          v-for="(line, i) in closed"
          :key="i"
          :points="stringOf(line)"
          stroke="#ad422d"
          stroke-width="3"
          vector-effect="non-scaling-stroke"
          stroke-dasharray="5 4"
        />
        <g
          v-for="item in items"
          :key="item.r.id"
          :class="[
            'piece',
            tint(item.r),
            { blocked: closedLifts?.includes(item.r.objectId) },
          ]"
        >
          <polygon
            :data-id="item.r.id"
            :points="item.points"
            vector-effect="non-scaling-stroke"
          >
            <title>
              {{ item.r.objectId ? "" : item.r.code || "新房间" }} {{ item.r.name }}
            </title>
          </polygon>
          <MapGlyph
            v-if="item.r.objectId"
            :item="item.r"
            :closed="closedLifts?.includes(item.r.objectId)"
            :px="px"
          />
          <text
            v-if="item.label"
            :transform="
              'translate(' +
              item.label.x +
              ' ' +
              item.label.z +
              ') rotate(' +
              labelAngle(item.label) +
              ')'
            "
            :font-size="item.label.font"
          >
            {{ item.label.text }}
          </text>
          <circle
            v-if="!item.r.objectId && item.r.width > 12 * px"
            :cx="item.r.doorX"
            :cy="item.r.doorZ"
            :r="2.25 * px"
            fill="#fffefa"
            stroke="currentColor"
            :stroke-width="1.15 * px"
            pointer-events="none"
          />
        </g>
        <g v-if="drawing && cursor" class="guides" pointer-events="none">
          <line :x1="cursor.x" :x2="cursor.x" :y1="minZ" :y2="maxZ" />
          <line :x1="minX" :x2="maxX" :y1="cursor.z" :y2="cursor.z" />
        </g>
        <g v-if="tool === 'polygon' && path.length" pointer-events="none">
          <polygon
            v-if="pathShape"
            :points="shapeOf(pathShape)"
            fill="#f7d3c2"
            fill-opacity=".6"
            stroke="#ca7046"
            stroke-dasharray="4 3"
            vector-effect="non-scaling-stroke"
          />
          <polyline
            :points="stringOf(pathPreview)"
            fill="none"
            stroke="var(--accent)"
            :stroke-width="2 * px"
          />
          <circle
            v-for="(p, i) in path"
            :key="i"
            :cx="p.x"
            :cy="p.z"
            :r="(i ? 3 : 6) * px"
            fill="white"
            stroke="var(--accent)"
            :stroke-width="2 * px"
          />
        </g>
        <g v-if="target" class="selection">
          <polygon
            :points="shapeOf(target)"
            :data-id="target.id"
            class="selected-room"
            vector-effect="non-scaling-stroke"
          />
          <MapGlyph
            v-if="target.objectId"
            :item="target"
            :closed="closedLifts?.includes(target.objectId)"
            :px="px"
            style="color: #963413"
          />
          <text
            v-if="pickedLabel"
            :transform="
              'translate(' +
              pickedLabel.x +
              ' ' +
              pickedLabel.z +
              ') rotate(' +
              labelAngle(pickedLabel) +
              ')'
            "
            :font-size="pickedLabel.font"
            fill="#963413"
          >
            {{ pickedLabel.text }}
          </text>
          <rect
            v-if="target.outline"
            v-bind="box(target)"
            fill="none"
            stroke="var(--accent)"
            stroke-dasharray="3 4"
            vector-effect="non-scaling-stroke"
            pointer-events="none"
          />
          <g v-if="anchor" pointer-events="none">
            <line
              :x1="target.doorX ?? target.x"
              :y1="target.doorZ ?? target.z"
              :x2="anchor.x"
              :y2="anchor.z"
              stroke="var(--green)"
              stroke-width="2"
              vector-effect="non-scaling-stroke"
              stroke-dasharray="4 3"
            />
            <circle
              v-if="!showPoints"
              :cx="anchor.x"
              :cy="anchor.z"
              :r="4 * px"
              fill="var(--green)"
              stroke="white"
              :stroke-width="1.5 * px"
            />
          </g>
          <g
            v-if="['draw', 'place', 'resize', 'wall'].includes(drag?.kind) && drag.moved"
            pointer-events="none"
            :transform="
              'translate(' +
              target.x +
              ' ' +
              (target.z - target.depth / 2 - 23 * px) +
              ') scale(' +
              px +
              ')'
            "
          >
            <rect x="-53" y="-12" width="106" height="23" rx="5" fill="#303630" />
            <text fill="white" font-size="12">
              {{ measure(target.width) }} × {{ measure(target.depth) }}
            </text>
          </g>
          <g
            v-if="handles.length && !target.outline"
            stroke="transparent"
            stroke-width="10"
            vector-effect="non-scaling-stroke"
          >
            <line
              v-for="(w, i) in wallsOf(roomOutline(target))"
              :key="i"
              :data-edge="['n', 'e', 's', 'w'][i]"
              :x1="w.a.x"
              :y1="w.a.z"
              :x2="w.b.x"
              :y2="w.b.z"
              :stroke-width="px * 9"
              :style="{ cursor: resizeCursor(i % 2 ? 'e' : 'n') }"
            />
          </g>
          <g
            v-for="[key, x, z] in handles"
            :key="key"
            :transform="'translate(' + x + ' ' + z + ') scale(' + px + ')'"
            :style="{ cursor: resizeCursor(key) }"
          >
            <rect
              x="-7"
              y="-7"
              width="14"
              height="14"
              fill="transparent"
              :data-handle="key"
            />
            <rect
              x="-4"
              y="-4"
              width="8"
              height="8"
              fill="white"
              stroke="var(--accent)"
              stroke-width="1.6"
              rx="1.4"
              pointer-events="none"
            />
          </g>
          <circle
            v-for="w in outlineHandles"
            :key="w.i"
            :data-wall="w.i"
            :cx="(w.left + w.right) / 2"
            :cy="(w.top + w.bottom) / 2"
            :r="4.5 * px"
            fill="white"
            stroke="var(--accent)"
            :stroke-width="1.7 * px"
            :style="{ cursor: resizeCursor(w.top === w.bottom ? 'n' : 'e') }"
          />
          <g
            v-if="tool === 'door'"
            :transform="
              'translate(' + target.doorX + ' ' + target.doorZ + ') scale(' + px + ')'
            "
            class="door"
          >
            <circle data-door="move" r="9" fill="transparent" />
            <circle
              r="5.5"
              fill="var(--accent)"
              stroke="white"
              stroke-width="2"
              pointer-events="none"
            />
          </g>
          <circle
            v-for="n in tool === 'link' ? starts : []"
            :key="n.id"
            :data-start="n.id"
            :cx="n.x"
            :cy="n.z"
            :r="px * pointRadius(n)"
            fill="var(--green)"
            stroke="white"
            :stroke-width="2 * px"
            cursor="pointer"
          >
            <title>{{ n.name }}</title>
          </circle>
        </g>
        <g v-if="showPoints" class="point-layer">
          <line
            v-for="([a, b], i) in editingPoints || drag?.kind === 'node'
              ? visibleLines
              : []"
            :key="i"
            :x1="a.x"
            :y1="a.z"
            :x2="b.x"
            :y2="b.z"
            :stroke="
              a.id === movingId || b.id === movingId ? 'var(--accent)' : 'var(--green)'
            "
            :stroke-width="px * (a.id === movingId || b.id === movingId ? 3 : 1.5)"
            pointer-events="none"
          />
          <g v-for="n in visiblePoints" :key="n.id">
            <circle
              :cx="n.x"
              :cy="n.z"
              :r="px * pointRadius(n)"
              :data-node="n.id === target?.nodeId ? n.id : undefined"
              :data-point-id="n.id"
              :class="{ pressed: drag?.node?.id === n.id }"
              :fill="n.id === movingId ? 'var(--accent)' : 'var(--green)'"
              :fill-opacity="
                editingPoints || n.id === anchor?.id || n.id === movingId ? 1 : 0.77
              "
              stroke="white"
              :stroke-width="px * (editingPoints ? 2 : 1.3)"
              cursor="grab"
            >
              <title>{{ n.name }}</title>
            </circle>
            <text
              v-if="movingId === n.id"
              :transform="'translate(' + n.x + ' ' + n.z + ') rotate(' + -angle + ')'"
              :y="-px * 15"
              :font-size="px * 13"
              fill="var(--accent)"
              stroke="white"
              paint-order="stroke"
              :stroke-width="px * 4"
              text-anchor="middle"
              pointer-events="none"
            >
              {{ n.name }}
            </text>
          </g>
        </g>
      </g>
    </svg>
    <div
      v-if="choices"
      class="point-choices"
      role="group"
      aria-label="选择重叠的导航点"
      :style="{ left: choices.left + 'px', top: choices.top + 'px' }"
    >
      <button v-for="item in choices.items" :key="item.id" @click="pickPoint(item.id)">
        {{ item.name }}
      </button>
    </div>
  </div>
  <div class="canvas-status">
    <span class="drawing-hint">{{ hint }}</span>
    <button
      v-if="tool === 'polygon' && path.length >= 3"
      class="finish"
      @click="finishPath"
    >
      闭合
    </button>
    <div class="zoom">
      <MapRotation :angle="angle" @turn="turn" />
      <button aria-label="缩小" @click="zoom(0.8)">
        <Icon name="minus" :size="16" />
      </button>
      <button aria-label="还原视图" class="percent" @click="reset">
        {{ Math.round(scale * 100) }}%
      </button>
      <button aria-label="放大" @click="zoom(1.25)">
        <Icon name="plus" :size="16" />
      </button>
      <button aria-label="适合窗口" @click="reset">
        <Icon name="restore" :size="16" />
      </button>
    </div>
  </div>
</template>
<style scoped>
.drawing-area {
  grid-area: 3/1;
  position: relative;
  min-height: 0;
  margin-left: 60px;
  overflow: hidden;
}
.point-choices {
  position: absolute;
  width: 172px;
  max-height: 174px;
  overflow: auto;
  padding: 5px;
  background: white;
  border: 1px solid var(--line);
  border-radius: 9px;
  box-shadow: 0 4px 14px #40332024;
}
.point-choices button {
  width: 100%;
  min-height: 36px;
  border: 0;
  justify-content: flex-start;
  text-align: left;
  white-space: normal;
  font-size: 13px;
  color: var(--green);
}
.floor-canvas {
  width: 100%;
  height: 100%;
  display: block;
  outline: none;
  touch-action: none;
  cursor: grab;
  user-select: none;
}
.point-layer circle.pressed {
  opacity: 0.85;
  stroke: #ffc4af;
}
.point-layer circle:hover {
  fill: var(--accent);
  fill-opacity: 1;
}
.floor-canvas text {
  text-anchor: middle;
  dominant-baseline: central;
  pointer-events: none;
  font-weight: 550;
}
.piece {
  --base: #e6e2d8;
  --edge: #a9a799;
  color: #4f4e47;
}
.piece.west {
  --base: #f7dfbc;
  --edge: #d59a58;
  color: #78400b;
}
.piece.east {
  --base: #d1e5f3;
  --edge: #79a8cb;
  color: #1f5278;
}
.piece.wc {
  --base: #c2e4d6;
  --edge: #6ca992;
  color: #165b48;
}
.piece.map-object {
  --base: #d8e9e3;
  --edge: #78a598;
  color: #1a594c;
}
.piece.corridor {
  --base: #e4e3db;
  --edge: transparent;
}
.piece.stairs,
.piece.curved-stairs {
  --base: #e0dfd6;
  --edge: #aaa998;
  color: #645f4e;
}
.piece.lift {
  --base: #dfe1ef;
  --edge: #959abc;
  color: #464c7b;
}
.piece.lift.blocked {
  --base: #ffe3d6;
  --edge: #bf5536;
  color: #a33219;
}
.piece polygon {
  fill: var(--base);
  stroke: var(--edge);
  stroke-width: 1.15;
  cursor: move;
}
.piece text {
  fill: currentColor;
}
.piece:hover polygon {
  stroke: var(--accent);
  fill: #f9ceb9;
  stroke-width: 2;
}
.selected-room {
  stroke: var(--accent);
  stroke-width: 2;
  fill: #f9c5ab;
  fill-opacity: 0.76;
  cursor: move;
}
.guides line {
  stroke: var(--green);
  stroke-width: 1;
  vector-effect: non-scaling-stroke;
  stroke-dasharray: 4 4;
  opacity: 0.65;
}
.door {
  cursor: grab;
}
.panning,
.panning * {
  cursor: grab !important;
}
.moving,
.moving * {
  cursor: grabbing !important;
}
.drawing,
.drawing * {
  cursor: crosshair !important;
}
.canvas-status {
  grid-area: 4/1;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 18px 16px;
  font-size: 12px;
  color: #66685e;
  min-width: 0;
}
.drawing-hint {
  flex: 1;
  min-width: 0;
}
.zoom {
  display: flex;
  align-items: center;
  border: 1px solid var(--line);
  border-radius: 9px;
  background: white;
  box-shadow: 0 2px 8px #41341f0a;
}
.zoom :deep(button),
.finish {
  border: none;
  min-height: 33px;
  width: 33px;
  padding: 0;
  color: var(--ink);
}
.zoom .percent {
  width: 46px;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.finish {
  padding: 0 10px;
  width: auto;
  color: white;
  background: var(--green);
}
@container canvas (max-width:410px) {
  .drawing-hint {
    line-height: 1.35;
  }
}
@container canvas (max-width:500px) {
  .drawing-area {
    margin-left: 0;
  }
  .canvas-status {
    padding: 8px 10px 12px;
    gap: 6px;
  }
  .zoom button:last-child {
    display: none;
  }
}
</style>
