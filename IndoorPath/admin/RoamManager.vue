<script setup>
import {
  computed,
  ref,
  shallowRef,
  defineAsyncComponent,
  watch,
  onBeforeUnmount,
} from "vue";
import { request, segment } from "./api.js";
import { journey } from "../src/scene/verticalPassage.js";
import {
  roamFloor,
  levels,
  connectors,
  walkConnectors,
  destinations,
  effectiveRoam,
  openFloor,
  landingOffset,
  stairLanding,
  stops,
} from "../src/services/roamFloors.js";
const Preview = defineAsyncComponent(() => import("./RoamPreview.vue"));
const props = defineProps({
  building: String,
  write: Boolean,
  online: Boolean,
  catalog: Object,
  restrictions: Object,
});
const emit = defineEmits(["notice"]);
const position = defineModel("position", { type: Object, default: () => ({}) });
const saved = ref(null),
  draft = ref(null),
  error = ref(""),
  busy = ref(false);
const floor = ref(levels.includes(position.value.floor) ? position.value.floor : 1),
  selected = ref(position.value.selected || ""),
  point = ref("hall"),
  preview = ref(null);
const key = computed(() => floor.value + "/" + selected.value);
const published = computed(() => props.catalog?.manifest.building);
const verifiedClosures = computed(
  () =>
    !!props.restrictions && props.restrictions.snapshotId === published.value?.snapshotId,
);
const effective = computed(() => ({
  ...effectiveRoam(
    draft.value || {},
    props.catalog,
    verifiedClosures.value ? props.restrictions.closed : {},
  ),
  surveyFloors: props.catalog?.floors,
}));
const plan = computed(() =>
  props.catalog?.floors.find((f) => f.building.floor === floor.value),
);
const model = computed(() => {
  if (!plan.value) return null;
  const d = roamFloor(floor.value, effective.value, plan.value);
  return d.roamModel ? d : null;
});
const doors = computed(() => model.value?.rooms || []);
const query = ref(position.value.query || ""),
  filter = ref(position.value.filter || "all"),
  trip = shallowRef(null);
const matches = computed(() => {
  const term = query.value.trim().toLowerCase();
  return doors.value.filter((r) => {
    if (filter.value === "unmarked" && !r.unmarked) return false;
    if (filter.value === "paired" && !r.primary) return false;
    if (filter.value === "edited" && !draft.value.doors[floor.value + "/" + r.id])
      return false;
    if (filter.value === "review" && r.verified && !r.unmarked) return false;
    return [
      r.id,
      r.code,
      r.plateCode && r.code[0] + r.plateCode,
      r.name,
      r.zoneName,
      r.primary,
    ].some((t) => t?.toLowerCase().includes(term));
  });
});
const choices = computed(() =>
  door.value && !matches.value.includes(door.value)
    ? [door.value, ...matches.value]
    : matches.value,
);
const trips = computed(() =>
  walkConnectors
    .map((c) => ({ ...c, floors: destinations(c.id, floor.value, effective.value) }))
    .filter((c) => c.floors.length),
);
watch(effective, (config) => {
  const current = trip.value;
  if (
    current &&
    !destinations(current.car || current.id, current.from, config).includes(current.to)
  )
    trip.value = null;
});
const activeStair = computed(() => {
  if (selected.value) return;
  if (trip.value) return trip.value.id === "lift" ? undefined : trip.value.id;
  if (point.value === "steps") return floor.value === 1 ? "hall" : "central";
  return connectors.find((c) => c.id !== "lift" && point.value?.id === "arrive-" + c.id)
    ?.id;
});
const previewFloor = computed(() => trip.value?.to || floor.value);
const settingsVersion = computed(() =>
  saved.value?.revision ? "漫游设置第 " + saved.value.revision + " 版" : "默认漫游设置",
);
function stairView(n, id, from) {
  const cm = landingOffset(n, id, effective.value);
  const yaw = id === "hall" ? (n === 1 ? 0 : Math.PI) : -Math.PI / 2;
  return { ...stairLanding(n, id, from, cm), from, yaw };
}
function stairReferences(n) {
  if (n !== floor.value || !model.value || !preview.value || trip.value) return [];
  const views = [];
  for (const stop of stops(n)) {
    const id = stop.id;
    if (id === "lift") continue;
    const from = n === stop.first ? n + 1 : n - 1;
    const view = stairView(n, id, from);
    views.push({ id, view });
    if (n > stop.first && n < stop.last)
      views.push({ id, view: stairView(n, id, n + 1) });
    if (id !== "hall" || view.z !== stop.z) {
      views.push({ id, view: { ...stop, yaw: view.yaw } });
    }
  }
  return preview.value.references(views);
}
function showLanding(target) {
  const [level, id] = target.split("/");
  const n = Number(level);
  const stair = connectors.find((s) => s.id === id && s.id !== "lift");
  if (!draft.value || !stair || n < stair.first || n > stair.last) return;
  const from =
    activeStair.value === id && floor.value === n && point.value?.from
      ? point.value.from
      : n === stair.first
        ? n + 1
        : n - 1;
  if (n !== floor.value) changeFloor(n);
  choose("");
  // Face the steps while inspecting the position. Actual transfers keep the
  // normal outward-facing arrival direction.
  point.value = stairView(n, id, from);
}
function landingLabel(id) {
  const cm = draft.value.landingOffsetsCm?.[floor.value + "/" + id];
  if (!cm) return "查看落点";
  if (!landingOffset(floor.value, id, effective.value)) return "落点受阻 · 查看默认位置";
  return "查看落点 · " + (cm > 0 ? "后移 " : "前移 ") + Math.abs(cm) / 100 + " 米";
}
const adjustments = computed(
  () =>
    Object.keys(draft.value?.doors || {}).filter((k) => k.startsWith(floor.value + "/"))
      .length,
);
function resetSearch() {
  filter.value = "all";
  query.value = "";
}
function choose(id) {
  trip.value = null;
  selected.value = id;
}
function step(dir) {
  const list = matches.value;
  if (!list.length) return;
  const i = list.findIndex((r) => r.id === selected.value);
  choose(
    list[
      i === -1 ? (dir > 0 ? 0 : list.length - 1) : (i + dir + list.length) % list.length
    ].id,
  );
}
function previewPassage(id, to) {
  const curve = props.catalog.floors
    .find((f) => f.building.floor === 1)
    ?.facilities.find((f) => f.id === "hall-stair");
  if (id === "hall" && !curve) return;
  choose("");
  trip.value = journey(id, floor.value, to, effective.value, 1, curve);
}
function arrive(t) {
  if (t !== trip.value) return;
  changeFloor(t.to);
  point.value = { ...t.arrival, from: t.from };
}
watch(effective, () => {
  trip.value = null;
});
watch([filter, query], () => {
  if (selected.value && !matches.value.some((r) => r.id === selected.value))
    selected.value = "";
});
const door = computed(() => doors.value.find((r) => r.id === selected.value));
const override = computed(() => draft.value?.doors[key.value]);
const targets = computed(() =>
  doors.value.filter((r) => !r.primary && r.id !== selected.value && !r.unmarked),
);
const linked = computed(() => doors.value.filter((r) => r.primary === selected.value));
const originalParent = computed(() =>
  plan.value?.rooms.find((r) => r.otherDoors?.some((d) => d.id === selected.value)),
);
const cannotReset = computed(() => {
  const parent = originalParent.value;
  if (!parent) return false;
  const edit = draft.value.doors[floor.value + "/" + parent.id];
  return !!linked.value.length || (edit && edit.mode !== "named");
});
const dirty = computed(() => JSON.stringify(draft.value) !== JSON.stringify(saved.value));
const views = computed(() => [
  ...(floor.value === 1 ? [["hall", "主入口"]] : []),
  ["lift", "电梯厅"],
  ["steps", "楼梯"],
  ...(floor.value === 2 ? [["atrium", "中庭"]] : []),
  ["east", "东区"],
  ...(floor.value <= 6 ? [["west", "西区"]] : []),
]);
point.value = views.value.some(([id]) => id === position.value.point)
  ? position.value.point
  : views.value[0][0];
watch([floor, selected, point, query, filter], () => {
  position.value = {
    floor: floor.value,
    selected: selected.value,
    point: typeof point.value === "string" ? point.value : "",
    query: query.value,
    filter: filter.value,
  };
});
function adopt(data) {
  if (data.closedLinks.includes("lift"))
    data = {
      ...data,
      closedLinks: [
        ...new Set(
          data.closedLinks.flatMap((id) => (id === "lift" ? ["lift-a", "lift-b"] : [id])),
        ),
      ],
    };
  saved.value = data;
  draft.value = JSON.parse(JSON.stringify(data));
  if (selected.value && !door.value) selected.value = "";
}
let generation = 0;
async function load() {
  const id = ++generation;
  error.value = "";
  saved.value = draft.value = null;
  if (props.building !== "shuangli") return;
  busy.value = true;
  try {
    const data = await request(
      "/admin/publications/" + segment(props.building) + "/roam",
    );
    if (generation === id) adopt(data);
  } catch (e) {
    if (generation === id) error.value = e.message;
  } finally {
    if (generation === id) busy.value = false;
  }
}
function beforeLeave(next) {
  if (busy.value && draft.value) return;
  if (!dirty.value || window.confirm("还有漫游修改未保存，放弃这些修改吗？")) next();
}
function unload(e) {
  if (!dirty.value) return;
  e.preventDefault();
  e.returnValue = "";
}
window.addEventListener("beforeunload", unload);
onBeforeUnmount(() => {
  generation++;
  window.removeEventListener("beforeunload", unload);
});
defineExpose({
  beforeLeave,
  dirty,
  busy,
  load,
  activeStair,
  previewFloor,
  settingsVersion,
  showLanding,
  stairReferences,
});
watch(() => props.building, load, { immediate: true });
function changeFloor(n) {
  resetSearch();
  floor.value = n;
  aim(n === 1 ? "hall" : "lift");
}
function aim(id, activate = false) {
  const same = !trip.value && !selected.value && point.value === id;
  choose("");
  point.value = id;
  if (same) preview.value?.focus();
  if (activate) preview.value?.activate();
}
function floorLabel(n) {
  if (effective.value.unmodelledFloors.includes(n)) return n + "F（暂无模型）";
  return n + (openFloor(n, effective.value) ? "F" : "F（已关闭）");
}
function goToLocation(event) {
  const menu = event.target;
  const [id, to] = menu.value.split("/");
  menu.selectedIndex = 0;
  if (id === "floor") changeFloor(Number(to));
  else if (to) previewPassage(id, Number(to));
  else aim(id);
  preview.value?.activate();
}
function edit(mode) {
  const edits = draft.value.doors;
  if (!mode) delete edits[key.value];
  else if (mode === "unused") edits[key.value] = { mode };
  else if (mode === "link") edits[key.value] = { mode, target: targets.value[0].id };
  else
    edits[key.value] = {
      mode,
      name: door.value.unmarked && !door.value.primary ? "" : door.value.name,
    };
}
function toggle(ids, id) {
  if (ids.includes(id)) ids.splice(ids.indexOf(id), 1);
  else ids.push(id);
}
async function save() {
  if (!dirty.value || !props.write || busy.value) return;
  for (const [id, value] of Object.entries(draft.value.doors)) {
    if (value.mode === "named" && !value.name?.trim()) {
      changeFloor(Number(id.split("/")[0]));
      selected.value = id.split("/")[1];
      error.value = "请填写门牌名称。";
      return;
    }
  }
  busy.value = true;
  error.value = "";
  try {
    adopt(
      await request(
        "/admin/publications/" + segment(props.building) + "/roam",
        "PUT",
        draft.value,
      ),
    );
    emit("notice", "漫游设置已保存，访客下次打开时生效。");
  } catch (e) {
    error.value = e.message;
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <div class="body roam">
    <div v-if="building !== 'shuangli'" class="empty">这栋楼还没有实拍漫游模型。</div>
    <template v-else>
      <div class="error-note" v-if="error" role="alert">
        {{ error }} <button @click="beforeLeave(load)">重新加载</button>
      </div>
      <div v-if="busy && !draft" class="empty">正在读取漫游设置…</div>
      <template v-if="draft">
        <div class="bar">
          <div>
            <h2>双理楼 · 现场漫游</h2>
            <p>
              {{ settingsVersion }}
              ·
              {{ write ? "只影响漫游画面与换层。地图和导航保持原样。" : "只读预览" }}
            </p>
          </div>
          <div v-if="write" class="buttons">
            <span v-if="dirty" class="changed">有未保存的修改</span>
            <button
              :disabled="!dirty || busy"
              @click="
                adopt(saved);
                error = '';
              "
            >
              撤销修改
            </button>
            <button class="primary" :disabled="!dirty || busy" @click="save">
              {{ busy ? "保存中…" : "保存漫游设置" }}
            </button>
          </div>
        </div>
        <div v-if="!published" class="empty">尚未载入已发布地图，无法核对漫游模型。</div>
        <div v-else class="layout">
          <section class="stage">
            <div class="summary">
              <strong>已发布地图 · 第 {{ published.revision }} 版</strong>
              <span v-if="!online" class="changed">楼栋已停用</span>
              <span v-else-if="!model" class="changed">本层没有适用的实拍模型</span>
              <span v-else-if="!openFloor(floor, effective)" class="changed"
                >本层已关闭，仅供预览</span
              >
              <span v-else-if="!verifiedClosures" class="changed">尚未核对临时封闭</span>
              <span v-else>本层开放 · {{ adjustments }} 处门牌已调整</span>
            </div>
            <div class="floors">
              <button
                v-for="n in levels"
                :key="n"
                :class="{ active: floor === n, off: !openFloor(n, effective) }"
                :aria-pressed="n === floor"
                @click="changeFloor(n)"
              >
                {{ n }}F
              </button>
            </div>
            <div v-if="!model" class="empty">请在楼层地图中查看当前布局。</div>
            <template v-else>
              <Preview
                ref="preview"
                :model="model"
                :selected="selected"
                :point="point"
                :trip="trip"
                @arrive="arrive"
                @cancel="trip = null"
                @select="choose"
              >
                <template #locations>
                  <select
                    class="locations"
                    aria-label="切换漫游位置"
                    @change="goToLocation"
                  >
                    <option value="" disabled selected>
                      {{ floor }}F · {{ door?.code || "切换位置" }}
                    </option>
                    <optgroup label="本层位置">
                      <option v-for="[id, label] in views" :key="id" :value="id">
                        {{ label }}
                      </option>
                    </optgroup>
                    <optgroup v-if="trips.length" label="跨层试走">
                      <template v-for="c in trips" :key="c.id">
                        <option v-for="to in c.floors" :key="to" :value="c.id + '/' + to">
                          {{ c.name }} → {{ to }}F
                        </option>
                      </template>
                    </optgroup>
                    <optgroup label="切换楼层">
                      <option
                        v-for="n in levels"
                        :key="n"
                        :value="'floor/' + n"
                        :disabled="effective.unmodelledFloors.includes(n)"
                      >
                        {{ floorLabel(n) }}
                      </option>
                    </optgroup>
                  </select>
                </template>
              </Preview>
              <div class="presets">
                <button
                  v-for="[id, label] in views"
                  :key="id"
                  :class="{ active: !selected && point === id }"
                  @click="aim(id, true)"
                >
                  {{ label }}
                </button>
              </div>
              <p>
                拖动画面转向，<span class="keyboard-tip">按住 WASD 行走，按 ← → 转身</span
                ><span class="touch-tip">拖动左下角摇杆行走</span
                >。点击门查看门牌或关联房间。
              </p>
              <div class="routes">
                <h3>跨层试走</h3>
                <p v-if="!trips.length">当前设置下没有可从本层出发的通道。</p>
                <div v-for="c in trips" :key="c.id" class="route">
                  <span>{{ c.name }}</span>
                  <button
                    v-for="to in c.floors"
                    :key="to"
                    :aria-label="c.name + '试走到' + to + '楼'"
                    :class="{
                      active: (trip?.car || trip?.id) === c.id && trip.to === to,
                    }"
                    @click="previewPassage(c.id, to)"
                  >
                    {{ to }}F
                  </button>
                  <button
                    v-if="!c.id.startsWith('lift')"
                    :class="{ active: activeStair === c.id && !trip }"
                    :aria-label="'查看 ' + floor + 'F ' + c.name + '落点'"
                    :title="floor + 'F ' + c.name + '到达位置'"
                    @click="showLanding(floor + '/' + c.id)"
                  >
                    {{ landingLabel(c.id) }}
                  </button>
                </div>
                <p v-if="activeStair && !trip && write" class="landing-tip">
                  面向楼梯，往后是退向走廊。可告诉小筑「这个楼梯的落点往后挪一米」或「这个楼梯的落点复位」。
                </p>
              </div>
            </template>
          </section>
          <div class="settings">
            <section v-if="model">
              <h2>{{ floor }}F · {{ doors.length }} 处门</h2>
              <label class="field">
                <input
                  type="search"
                  aria-label="查找本层门牌"
                  placeholder="搜门牌号、房间或区域"
                  v-model="query"
                  @keydown.enter.prevent="step(1)"
                />
              </label>
              <div class="filters">
                <button
                  v-for="[id, label] in [
                    ['all', '全部'],
                    ['unmarked', '无牌'],
                    ['paired', '副门'],
                    ['review', '待核对'],
                    ['edited', '已调整'],
                  ]"
                  :key="id"
                  :aria-pressed="filter === id"
                  :class="{ active: filter === id }"
                  @click="filter = id"
                >
                  {{ label }}
                </button>
              </div>
              <label class="field"
                >选择门
                <select :value="selected" @change="choose($event.target.value)">
                  <option value="">点击预览中的门，或从这里选择</option>
                  <option v-for="r in choices" :key="r.id" :value="r.id">
                    {{ r.id }} · {{ r.primary ? "副门 → " + r.primary : r.name }}
                  </option>
                </select>
              </label>
              <div class="pager">
                <span>{{
                  matches.length ? "匹配 " + matches.length + " 处" : "没有匹配的门"
                }}</span>
                <button @click="step(-1)" :disabled="!matches.length">上一扇</button>
                <button @click="step(1)" :disabled="!matches.length">下一扇</button>
              </div>
              <template v-if="door">
                <div class="evidence">
                  <strong
                    >{{ door.code
                    }}{{ door.plateCode ? "（门牌 " + door.plateCode + "）" : "" }} ·
                    {{ door.name || "待填写" }}</strong
                  >
                  <p>{{ door.source || "已发布地图" }}</p>
                  <p v-if="door.unmarked">当前画面不挂门牌</p>
                </div>
                <label class="field"
                  >门牌处理
                  <select
                    :value="override?.mode || ''"
                    @change="edit($event.target.value)"
                    :disabled="!write || busy"
                  >
                    <option value="" :disabled="!!cannotReset">按现场资料</option>
                    <option value="named">显示门牌</option>
                    <option value="link" :disabled="!!linked.length || !targets.length">
                      同一房间的另一扇门
                    </option>
                    <option value="unused" :disabled="!!linked.length">
                      无用途 · 不挂门牌
                    </option>
                  </select>
                </label>
                <label class="field" v-if="override?.mode === 'named'"
                  >门牌名称<input
                    :disabled="!write || busy"
                    v-model.trim="override.name"
                    maxlength="32"
                /></label>
                <label class="field" v-else-if="override?.mode === 'link'"
                  >所属房间<select v-model="override.target" :disabled="!write || busy">
                    <option v-for="r in targets" :key="r.id" :value="r.id">
                      {{ r.id }} · {{ r.name }}
                    </option>
                  </select></label
                >
                <p v-if="cannotReset && !linked.length">
                  请先恢复原主门 {{ originalParent.id }} 的门牌，再恢复这扇副门。
                </p>
                <p v-if="linked.length">
                  已关联
                  {{ linked.map((r) => r.id).join("、") }}。要变更主门，请先解除关联。
                </p>
                <p v-else>
                  {{
                    door.primary
                      ? "通往 " +
                        door.primary +
                        (door.unmarked
                          ? "，这扇门没有门牌。"
                          : "，两扇门使用相同的门牌。")
                      : door.unmarked
                        ? "保留门的位置，不挂门牌。"
                        : door.code + " · " + door.name
                  }}
                </p>
              </template>
            </section>
            <section>
              <h2>楼层与通道</h2>
              <label class="check"
                ><input
                  type="checkbox"
                  :checked="!draft.closedFloors.includes(floor)"
                  :disabled="!write || busy"
                  @change="toggle(draft.closedFloors, floor)"
                />开放 {{ floor }}F 漫游</label
              >
              <label v-for="c in walkConnectors" :key="c.id" class="check">
                <input
                  type="checkbox"
                  :checked="!effective.closedLinks.includes(c.id)"
                  :disabled="
                    !write ||
                    busy ||
                    (effective.closedLinks.includes(c.id) &&
                      !draft.closedLinks.includes(c.id))
                  "
                  @change="toggle(draft.closedLinks, c.id)"
                />{{ c.name }} <span>{{ c.first }}–{{ c.last }}F</span>
              </label>
              <p>通道开关对所列楼层生效。东端楼梯锁闭，西区楼梯最高到 5F。</p>
              <p
                v-if="!draft.closedFloors.includes(floor) && !openFloor(floor, effective)"
                class="changed"
              >
                地图或临时封闭限制了本层漫游。
              </p>
              <p
                v-for="c in walkConnectors.filter(
                  (c) =>
                    !draft.closedLinks.includes(c.id) &&
                    effective.closedLinks.includes(c.id),
                )"
                :key="c.id"
                class="changed"
              >
                {{ c.name }} 已被地图或通道管理封闭。
              </p>
            </section>
          </div>
        </div>
      </template>
    </template>
  </div>
</template>
<style scoped>
.touch-tip {
  display: none;
}
@media (any-pointer: coarse) {
  .touch-tip {
    display: inline;
  }
  .keyboard-tip {
    display: none;
  }
}
.summary,
.route,
.filters,
.pager {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  font-size: 13px;
}
.summary {
  justify-content: space-between;
  margin-bottom: 14px;
  color: var(--green);
}
.changed {
  color: var(--accent);
  font-size: 13px;
}
.filters button,
.pager button,
.route button {
  padding: 5px 9px;
  font-size: 13px;
  min-height: 32px;
}
.filters {
  gap: 4px;
}
.filters button {
  flex: 1 0 auto;
  padding: 4px 6px;
}
.pager span {
  margin-right: auto;
  color: var(--muted);
}
.evidence {
  margin: 14px 0;
  padding: 12px;
  border-radius: 10px;
  background: #f2f6f3;
  font-size: 14px;
  overflow-wrap: anywhere;
}
.evidence p {
  margin-top: 5px;
}
.routes {
  margin-top: 16px;
  padding-top: 14px;
  border-top: 1px solid var(--line);
}
.routes h3 {
  font-size: 15px;
  margin: 0 0 10px;
}
.route {
  margin-top: 6px;
}
.route span {
  min-width: 88px;
  color: var(--muted);
}
.route button {
  min-width: 42px;
}
.landing-tip {
  margin-top: 10px;
  color: var(--muted);
  line-height: 1.6;
}
.bar,
.buttons,
.floors,
.presets,
.check {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.bar {
  justify-content: space-between;
  margin-bottom: 18px;
}
.layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(278px, 30%);
  align-items: start;
  gap: 16px;
}
section {
  background: white;
  border: 1px solid var(--line);
  border-radius: 16px;
  padding: 18px;
  min-width: 0;
}
.floors {
  margin-bottom: 16px;
}
.floors button {
  flex: 1;
}
.presets {
  margin: 14px 0 10px;
}
.locations {
  left: max(12px, env(safe-area-inset-left));
  width: min(144px, 50%);
  color-scheme: dark;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='white' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E");
}
.active {
  background: #f9ede7;
  border-color: #dba28e;
  color: var(--accent);
}
.off {
  text-decoration: line-through;
}
.settings {
  display: grid;
  gap: 14px;
  min-width: 0;
}
.field,
.check {
  margin: 12px 0;
}
.field {
  display: grid;
  gap: 6px;
  min-width: 0;
}
.field select,
.field input {
  max-width: 100%;
  width: 100%;
  min-width: 0;
}
.check {
  cursor: pointer;
}
.check span {
  margin-left: auto;
  font-variant-numeric: tabular-nums;
  color: var(--muted);
}
.check input {
  width: 17px;
  height: 17px;
  accent-color: var(--green);
}
p {
  font-size: 13px;
}
.error-note {
  padding: 10px;
  background: #fff0e6;
  color: var(--accent);
  margin-bottom: 14px;
}
@media (max-width: 1120px) {
  .layout {
    grid-template-columns: 1fr;
  }
  .settings {
    grid-template-columns: repeat(auto-fit, minmax(min(270px, 100%), 1fr));
  }
}
@media (max-width: 560px) {
  section {
    padding: 12px;
  }
  .floors {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
  }
  .buttons {
    width: 100%;
  }
  .buttons button {
    flex: 1;
  }
}
</style>
