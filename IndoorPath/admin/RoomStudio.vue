<script setup>
import {
  ref,
  shallowRef,
  computed,
  onMounted,
  onBeforeUnmount,
  nextTick,
  watch,
} from "vue";
import { carLetter } from "../src/data/liftCars.js";
import PointInspector from "./PointInspector.vue";
import { makePoint, pointBindings, references } from "./navigationPoints.js";
import RoomCanvas from "./RoomCanvas.vue";
import RoomInspector from "./RoomInspector.vue";
import Plan from "./Plan.vue";
import { makeRoom } from "./roomChanges.js";
import { moveRoom, nearestNode, overlap } from "./roomPosition.js";
import {
  objectItems,
  objectKey,
  newObject,
  floorChanges,
  splitObjects,
  palette,
  rotateObject,
} from "./floorObjects.js";
import { bearings } from "../src/services/mapObjects.js";
import { newId } from "./mapForms.js";

const props = defineProps({
  floor: Object,
  levels: Array,
  zones: Array,
  draft: Object,
  api: Object,
  initial: String,
  startDrawing: Boolean,
  closures: Array,
  closedLifts: Array,
  connections: Array,
});
const emit = defineEmits(["saved", "floor", "notice", "started"]);
const position = defineModel("position", { type: Object, default: () => ({}) });
const loadItems = () => [...props.floor.rooms, ...objectItems(props.floor)];
const elements = shallowRef(loadItems());
const remembered = elements.value.find(
  (item) => item.id === (position.value.selected ?? props.initial),
);
const showObjects = ref(remembered ? !!remembered.objectId : !!position.value.objects),
  menu = ref(false);
const placing = computed(() => Object.hasOwn(palette, tool.value));
const selected = ref(remembered?.id ?? ""),
  query = ref(position.value.query || ""),
  board = ref(),
  canvas = ref(),
  ask = ref();
const tool = ref(props.startDrawing || !props.floor.rooms.length ? "draw" : "select"),
  preview = ref(!!position.value.preview),
  snap = ref(true);
const undoList = shallowRef([]),
  redoList = shallowRef([]),
  problem = ref(""),
  failed = ref(null),
  saving = ref(false);
const leaveAction = shallowRef(null);
const codes = ref(!!position.value.codes);
watch([selected, query, showObjects, codes, preview], () => {
  position.value = {
    selected: selected.value,
    query: query.value,
    objects: showObjects.value,
    codes: codes.value,
    preview: preview.value,
  };
});
const floorNo = props.floor.building.floor;
const active = computed(() => elements.value.find((r) => r.id === selected.value));
const nodes = shallowRef(props.floor.nodes);
const edges = shallowRef(props.floor.edges);
const pointTool = computed(() =>
  ["points", "addPoint", "linkPoint"].includes(tool.value),
);
const pointId = ref("");
const binding = shallowRef(null);
const currentPoint = computed(() => nodes.value.find((n) => n.id === pointId.value));
const uses = computed(() =>
  references(
    previewFloor.value,
    pointId.value,
    props.connections || [],
    props.closures || [],
  ),
);
const changes = computed(() =>
  floorChanges(props.floor, elements.value, nodes.value, edges.value),
);

function choosePoint(id = "", focus = false) {
  if (saving.value) return;
  setTool("points");
  pointId.value = id;
  if (focus && currentPoint.value)
    canvas.value?.focusRoom({ ...currentPoint.value, width: 18, depth: 14 });
}
function addPoint(p) {
  const facility = binding.value;
  const { node, closest } = makePoint(previewFloor.value, p, facility);
  if (!closest) {
    problem.value = "本层没有可连接的导航点。";
    return;
  }
  const items = facility
    ? elements.value.map((o) => (o.id === facility.id ? { ...o, nodeId: node.id } : o))
    : elements.value;
  change(items, "", "", [...nodes.value, node], [...edges.value, [node.id, closest.id]]);
  choosePoint(node.id);
  nextTick(() => board.value?.parentElement.querySelector("[name=pointName]")?.select());
}
function patchPoint(data, key = "") {
  change(
    elements.value,
    "",
    key ? "point:" + pointId.value + ":" + key : "",
    nodes.value.map((n) => (n.id === pointId.value ? { ...n, ...data } : n)),
  );
}
function removePoint() {
  if (!currentPoint.value || saving.value) return;
  if (uses.value.length) {
    problem.value = "此点仍由" + uses.value.join("、") + "使用，请先改绑。";
    return;
  }
  const id = pointId.value;
  change(
    elements.value,
    "",
    "",
    nodes.value.filter((n) => n.id !== id),
    edges.value.filter(([a, b]) => a !== id && b !== id),
  );
  choosePoint();
  emit("notice", "已移除导航点及连线，可撤销");
}
function linkPoint(id) {
  if (!id) {
    setTool(tool.value === "linkPoint" ? "points" : "linkPoint");
    return;
  }
  const self = pointId.value;
  if (self === id) return;
  const pair = ([a, b]) => (a === self && b === id) || (a === id && b === self);
  if (props.closures?.some((c) => pair([c.from, c.to]))) {
    problem.value = "这条走廊已封闭，请先在通道管理中处理。";
    return;
  }
  if (tool.value === "linkPoint" && edges.value.some(pair)) {
    problem.value = "这两点已经相连。";
    return;
  }
  change(
    elements.value,
    "",
    "",
    nodes.value,
    edges.value.some(pair)
      ? edges.value.filter((e) => !pair(e))
      : [...edges.value, [self, id]],
  );
  setTool("points");
}
function snapshot() {
  return {
    items: elements.value,
    id: selected.value,
    nodes: nodes.value,
    edges: edges.value,
    point: pointTool.value ? pointId.value : null,
  };
}
function moveNode(point) {
  change(
    elements.value,
    selected.value,
    "",
    nodes.value.map((n) => (n.id === point.id ? { ...n, ...point } : n)),
  );
}
const dirty = computed(() => !!changes.value.count);
const count = computed(() => changes.value.count);
const filtered = computed(() =>
  elements.value.filter(
    (r) =>
      !!r.objectId === showObjects.value &&
      [
        r.code,
        r.plateCode && r.code[0] + r.plateCode,
        r.name,
        r.purpose,
        palette[r.kind]?.[0],
        carLetter(r.objectId) + "梯",
        ...(r.tags || []),
      ]
        .join(" ")
        .toLowerCase()
        .includes(query.value.trim().toLowerCase()),
  ),
);
const previewFloor = computed(() => {
  const startPoints = nodes.value.filter(
    (n) => n.start ?? props.floor.startIds.includes(n.id),
  );
  return splitObjects(
    {
      ...props.floor,
      nodes: nodes.value,
      edges: edges.value,
      startPoints,
      startIds: startPoints.map((n) => n.id),
    },
    elements.value,
  );
});
const bindings = computed(() => pointBindings(previewFloor.value, pointId.value));
function boundId(item) {
  return item.type === "facility" ? objectKey(item.kind, item.id) : item.id;
}
function rebind(item) {
  if (saving.value) return;
  select(boundId(item));
  setTool("link");
}
function unbind(item) {
  if (saving.value || item.type !== "facility") return;
  const id = boundId(item);
  const facility = elements.value.find((r) => r.id === id);
  if (!facility || facility.navigationDisabled || facility.nodeId !== pointId.value)
    return;
  change(
    elements.value.map((r) => (r === facility ? { ...r, nodeId: "" } : r)),
    "",
  );
  setTool("points");
  emit("notice", "已解除「" + item.name + "」的绑定，可撤销");
}
const warning = computed(
  () =>
    problem.value ||
    changes.value.errors.find((e) => e.id === active.value?.id && e.field === "geometry")
      ?.message ||
    "",
);
const missingDefault = computed(
  () =>
    props.floor.defaultRoomId &&
    !elements.value.some((r) => r.id === props.floor.defaultRoomId),
);
const tools = [
  ["select", "pointer", "选择", "V"],
  ["draw", "draw", "画房间", "R"],
  ["polygon", "polygon", "折线", "P"],
  ["objects", "equipment", "设施", "F"],
  ["door", "room", "房门", "D"],
  ["points", "point", "导航点", "N"],
  ["pan", "pan", "平移", "H"],
];
let merge = "";
function clearError() {
  problem.value = "";
  failed.value = null;
}
function setTool(next) {
  if (saving.value) return;
  if (next === "objects") {
    menu.value = !menu.value;
    return;
  }
  menu.value = false;
  binding.value = next === "bindNew" ? active.value : null;
  if (next === "bindNew") next = "addPoint";
  if (["points", "addPoint", "linkPoint"].includes(next)) {
    selected.value = "";
    if (!pointTool.value || next === "addPoint") pointId.value = "";
    preview.value = false;
  }
  if (next === "door" && (!active.value || active.value.objectId)) {
    problem.value = "请先选择要移门的房间。";
    return;
  }
  clearError();
  if (next === "draw" || next === "polygon" || Object.hasOwn(palette, next)) {
    selected.value = "";
    showObjects.value = Object.hasOwn(palette, next);
    query.value = "";
  }
  preview.value = false;
  if (!["points", "addPoint", "linkPoint"].includes(next)) pointId.value = "";
  tool.value = next;
  merge = "";
}
function select(id, locate = false) {
  if (saving.value) return;
  setTool("select");
  selected.value = id;
  if (id) {
    showObjects.value = !!active.value?.objectId;
    query.value = "";
    nextTick(() => {
      if (locate) canvas.value?.focusRoom(active.value);
      if (locate && window.innerWidth <= 850)
        board.value.scrollIntoView({ block: "nearest" });
    });
  }
}
function change(next, id, key = "", nextNodes = nodes.value, nextEdges = edges.value) {
  if (saving.value) return;
  if (!key || merge !== key) {
    undoList.value = [...undoList.value.slice(-99), snapshot()];
  }
  merge = key;
  redoList.value = [];
  nodes.value = nextNodes;
  edges.value = nextEdges;
  elements.value = next;
  selected.value = id;
  clearError();
}
function patch(data, key = "") {
  if (!active.value) return;
  if (
    Object.entries(data).every(
      ([k, v]) =>
        v === active.value[k] ||
        (typeof v === "number" && Math.abs(v - active.value[k]) < 1e-8) ||
        (Array.isArray(v) && JSON.stringify(v) === JSON.stringify(active.value[k])),
    )
  )
    return;
  const edited = { ...active.value, ...data };
  if (edited.anchor !== active.value.anchor) {
    const node = nodes.value.find((n) => n.id === edited.anchor);
    if (node) emit("notice", "门外连接点已改为「" + node.name + "」");
  }
  change(
    elements.value.map((r) => (r.id === edited.id ? edited : r)),
    edited.id,
    key,
  );
}
function turn(facing) {
  const item = active.value;
  if (!item?.objectId) return;
  const rotated = rotateObject(
    item,
    facing || bearings[(bearings.indexOf(item.facing) + 1) % 4],
    props.floor.building.bounds,
  );
  if (rotated) patch(rotated);
  else problem.value = "旋转后超出楼层范围，请先缩小尺寸。";
}
function add(shape, point) {
  if (placing.value) {
    const item = newObject(previewFloor.value, tool.value, point, shape);
    change([...elements.value, item], item.id);
    setTool("select");
    nextTick(() => canvas.value?.ensureHandles(item));
    return;
  }
  const room = makeRoom(previewFloor.value, shape);
  change([...elements.value, room], room.id);
  setTool("select");
  nextTick(() => {
    if (window.innerWidth > 850)
      board.value.parentElement
        .querySelector("input[name=code]")
        ?.focus({ preventScroll: true });
  });
}
function remove() {
  const item = active.value;
  if (!item || saving.value) return;
  change(
    elements.value.filter((r) => r.id !== item.id),
    "",
  );
  setTool("select");
  emit("notice", "已移除" + (item.code || item.name || "新房间") + "，可撤销");
}
function moved(room, x, z) {
  const result = moveRoom(room, x, z, props.floor.building.bounds);
  if (room.objectId) return result;
  const node = nearestNode(previewFloor.value, result.doorX, result.doorZ);
  if (node) result.anchor = node.id;
  return result;
}
function copy() {
  if (!active.value) return;
  const r = active.value;
  const options = [
    [r.width, 0],
    [-r.width, 0],
    [0, r.depth],
    [0, -r.depth],
  ].map(([x, z]) => moved(r, x, z));
  const found = options.find(
    (c) =>
      !elements.value.some(
        (other) => !!other.objectId === !!r.objectId && overlap(c, other),
      ),
  );
  if (r.objectId) {
    const objectId = newId(r.kind);
    const next = {
      ...(found || moved(r, r.width / 2, r.depth / 2)),
      objectId,
      id: objectKey(r.kind, objectId),
      nodeId: "",
      navigationDisabled: false,
    };
    delete next.label;
    delete next.disabledReason;
    change([...elements.value, next], next.id);
    setTool("select");
    canvas.value?.focusRoom(next);
    return;
  }
  const next = {
    ...(found || moved(r, r.width / 3, r.depth / 3)),
    id: newId("room"),
    code: "",
    verified: false,
  };
  change([...elements.value, next], next.id);
  setTool("select");
}
function step(redo = false) {
  if (saving.value) return;
  if (!redo && canvas.value?.undoVertex()) return;
  const [from, to] = redo ? [redoList, undoList] : [undoList, redoList];
  const last = from.value.at(-1);
  if (!last) return;
  to.value = [...to.value, snapshot()];
  from.value = from.value.slice(0, -1);
  nodes.value = last.nodes;
  elements.value = last.items;
  edges.value = last.edges;
  if (last.point != null) choosePoint(last.point);
  else select(last.id);
}
function togglePreview() {
  canvas.value?.escape();
  preview.value = !preview.value;
}
async function save() {
  if (!dirty.value || saving.value) return false;
  clearError();
  const { batch, errors, count } = changes.value;
  if (count > 500) {
    problem.value = "一次最多保存 500 项修改，请分批保存。";
    return false;
  }
  if (errors.length) {
    const error = errors[0];
    if (nodes.value.some((n) => n.id === error.id)) choosePoint(error.id, true);
    else select(error.id, error.field === "geometry");
    failed.value = error;
    problem.value = error.message;
    await nextTick();
    board.value?.parentElement.querySelector("[name=" + error.field + "]")?.focus();
    return false;
  }
  saving.value = true;
  try {
    const result = await props.api.saveRooms(props.draft, floorNo, batch);
    emit("saved", result);
    nodes.value = props.floor.nodes;
    edges.value = props.floor.edges;
    elements.value = loadItems();
    undoList.value = [];
    redoList.value = [];
    merge = "";
    emit("notice", count + " 项修改已保存到草稿");
    return true;
  } catch (e) {
    problem.value =
      e.code === "conflict"
        ? "其他人已更新草稿，本次修改未写入。请核对后重新加载。"
        : e.message;
    return false;
  } finally {
    saving.value = false;
  }
}
function beforeLeave(fn) {
  if (saving.value) return;
  if (!dirty.value) return fn();
  leaveAction.value = fn;
  nextTick(() => ask.value?.showModal());
}
async function leave(choice) {
  ask.value.close();
  const next = leaveAction.value;
  leaveAction.value = null;
  if (choice === "cancel") return;
  if (choice === "save" && !(await save())) return;
  elements.value = loadItems();
  nodes.value = props.floor.nodes;
  edges.value = props.floor.edges;
  clearError();
  undoList.value = [];
  redoList.value = [];
  merge = "";
  next?.();
}
function unloading(e) {
  if (!dirty.value) return;
  e.preventDefault();
  e.returnValue = true;
}
function keydown(e) {
  if (saving.value || e.isComposing || document.querySelector("dialog[open]")) return;
  const key = e.key.toLowerCase(),
    cmd = e.ctrlKey || e.metaKey;
  if (cmd && key === "s") {
    e.preventDefault();
    void save();
    return;
  }
  if (e.target.closest("input,select,textarea,[contenteditable]")) return;
  if (cmd && key === "z") {
    e.preventDefault();
    step(e.shiftKey);
    return;
  }
  if (cmd && key === "y") {
    e.preventDefault();
    step(true);
    return;
  }
  if (cmd && key === "d" && active.value) {
    e.preventDefault();
    copy();
    return;
  }
  if (cmd || e.altKey) return;
  if (key === "t" && active.value?.objectId && !preview.value) {
    turn();
    return;
  }
  if (key === "escape") {
    if (menu.value) {
      menu.value = false;
      return;
    }
    if (preview.value) preview.value = false;
    else if (!canvas.value?.escape()) select("");
    clearError();
    return;
  }
  if (key === "delete" || key === "backspace") {
    e.preventDefault();
    if (pointTool.value) removePoint();
    else if (!canvas.value?.undoVertex()) remove();
    return;
  }
  const action = tools.find((t) => t[3].toLowerCase() === key);
  if (action) {
    e.preventDefault();
    setTool(action[0]);
    return;
  }
  const delta = {
    arrowleft: [-1, 0],
    arrowright: [1, 0],
    arrowup: [0, -1],
    arrowdown: [0, 1],
  }[key];
  if (delta && active.value && !preview.value) {
    e.preventDefault();
    const step = e.shiftKey ? 1 : 0.1;
    patch(
      moved(active.value, ...canvas.value.screenDelta(delta[0] * step, delta[1] * step)),
    );
  }
}
watch(
  () => props.initial,
  (id) => {
    if (id) select(id, true);
  },
);
onMounted(() => {
  if (active.value && !preview.value) canvas.value?.focusRoom(active.value);
  emit("started");
  window.addEventListener("keydown", keydown);
  window.addEventListener("beforeunload", unloading);
});
onBeforeUnmount(() => {
  window.removeEventListener("keydown", keydown);
  window.removeEventListener("beforeunload", unloading);
});
defineExpose({ beforeLeave, save, dirty });
</script>
<template>
  <div class="atlas studio">
    <section
      class="board studio-board"
      ref="board"
      :class="{ preview }"
      @pointerdown="!$event.target.closest('.drawing-tools') && (menu = false)"
    >
      <div class="board-heading">
        <strong
          >{{ floor.building.name }}<b> · {{ floor.building.floorLabel }}</b></strong
        >
        <span
          >{{ previewFloor.rooms.length }} 间房 ·
          {{ elements.length - previewFloor.rooms.length }} 项设施</span
        >
        <label class="level-select"
          ><select
            aria-label="画布楼层"
            :value="floorNo"
            @change="
              emit('floor', +$event.target.value);
              $event.target.value = floorNo;
            "
          >
            <option v-for="l in levels" :key="l.floor" :value="l.floor">
              {{ l.floor }}F
            </option>
          </select></label
        >
        <div class="grow"></div>
        <button
          class="view-switch show-codes"
          v-if="preview"
          aria-label="全部房间号"
          title="全部房间号"
          :aria-pressed="codes"
          @click="codes = !codes"
        >
          <Icon name="grid" :size="16" /><span>全部房间号</span>
        </button>
        <button class="view-switch" :aria-pressed="preview" @click="togglePreview">
          <Icon :name="preview ? 'edit' : 'cube'" :size="16" />{{
            preview ? "返回编辑" : "立体预览"
          }}
        </button>
      </div>
      <div class="drawing-tools" role="toolbar" aria-label="建模工具" v-show="!preview">
        <button
          v-for="[key, icon, text, hotkey] in tools"
          :key="key"
          :aria-label="text"
          :title="text + ' (' + hotkey + ')'"
          :aria-pressed="
            key === 'objects'
              ? placing || menu
              : key === 'points'
                ? pointTool
                : tool === key
          "
          :aria-expanded="key === 'objects' ? menu : undefined"
          :disabled="saving || (key === 'door' && (!active || !!active.objectId))"
          @click="setTool(key)"
        >
          <Icon :name="key === 'objects' && placing ? palette[tool][1] : icon" /><span>{{
            key === "objects" && placing ? palette[tool][0] : text
          }}</span>
          <Icon v-if="key === 'objects'" name="down" :size="12" />
        </button>
        <i></i>
        <button
          class="snap"
          :aria-pressed="snap"
          aria-label="吸附"
          title="贴齐墙边，按 Alt 暂停吸附"
          @click="snap = !snap"
        >
          <Icon name="magnet" /><span>吸附</span>
        </button>
        <i></i>
        <button
          aria-label="撤销"
          title="撤销 (⌘ / Ctrl + Z)"
          :disabled="!undoList.length && tool !== 'polygon'"
          @click="step()"
        >
          <Icon name="undo" />
        </button>
        <button
          aria-label="重做"
          title="重做 (⌘ / Ctrl + Shift + Z)"
          :disabled="!redoList.length"
          @click="step(true)"
        >
          <Icon name="redo" />
        </button>
        <div
          class="object-menu"
          :class="{ open: menu }"
          :aria-hidden="!menu"
          :inert="!menu"
          role="group"
          aria-label="选择设施"
        >
          <button
            v-for="([name, icon], kind) in palette"
            :key="kind"
            :aria-pressed="tool === kind"
            @click="setTool(kind)"
          >
            <Icon :name="icon" />{{ name }}
          </button>
        </div>
      </div>
      <div class="floorbar">
        <button
          v-for="l in levels"
          :key="l.floor"
          :class="{ on: l.floor === floorNo, dim: !l.navigable }"
          :disabled="saving"
          @click="l.floor !== floorNo && emit('floor', l.floor)"
        >
          {{ l.floor }}F
        </button>
      </div>
      <div v-show="!preview" class="canvas-wrap">
        <RoomCanvas
          ref="canvas"
          :floor="previewFloor"
          :closed-lifts="closedLifts"
          :point-id="pointId"
          @point-select="choosePoint"
          @point-add="addPoint"
          @point-link="linkPoint"
          @move-node="moveNode"
          :elements="elements"
          :active="active"
          :snap="snap"
          :tool="tool"
          :busy="saving"
          :closures="closures"
          @draw="add"
          @select="select"
          @change="patch"
          @tool="setTool"
          @error="problem = $event"
        />
      </div>
      <Plan
        v-if="preview"
        :floor="previewFloor"
        :closed-lifts="closedLifts"
        pick-objects
        :selected="selected"
        :show-codes="codes"
        :closures="closures"
        @select="select($event, true)"
      />
      <div v-if="warning" class="drawing-alert" role="alert">
        <Icon name="info" :size="16" />{{ warning }}
      </div>
    </section>
    <section class="directory studio-panel" :aria-busy="saving">
      <PointInspector
        v-if="pointTool"
        :floor="previewFloor"
        :point="currentPoint"
        :uses="uses"
        :bindings="bindings"
        @inspect="select(boundId($event), true)"
        @unbind="unbind"
        @rebind="rebind"
        :zones="zones"
        :linking="tool === 'linkPoint'"
        :placing="tool === 'addPoint'"
        :binding="binding?.name"
        @close="currentPoint || tool === 'addPoint' ? choosePoint() : select('')"
        @select="choosePoint($event, true)"
        @focus="choosePoint(pointId, true)"
        @patch="patchPoint"
        @remove="removePoint"
        @add="tool === 'addPoint' ? choosePoint() : setTool('addPoint')"
        @link="linkPoint"
        @end-input="merge = ''"
      />
      <RoomInspector
        v-else-if="active"
        :key="active.id"
        :floor="previewFloor"
        :room="active"
        :closed="closedLifts?.includes(active.objectId)"
        :tool="tool"
        :zones="zones"
        :error="failed"
        :is-new="!floor.rooms.some((r) => r.id === selected)"
        @tool="setTool"
        @point="choosePoint($event, true)"
        @patch="patch"
        @turn="turn"
        @end-input="merge = ''"
        @focus="select(selected, true)"
        @remove="remove"
        @copy="copy"
        @close="select('')"
        @error="problem = $event"
      />
      <div v-else class="directory-content">
        <div class="section-title">
          <div class="layer-tabs">
            <button
              v-for="(label, i) in ['房间', '设施']"
              :key="label"
              :aria-label="'本层' + label"
              :aria-pressed="showObjects === !!i"
              @click="
                showObjects = !!i;
                query = '';
                setTool('select');
              "
            >
              {{ label
              }}<small>{{
                i
                  ? elements.length - previewFloor.rooms.length
                  : previewFloor.rooms.length
              }}</small>
            </button>
          </div>
          <span class="grow"></span>
          <button
            class="link"
            @click="
              setTool(showObjects ? 'objects' : 'draw');
              preview = false;
            "
          >
            <Icon name="plus" :size="16" />{{ showObjects ? "添加设施" : "新增房间" }}
          </button>
        </div>
        <label class="search"
          ><Icon name="search" /><input
            v-model="query"
            type="search"
            :aria-label="showObjects ? '搜索本层设施' : '搜索本层房间'"
            :placeholder="showObjects ? '搜索设施名称或类型' : '搜索房间号、名称或用途'"
        /></label>
        <div class="roomlist">
          <button v-for="r in filtered" :key="r.id" @click="select(r.id, true)">
            <span v-if="r.objectId" class="object-icon"
              ><Icon :name="palette[r.kind]?.[1] || 'equipment'" /></span
            ><span v-else :class="['room-code', r.code.includes('厕') ? 'wc' : r.zone]">{{
              r.code || "新房间"
            }}</span>
            <span
              >{{ r.name || "未命名"
              }}<template v-if="carLetter(r.objectId)">
                · {{ carLetter(r.objectId) }} 梯{{
                  closedLifts?.includes(r.objectId) ? "（封闭）" : ""
                }}</template
              ></span
            ><Icon name="forward" :size="15" />
          </button>
          <div v-if="!filtered.length" class="empty">
            {{
              query
                ? "没有匹配的结果"
                : showObjects
                  ? "选择设施后在图上放置"
                  : "拖出本层的第一个房间"
            }}
          </div>
        </div>
      </div>
      <div class="save-strip">
        <p v-if="missingDefault">默认目的地已移除，发布前请在楼层管理中重新选择。</p>
        <div>
          <span>{{
            saving ? "保存中…" : dirty ? count + " 项未保存" : "已同步草稿"
          }}</span>
          <button class="primary" :disabled="saving || !dirty" @click="save">
            <Icon name="check" :size="16" />保存到草稿
          </button>
        </div>
      </div>
    </section>
    <dialog v-if="leaveAction" ref="ask" @cancel.prevent="leave('cancel')">
      <form @submit.prevent="leave('save')">
        <div class="modal-title"><h2>保留画布上的修改？</h2></div>
        <div class="fields">
          {{ floorNo }} 楼有 {{ count }} 项修改还没保存。离开前可以一起保存到草稿。
        </div>
        <footer>
          <button type="button" class="link" @click="leave('discard')">不保存</button>
          <div class="grow"></div>
          <button type="button" @click="leave('cancel')">继续编辑</button
          ><button class="primary">保存并继续</button>
        </footer>
      </form>
    </dialog>
  </div>
</template>
<style scoped>
.studio-board {
  container: canvas / inline-size;
  grid-template-rows: auto auto minmax(0, 1fr) auto;
  background-color: #f7f6f1;
  background-image: radial-gradient(#e1ded6 0.85px, transparent 1px);
  background-size: 19px 19px;
}
.canvas-wrap {
  display: contents;
}
.board-heading {
  margin: 16px 18px 0;
  flex-wrap: nowrap;
  overflow: hidden;
}
.board-heading strong {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.board-heading b {
  font-weight: inherit;
}
.studio-board .floorbar .dim:not(.on) {
  color: #6e6f65;
}
.studio-panel .search input::placeholder {
  color: #696961;
}
.board-heading span {
  white-space: nowrap;
}
.view-switch {
  font-size: 13px;
  min-height: 34px;
  padding: 6px 10px;
}
.view-switch[aria-pressed="true"] {
  color: var(--accent);
  border-color: #d7a795;
}
.level-select {
  display: none;
}
.level-select select {
  height: 33px;
  font-size: 13px;
  padding: 0 23px 0 8px;
  background-position: right 4px center;
}
.layer-tabs {
  display: flex;
  align-items: center;
  gap: 4px;
}
.layer-tabs button {
  gap: 5px;
  border: 0;
  min-height: 33px;
  padding: 5px 7px;
  color: var(--muted);
  font-size: 14px;
}
.layer-tabs button[aria-pressed="true"] {
  background: #edf4ef;
  color: var(--green);
  font-weight: 600;
}
.layer-tabs button:active {
  background: #dcece3;
}
.layer-tabs small {
  color: inherit;
  font-size: 12px;
}
.object-icon {
  color: var(--green);
  display: grid;
  place-items: center;
  background: #edf4ef;
  width: 34px;
  height: 30px;
  border-radius: 6px;
}
.drawing-tools {
  position: relative;
  z-index: 4;
  margin: 14px auto 6px;
  display: flex;
  align-items: center;
  gap: 3px;
  padding: 5px;
  background: #fff;
  border: 1px solid var(--line);
  box-shadow: 0 3px 12px #453a2510;
  border-radius: 11px;
}
.drawing-tools button {
  min-height: 35px;
  padding: 5px 10px;
  font-size: 13px;
  gap: 5px;
  border: none;
  border-radius: 6px;
}
.drawing-tools button[aria-pressed="true"] {
  background: var(--accent);
  color: white;
}
.drawing-tools button.snap[aria-pressed="true"] {
  background: #e9f3ec;
  color: var(--green);
}
.drawing-tools i {
  height: 21px;
  width: 1px;
  background: var(--line);
  margin: 0 3px;
}
.drawing-tools button:disabled {
  opacity: 0.38;
}
.studio-board .floorbar {
  grid-area: 3/1;
}
.studio-board.preview .plan {
  grid-area: 3/1/5;
  padding: 20px 24px 64px 72px;
}
.drawing-alert {
  display: flex;
  align-items: center;
  gap: 6px;
  justify-self: center;
  max-width: calc(100% - 24px);
  background: #fff0e8;
  color: #9e361d;
  padding: 8px 14px;
  position: absolute;
  bottom: 66px;
  box-shadow: 0 2px 12px #4a32141a;
  border-radius: 7px;
  font-size: 13px;
  pointer-events: none;
  z-index: 2;
}
.studio-panel {
  padding: 0;
}
.studio-panel[aria-busy="true"] {
  pointer-events: none;
}
.directory-content {
  display: flex;
  flex-direction: column;
  min-height: 0;
  flex: 1;
  padding: 20px 18px 0;
}
.save-strip {
  padding: 15px 18px;
  background: white;
  border-top: 1px solid var(--line);
}
.save-strip p {
  margin-bottom: 8px;
  font-size: 12px;
  color: #a44724;
}
.save-strip > div {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 13px;
  color: var(--muted);
}
.save-strip button {
  font-size: 14px;
}
@container canvas (max-width:900px) {
  .drawing-tools button {
    padding: 6px 8px;
  }
  .drawing-tools
    button:not(:nth-child(2)):not(:nth-child(3)):not(:nth-child(4)):not(:nth-child(6))
    span {
    display: none;
  }
  .board-heading span {
    display: none;
  }
}
@container canvas (max-width:630px) {
  .drawing-tools button:nth-child(6) span {
    display: none;
  }
}
@container canvas (max-width:500px) {
  .drawing-tools {
    padding: 3px;
    gap: 1px;
    margin-top: 8px;
  }
  .drawing-tools button {
    padding: 5px 7px;
  }
  .drawing-tools i {
    margin: 0 1px;
  }
  .board-heading {
    margin: 9px 9px 0;
    gap: 6px;
  }
  .board-heading b {
    display: none;
  }
  .level-select {
    display: block;
    flex: none;
  }
  .level-select select {
    font-size: 16px;
  }
  .floorbar {
    display: none;
  }
  .studio-board.preview .plan {
    padding-inline: 14px;
  }
}
@container canvas (max-width:395px) {
  .drawing-tools button:nth-child(3) span,
  .drawing-tools button:nth-child(4) .icon:last-child {
    display: none;
  }
  .drawing-tools button {
    padding-inline: 6px;
  }
  .drawing-tools button {
    font-size: 12px;
  }
  .view-switch {
    padding-inline: 7px;
  }
}
@container canvas (max-width:355px) {
  .drawing-tools button:nth-child(4) span {
    display: none;
  }
}
.object-menu {
  visibility: hidden;
  opacity: 0;
  translate: 0 -4px;
  transition:
    opacity 110ms ease-in,
    translate 110ms ease-in,
    visibility 0s linear 110ms;
  position: absolute;
  top: calc(100% + 7px);
  left: 50%;
  transform: translateX(-50%);
  width: min(280px, 94cqw);
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 5px;
  background: white;
  border: 1px solid var(--line);
  box-shadow: 0 6px 18px #453a2520;
  padding: 8px;
  border-radius: 12px;
}
.object-menu.open {
  visibility: visible;
  opacity: 1;
  translate: none;
  transition:
    opacity 160ms ease-out,
    translate 160ms cubic-bezier(0.22, 1, 0.36, 1);
}
@media (prefers-reduced-motion: reduce) {
  .object-menu {
    translate: none;
    transition:
      opacity 130ms ease,
      visibility 0s linear 130ms;
  }
  .object-menu.open {
    transition: opacity 130ms ease;
  }
}
.object-menu button {
  justify-content: flex-start;
  min-height: 40px;
  padding: 6px 10px;
  gap: 8px;
  font-size: 14px;
}
.object-menu button:not(:hover):not([aria-pressed="true"]) .icon {
  color: var(--green);
}
@container canvas (max-width:461px) {
  .drawing-tools > button:nth-child(3) span,
  .drawing-tools > button:nth-child(4) .icon:last-child {
    display: none;
  }
  .drawing-tools > button {
    padding-inline: 5px;
    gap: 3px;
  }
}
@container canvas (max-width:368px) {
  .drawing-tools > button:nth-child(2) span {
    display: none;
  }
  .drawing-tools > button {
    padding-inline: 4px;
  }
}
@media (max-width: 1080px) {
  .directory-content {
    padding-inline: 13px;
  }
  .save-strip {
    padding: 12px 14px;
  }
}
@media (max-width: 850px) {
  .studio-panel .search input {
    font-size: 16px;
  }
  .studio-board {
    height: clamp(370px, 54dvh, 590px);
  }
  .save-strip {
    position: sticky;
    bottom: 0;
    order: -1;
    border-bottom: 1px solid var(--line);
    border-top: 0;
    padding: 10px 15px;
    z-index: 2;
  }
  .directory-content {
    padding-top: 14px;
  }
  .save-strip button {
    min-height: 35px;
  }
  .studio-panel {
    border-top: 1px solid var(--line);
  }
}
@media (max-width: 359px) {
  dialog footer {
    flex-wrap: wrap;
    padding-inline: 10px;
    gap: 5px;
  }
  dialog footer button {
    padding-inline: 8px;
  }
}
</style>
