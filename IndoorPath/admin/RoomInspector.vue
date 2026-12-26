<script setup>
import { carLetter } from "../src/data/liftCars.js";
import { computed } from "vue";
import { palette, availableStarts, isFacility, transport } from "./floorObjects.js";
import { bearings } from "../src/services/mapObjects.js";
import { crossedRoom, measure, transformRoom } from "./roomPosition.js";
const props = defineProps({
  room: Object,
  closed: Boolean,
  floor: Object,
  zones: Array,
  error: Object,
  isNew: Boolean,
  tool: String,
});
const emit = defineEmits([
  "patch",
  "tool",
  "turn",
  "point",
  "error",
  "focus",
  "close",
  "remove",
  "copy",
  "end-input",
]);
const r = computed(() => props.room);
const object = computed(() => !!r.value.objectId);
const stairs = computed(() => ["stairs", "curved-stairs"].includes(r.value.kind));
const links = computed(() => availableStarts(props.floor, r.value.kind));
const linked = computed(() => links.value.find((n) => n.id === r.value.nodeId));
const shared = computed(
  () => props.floor.facilities.filter((f) => f.nodeId === r.value.nodeId).length,
);
const crossing = computed(() => {
  const node = props.floor.nodes.find((n) => n.id === r.value.anchor);
  const hit = crossedRoom(r.value, node, props.floor.rooms);
  if (!hit) return "";
  return hit.id === r.value.id ? "本房间" : "「" + (hit.code || "新房间") + "」";
});
const nodes = computed(() =>
  props.floor.nodes
    .filter((n) => !n.navigationDisabled)
    .sort((a, b) => {
      const distance = (n) => Math.hypot(n.x - r.value.doorX, n.z - r.value.doorZ);
      return distance(a) - distance(b);
    }),
);
function update(field, value, merge = false) {
  emit("patch", { [field]: value }, merge ? field : "");
}
function size(field, e) {
  const n = Number(e.target.value),
    bounds = props.floor.building.bounds;
  e.target.value = measure(r.value[field]);
  if (!(n > 0) || !Number.isFinite(n)) return emit("error", "请填写大于 0 的尺寸。");
  const shape = transformRoom(r.value, { ...r.value, [field]: n });
  if (
    shape.x - shape.width / 2 < bounds.minX - 1e-7 ||
    shape.x + shape.width / 2 > bounds.maxX + 1e-7 ||
    shape.z - shape.depth / 2 < bounds.minZ - 1e-7 ||
    shape.z + shape.depth / 2 > bounds.maxZ + 1e-7
  )
    return emit("error", "新尺寸超出楼层范围，请先向内移动。");
  emit("patch", shape);
  e.target.value = measure(n);
}
</script>
<template>
  <div class="room-inspector" @focusout="emit('end-input')">
    <div class="inspector-title">
      <button class="link" @click="emit('close')">
        <Icon name="back" :size="15" />本层{{ object ? "设施" : "房间" }}
      </button>
      <div class="grow"></div>
      <button
        :aria-label="object ? '定位设施' : '定位房间'"
        :title="object ? '定位设施' : '定位房间'"
        @click="emit('focus')"
      >
        <Icon name="locate" />
      </button>
      <button
        :aria-label="object ? '复制设施' : '复制房间'"
        :title="object ? '复制设施' : '复制房间'"
        @click="emit('copy')"
      >
        <Icon name="copy" />
      </button>
      <button
        class="delete"
        :aria-label="object ? '删除设施' : '删除房间'"
        :title="object ? '删除设施' : '删除房间'"
        @click="emit('remove')"
      >
        <Icon name="bin" />
      </button>
    </div>
    <div class="room-caption" v-if="object">
      <h2>
        <Icon :name="palette[r.kind]?.[1]" />{{ palette[r.kind]?.[0] }}
        {{ carLetter(r.objectId) }}{{ closed ? " · 已封闭" : "" }}
      </h2>
      <button title="顺时针旋转 90° (T)" aria-label="旋转设施" @click="emit('turn')">
        <Icon name="rotate" :size="16" />旋转 90°
      </button>
    </div>
    <div class="room-caption" v-else>
      <h2>{{ isNew ? "新房间" : "房间属性" }}</h2>
      <label class="check"
        ><input
          type="checkbox"
          :checked="r.numbered"
          @change="update('numbered', $event.target.checked)"
        />有房间号</label
      >
    </div>
    <div class="properties">
      <template v-if="object">
        <label class="wide"
          >名称<input
            name="objectName"
            :aria-invalid="error?.field === 'objectName'"
            :value="r.name"
            maxlength="160"
            @input="update('name', $event.target.value, true)"
        /></label>
        <div
          class="wide facing"
          v-if="stairs || ['water-dispenser', 'lift'].includes(r.kind)"
        >
          <span>{{
            stairs ? "上行朝向" : r.kind === "lift" ? "电梯门朝向" : "出水口朝向"
          }}</span>
          <div>
            <button
              v-for="(side, i) of bearings"
              :key="side"
              :aria-pressed="r.facing === side"
              @click="emit('turn', side)"
            >
              {{ ["↑ 北", "→ 东", "↓ 南", "← 西"][i] }}
            </button>
          </div>
        </div>
        <label v-if="r.curve" class="wide"
          >所在平台<select
            :value="r.landing"
            @change="update('landing', $event.target.value)"
          >
            <option value="lower">下层</option>
            <option value="upper">上层</option>
          </select></label
        >
      </template>
      <template v-else>
        <label
          >{{
            r.plateCode
              ? "房间号（门牌 " + r.plateCode + "）"
              : r.numbered
                ? "房间号"
                : "地图简称"
          }}<input
            name="code"
            :value="r.code"
            :aria-invalid="error?.field === 'code'"
            :placeholder="r.numbered ? '输入房间号' : '输入简称'"
            maxlength="64"
            @input="update('code', $event.target.value, true)"
        /></label>
        <label
          >名称<input
            name="name"
            :value="r.name"
            placeholder="如会议室"
            maxlength="160"
            @input="update('name', $event.target.value, true)"
        /></label>
        <div class="wide purpose">
          <label class="check"
            ><input
              type="checkbox"
              :checked="r.purposeUncertain"
              @change="update('purposeUncertain', $event.target.checked)"
            />用途待确认</label
          >
          <label
            >房间用途<input
              name="purpose"
              :value="r.purpose"
              :aria-invalid="error?.field === 'purpose'"
              :disabled="r.purposeUncertain"
              :placeholder="r.purposeUncertain ? '暂未核实' : '如上课、办公'"
              maxlength="160"
              @input="update('purpose', $event.target.value, true)"
          /></label>
          <small v-if="r.purposeUncertain && r.purpose">保存后将清除原用途。</small>
        </div>
      </template>
      <h3 class="wide">尺寸与位置 <small>图上单位</small></h3>
      <label
        >宽度<input
          type="number"
          min="0"
          step="any"
          :value="measure(r.width)"
          @change="size('width', $event)"
      /></label>
      <label
        >进深<input
          type="number"
          min="0"
          step="any"
          :value="measure(r.depth)"
          @change="size('depth', $event)"
      /></label>
      <label v-if="!object || isFacility(r.kind)" class="wide"
        >所在区域<select :value="r.zone" @change="update('zone', $event.target.value)">
          <option v-for="z in zones" :key="z.id" :value="z.id">{{ z.name }}</option>
        </select></label
      >
      <template v-if="object">
        <small class="wide" v-if="r.navigationDisabled"
          >此处已限制通行。{{ r.disabledReason }}</small
        >
        <template v-else-if="transport(r.kind)">
          <div class="wide node-tools">
            <strong>导航点 · {{ linked?.name || "仅在地图展示" }}</strong>
            <small v-if="linked"
              >拖动地图上的绿点调整位置。{{
                shared > 1
                  ? shared + " 个设施共用此点，移动会影响所有相关路线。"
                  : "移动会调整经过此点的路线。"
              }}</small
            >
            <small v-else-if="!links.length">本层没有可绑定的同类导航点。</small>
            <div v-if="tool === 'link' || tool === 'position'">
              <button @click="emit('tool', 'select')">取消选点</button>
            </div>
            <div v-else>
              <button v-if="linked" @click="emit('tool', 'position')">地图移点</button>
              <button @click="emit('tool', 'bindNew')">新增并绑定</button>
              <button v-if="links.length" @click="emit('tool', 'link')">地图选点</button>
              <button v-if="linked" class="link" @click="update('nodeId', '')">
                解除绑定
              </button>
            </div>
          </div>
        </template>
        <small v-else-if="r.kind === 'exit'" class="wide"
          >出口标记仅在本层显示，不参与跨层导航。</small
        >
        <small v-else-if="r.kind === 'corridor'" class="wide"
          >这里修改走廊轮廓。导航沿用楼层路网，请核对通道位置。</small
        >
      </template>
      <template v-else>
        <label class="wide"
          >门外连接点<select
            name="anchor"
            :value="r.anchor"
            @change="update('anchor', $event.target.value)"
          >
            <option v-for="n in nodes" :key="n.id" :value="n.id">{{ n.name }}</option>
          </select></label
        >
        <div class="wide node-tools">
          <div>
            <button @click="emit('tool', tool === 'link' ? 'select' : 'link')">
              {{ tool === "link" ? "取消选点" : "地图选点" }}
            </button>
            <button v-if="r.anchor" class="link" @click="emit('point', r.anchor)">
              查看导航点
            </button>
          </div>
        </div>
        <small v-if="crossing" class="wide connection-note" role="status">
          门外连线穿过{{ crossing }}，请移动房门或更换连接点。
        </small>
        <details class="wide" :open="['source', 'area', 'tags'].includes(error?.field)">
          <summary>核对与资料</summary>
          <label class="check"
            ><input
              type="checkbox"
              :checked="r.verified"
              @change="update('verified', $event.target.checked)"
            />已到现场核对</label
          >
          <label
            >资料来源<input
              name="source"
              :value="r.source"
              maxlength="255"
              @input="update('source', $event.target.value, true)"
          /></label>
          <div class="shortcuts">
            <button
              v-for="s in ['现场查看', '楼层平面图', '消防疏散图']"
              :key="s"
              :aria-pressed="r.source === s"
              @click="update('source', s)"
            >
              {{ s }}
            </button>
          </div>
          <label
            >实测面积（m²）<input
              name="area"
              type="number"
              :value="r.area"
              placeholder="可留空"
              step="0.0001"
              min=".0001"
              @input="
                update(
                  'area',
                  $event.target.value === '' ? '' : Number($event.target.value),
                  true,
                )
              "
          /></label>
          <label
            >关键词<input
              name="tags"
              :value="r.tagText ?? r.tags.join('、')"
              placeholder="多个词用顿号分隔"
              @input="update('tagText', $event.target.value, true)"
          /></label></details
      ></template>
    </div>
  </div>
</template>
<style scoped>
.node-tools {
  display: grid;
  gap: 8px;
  font-size: 13px;
}
.node-tools div {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.node-tools button {
  font-size: 13px;
  padding: 6px;
}

.room-caption h2,
.facing div {
  display: flex;
  align-items: center;
  gap: 6px;
}
.facing {
  display: grid;
  gap: 7px;
  font-size: 13px;
}
.facing button {
  flex: 1;
  padding: 6px 2px;
  min-height: 34px;
  font-size: 13px;
}
.facing button[aria-pressed="true"] {
  background: #eaf4ee;
  border-color: #74ac97;
  color: var(--green);
}
.properties small {
  line-height: 1.55;
  color: var(--muted);
}
.room-inspector {
  min-height: 0;
  overflow: auto;
  flex: 1;
  padding: 14px 20px 24px;
}
.inspector-title,
.room-caption,
h3 {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
}
.inspector-title {
  margin: 0 -6px 17px;
}
.inspector-title button {
  min-height: 33px;
  padding: 5px 7px;
  border: 0;
  gap: 3px;
}
.inspector-title button:first-child {
  font-size: 13px;
}
.delete {
  color: #a63720;
}
.delete:hover {
  background: #fbeae5;
}
.room-caption {
  margin-bottom: 14px;
}
.properties {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.25fr);
  gap: 14px 10px;
}
.wide {
  grid-column: 1/-1;
  min-width: 0;
}
h3,
summary {
  margin: 4px 0 0;
  font-size: 15px;
  font-weight: 600;
  border-top: 1px solid var(--line);
  padding-top: 16px;
}
small {
  font-weight: 400;
}
.connection-note {
  color: #934021;
  line-height: 1.55;
  margin-top: -5px;
}
summary {
  cursor: pointer;
}
details label {
  margin-top: 12px;
}
.shortcuts {
  margin-top: 8px;
}
.shortcuts button {
  font-size: 12px;
  min-height: 30px;
  padding: 4px 7px;
}
.purpose {
  position: relative;
}
.purpose .check {
  position: absolute;
  top: 0;
  right: 0;
}
.check {
  font-size: 12px;
  gap: 5px;
  color: #64665f;
}
.check input {
  width: 15px;
  height: 15px;
}
label {
  font-size: 13px;
  gap: 6px;
  font-weight: 400;
}
input,
select {
  font-size: 14px;
  height: 37px;
  padding-left: 10px;
}
input[aria-invalid="true"] {
  border-color: var(--accent);
  background: #fff8f5;
}
@media (max-width: 1100px) {
  .room-inspector {
    padding-inline: 14px;
  }
  .properties {
    gap: 10px 8px;
  }
}
@media (max-width: 850px) {
  .room-inspector {
    overflow: visible;
  }
  input,
  select {
    font-size: 16px;
  }
}
</style>
