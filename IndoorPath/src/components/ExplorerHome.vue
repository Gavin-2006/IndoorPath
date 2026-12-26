<template>
  <view
    class="explorer"
    @touchstart="recordActivity"
    @tap="recordActivity"
    :class="{ expanded, touring: tour, focused: !!wing, compact: mode === 'floor' }"
    :style="motionStyle"
  >
    <view v-if="tour" class="walk-head">
      <button aria-label="返回楼层地图" @click="toggleTour">
        <GuideIcon name="back" />地图
      </button>
      <text>{{ cabinFloor || tourFloor }}F · 手动漫游</text>
      <button aria-label="回到漫游起点" @click="reset">
        <GuideIcon name="reset" :size="18" />重置
      </button>
    </view>
    <view v-else class="explorer-head">
      <view v-if="!expanded && !wing" class="identity">
        <image class="brand" :src="guideSrc" @error="fallbackGuide" /><text
          class="wordmark"
          >知楼</text
        >
        <button class="where" @click="go('building')">
          {{ buildingName }}<GuideIcon name="down" :size="14" />
        </button>
        <button
          v-if="isMember"
          class="saved"
          aria-label="我的收藏"
          @click="go('profile', '?panel=favorites')"
        >
          <GuideIcon name="save" :size="20" /><text>收藏</text>
        </button>
        <button v-else class="saved" aria-label="校内登录" @click="leavingGuest = true">
          <GuideIcon name="person" :size="18" /><text>校内登录</text>
        </button>
      </view>
      <view v-else class="expanded-title">
        <button aria-label="返回地图" @click="collapse"><GuideIcon name="back" /></button>
        <text>{{
          wing
            ? wing === "west"
              ? "西区房间"
              : "东区房间"
            : study
              ? floor + "F · 示意图"
              : "楼层地图"
        }}</text>
        <button v-if="wing" class="wing-reset" aria-label="重置视角" @click="reset">
          <GuideIcon name="reset" :size="18" />
        </button>
        <button v-if="wing" class="jump" tabindex="0" @click="picker = true">
          {{ rangeText }}<GuideIcon name="down" :size="14" />
        </button>
      </view>
      <button class="explorer-search" v-if="!expanded && !wing" @click="openAssistant">
        <GuideIcon name="search" :size="22" color="#ac4328" /><text
          >搜房间号，或直接问路</text
        >
        <view><GuideIcon name="arrow" color="#ffffff" /></view>
      </button>
      <view v-if="!wing" class="modes">
        <view class="mode-tab">
          <button
            v-for="option in modes"
            :key="option.id"
            class="guide-mode"
            :class="{ active: option.id === mode }"
            :aria-pressed="option.id === mode"
            @click="show(option.id)"
          >
            <GuideIcon
              :name="option.icon"
              :size="17"
              :color="option.id === mode ? '#ac4328' : '#57544e'"
            />{{ option.title }}
          </button>
          <button
            class="jump guide-mode"
            tabindex="0"
            :class="{ active: mode === 'floor' }"
            @click="picker = true"
          >
            {{ mode === "floor" ? floor + "F" : mode === "whole" ? "选楼层" : rangeText
            }}<GuideIcon name="down" :size="14" />
          </button>
        </view>
        <button
          v-if="mode === 'floor' && (!study || (isSurvey && floor <= 8))"
          class="tour"
          @click="toggleTour"
        >
          <GuideIcon name="go" :size="17" />手动漫游
        </button>
        <button v-else class="circle" aria-label="重置视角" @click="reset">
          <GuideIcon name="reset" />
        </button>
      </view>
    </view>
    <view class="model-space" :class="{ covered: picker || accountPrompt }">
      <BuildingAtlas
        v-if="!tour"
        :obscured="picker || accountPrompt"
        :frozen="guideVisible"
        :numbers="numbers"
        :position="position"
        ref="atlas"
        :mode="mode"
        :wing="wing"
        :anchor="anchor"
        :floor="floor"
        :selected="sample"
        :reduced-motion="interactionPreferences.reducedMotion"
        @range="updateRange"
        @choose="choose"
        @expand="toggleExpanded"
        @zoom="zoomed = $event"
      />
      <BuildingMap
        v-else
        ref="single"
        :floor="tourFloor"
        @cabin-floor="cabinFloor = $event"
        @arrival="arrive"
        @closed="tour = false"
        :expanded="expanded"
        :active="active && !picker && !accountPrompt"
        :reduced-motion="interactionPreferences.reducedMotion"
        :walk-origin="walkOrigin"
        :position="position?.floor === tourFloor ? position : null"
        @select="tourRoom"
      />
      <view v-if="!wing && mode !== 'floor'" class="map-extras">
        <button
          class="circle"
          :aria-label="expanded ? '收起地图' : '展开地图'"
          @click="expanded = !expanded"
        >
          <GuideIcon :name="expanded ? 'close' : 'expand'" />
        </button>
        <button class="circle guide-locate" aria-label="回到当前位置" @click="locate">
          <GuideIcon name="locate" color="#296052" />
        </button>
      </view>
    </view>
    <template v-if="mode === 'split'">
      <view class="stack-note stack-instructions">
        <view
          ><GuideIcon name="swipe" :size="15" color="#69665f" /> 上下滑动换楼层 ·
          {{ wing ? "点房间号看详情" : "点楼层看整层" }}</view
        >
        <text v-if="studyRange">{{ studyRange }} 是示意图</text>
      </view>
      <view class="wing-controls">
        <button
          v-for="item in wings"
          :key="item.title"
          class="guide-zone"
          :class="{ on: wing === item.id }"
          :aria-pressed="wing === item.id"
          @click="setWing(item.id)"
        >
          <view v-if="item.id" class="zone-dot" :class="item.id" /><GuideIcon
            v-else
            name="layers"
            :size="16"
            :color="wing ? '#635f58' : '#ffffff'"
          />{{ item.title }}
        </button>
      </view>
    </template>
    <view v-else-if="mode === 'whole'" class="stack-note whole-note"
      ><GuideIcon name="rotate" :size="18" />拖动旋转 · 点「分层」看各层</view
    >
    <view v-else-if="!tour" class="floor-controls">
      <view class="floor-instructions">
        {{
          study
            ? "示意图 · 暂不能导航"
            : numbers || zoomed
              ? "点房间号看详情 · 双指缩放"
              : "点房间看详情 · 点「显示房间号」看门牌"
        }}
      </view>
      <view class="single-tools">
        <button
          :aria-label="expanded ? '收起地图' : '展开地图'"
          @click="expanded = !expanded"
        >
          <GuideIcon :name="expanded ? 'close' : 'expand'" />
        </button>
        <button class="guide-locate" aria-label="回到当前位置" @click="locate">
          <GuideIcon name="locate" color="#296052" />
        </button>
        <button
          class="numbers-toggle"
          :class="{ on: numbers || zoomed }"
          :aria-pressed="numbers || zoomed"
          @click="toggleNumbers"
        >
          {{ numbers || zoomed ? "显示名称" : "显示房间号" }}
        </button>
        <button aria-label="放大" @click="zoom(1.22)"><GuideIcon name="plus" /></button>
        <button aria-label="缩小" @click="zoom(1 / 1.22)">
          <GuideIcon name="minus" />
        </button>
        <button aria-label="重置视角" @click="reset">
          <GuideIcon name="reset" />
        </button>
      </view>
    </view>
    <view v-if="!expanded && !wing && !tour" class="explore-tray">
      <view v-if="study" class="floor-summary study-floor"
        ><view>{{ sample?.code || floor + "F" }} · 示意图<text>这层暂不能导航</text></view
        ><button class="back-split" @click="show('split')">
          <GuideIcon name="layers" :size="17" color="#ac4328" />返回分层
        </button></view
      >
      <template v-else>
        <view v-if="mode === 'floor'" class="floor-summary"
          ><text>{{ floorName }}</text
          ><button @click="directory('')">
            {{ level.rooms.length }} 个地点<GuideIcon name="forward" :size="16" /></button
        ></view>
        <view v-if="recovery" class="resume-trip"
          ><button @click="$emit('resume')">
            <GuideIcon name="route" color="#ac4328" />上次的路线<text>查看详情</text
            ><GuideIcon name="forward" :size="15" /></button
        ></view>
        <view v-else-if="trip" class="resume-trip"
          ><button @click="$emit('resume')">
            <GuideIcon name="route" color="#ac4328" />去 {{ trip.room.code
            }}<text>继续导航</text><GuideIcon name="forward" :size="15" /></button
          ><button @click="$emit('end')">结束</button></view
        >
        <view v-else class="shortcut-row">
          <button v-for="q in shortcuts" :key="q.id" @click="directory(q.query)">
            <GuideIcon :name="q.id" :size="19" :color="q.color" />{{
              q.query || (mode === "floor" ? "这层的房间" : "全部地点")
            }}
          </button>
        </view>
      </template>
    </view>
    <BottomNav v-if="!expanded && !wing && !tour" />
    <MapGuide
      v-if="guideVisible && active && !tour"
      :step="guideStep"
      :placement="placement"
      :located="!!position"
      :tour-notice="tourNotice"
      @measure="measureGuide"
      @move="moveGuide"
      @finish="finishGuide"
      @activate="activateGuide"
    />
    <AccountPrompt v-if="accountPrompt" @cancel="cancelLogin" />
    <view
      v-if="picker"
      class="picker-mask"
      role="dialog"
      aria-modal="true"
      aria-label="选楼层"
      @click="picker = false"
      @touchmove.stop.prevent
    >
      <view class="floor-picker" @click.stop>
        <view class="picker-title"
          >选楼层<button tabindex="0" aria-label="关闭" @click="picker = false">
            <GuideIcon name="close" /></button
        ></view>
        <view class="picker-grid"
          ><button
            v-for="n in floorKeys"
            tabindex="0"
            :key="n"
            :class="{ picked: n === (mode === 'floor' ? floor : anchor) }"
            @click="pick(n)"
          >
            {{ n }}F
          </button></view
        >
        <text v-if="studyRange">{{ studyRange }} 是示意图，暂不能导航。</text>
        <button tabindex="0" class="cancel-picker" @click="picker = false">取消</button>
      </view>
    </view>
  </view>
</template>
<script setup>
import { useGuideImage } from "../services/catalogSync.js";
const { guideSrc, fallbackGuide } = useGuideImage("mark.svg");
import { ref, computed, watch, nextTick, getCurrentInstance, onBeforeUnmount } from "vue";
import { atlasLevels, studyRange } from "../data/atlasLevels.js";
import { floorOptions, zones } from "../data/building.js";
import {
  isSurvey,
  openFloor,
  roamFloor,
  surveyOrigin,
  modelNotice,
} from "../services/roamFloors.js";
import { roamConfig } from "../services/roamConfig.js";
import { getOrigin } from "../services/navigationOrigin.js";
import { useInteraction } from "../services/interaction.js";
import GuideIcon from "./GuideIcon.vue";
import BuildingAtlas from "./BuildingAtlas.vue";
import BuildingMap from "./BuildingMap.vue";
import BottomNav from "./BottomNav.vue";
import MapGuide from "./MapGuide.vue";
import AccountPrompt from "./AccountPrompt.vue";
import {
  guideVisible,
  isMember,
  isGuest,
  loginNotice,
  recordActivity,
} from "../services/account.js";
import { guideSteps } from "../services/newcomerGuide.js";
import { useGuidePlacement } from "../services/useGuidePlacement.js";
const { motionStyle, interactionPreferences } = useInteraction();
const props = defineProps({
  position: Object,
  trip: Object,
  recovery: Object,
  active: Boolean,
  initialFloor: Number,
  walkZone: String,
});
defineEmits(["resume", "end"]);
const modes = [
  { id: "whole", title: "整楼", icon: "cube" },
  { id: "split", title: "分层", icon: "layers" },
];
const wings = [
  { id: "", title: "全景" },
  ...zones.map((z) => ({ id: z.id, title: z.text + "房间" })),
];
const generalShortcuts = [
  { id: "report", query: "报告厅", color: "#ac4328" },
  { id: "toilet", query: "卫生间", color: "#296052" },
  { id: "class", query: "教室", color: "#315e87" },
  { id: "grid", query: "", color: "#57554e" },
];
const wing = ref(""),
  mode = ref(props.initialFloor ? "floor" : "split"),
  anchor = ref(props.initialFloor || 1),
  low = ref(1),
  high = ref(3);
const zoomed = ref(false),
  numbers = ref(false),
  expanded = ref(false),
  tour = ref(false),
  picker = ref(false),
  atlas = ref(null),
  single = ref(null),
  sample = ref(null),
  floor = ref(props.initialFloor || 1);
const level = computed(() => atlasLevels[floor.value - 1]);
const shortcuts = computed(() => {
  if (mode.value !== "floor" || level.value.illustrative) return generalShortcuts;
  const has = (query) =>
    level.value.rooms.some((r) => !r.purposeUncertain && r.name.includes(query));
  const teaching = ["工作室", "教室"].find(has);
  const feature = [
    "报告厅",
    "机房",
    "档案室",
    "教室",
    "信息安全",
    "办公室",
    "会议室",
  ].find((q) => q !== teaching && has(q));
  return [
    ...(feature ? [{ ...generalShortcuts[0], query: feature }] : []),
    ...(has("卫生间") ? [generalShortcuts[1]] : []),
    ...(teaching ? [{ ...generalShortcuts[2], query: teaching }] : []),
    generalShortcuts[3],
  ];
});
const study = computed(() => mode.value === "floor" && level.value.illustrative);
const buildingName = atlasLevels[0].building.name;
const floorName = computed(() => floorOptions.find((f) => f.floor === floor.value)?.name);
const rangeText = computed(() =>
  low.value === high.value ? low.value + "F" : low.value + "–" + high.value + "F",
);
const floorKeys = atlasLevels
  .map((f) => f.building.floor)
  .sort((a, b) => Math.floor((b - 1) / 4) - Math.floor((a - 1) / 4));
const cabinFloor = ref(0);
const tourFloor = ref(floor.value),
  arrivalPoint = ref(null);
const walkOrigin = computed(
  () =>
    arrivalPoint.value ||
    (props.position?.floor === tourFloor.value
      ? props.position
      : tourFloor.value > 2 && isSurvey
        ? surveyOrigin(tourFloor.value, "lift")
        : getOrigin(level.value, level.value.defaultStartId)),
);
function arrive({ floor: n, origin }) {
  tourFloor.value = n;
  arrivalPoint.value = origin;
}
function tourRoom(id) {
  const n = tourFloor.value;
  const room = roamFloor(n, roamConfig.value).rooms.find((r) => r.id === id);
  if (!room) return;
  const destination = room.primary || id;
  if (
    room.name !== "无用途" &&
    !roamConfig.value.doors[n + "/" + id] &&
    atlasLevels[n - 1].rooms.some((r) => r.id === destination)
  )
    return openRoom(destination, n);
  uni.showToast({
    title:
      room.name === "无用途"
        ? "无用途"
        : room.code + " · " + room.name + (room.primary ? "（另一扇门）" : ""),
    icon: "none",
  });
}
function updateRange(r) {
  low.value = r.low;
  high.value = r.high;
  anchor.value = r.anchor;
}
function go(name, query = "") {
  uni.navigateTo({ url: "/pages/" + name + "/" + name + query });
}
function openAssistant() {
  go("search", "?entry=assistant");
}
const leavingGuest = ref(false);
const accountPrompt = computed(
  () =>
    props.active &&
    isGuest.value &&
    !guideVisible.value &&
    (leavingGuest.value || !!loginNotice.value),
);
function cancelLogin() {
  loginNotice.value = "";
  leavingGuest.value = false;
}
const owner = getCurrentInstance().proxy;
const guideStep = ref(0);
// Only the highlighted controls can be used through the modal. The real map,
// bottom tabs and labels stay inert until the guide is dismissed.
const guideActions = {
  ".guide-locate": [{ title: "当前位置", run: locate }],
  ".explorer-search": [{ title: "找房间", run: openAssistant }],
  ".mode-tab": [
    ...modes.map((item) => ({ title: item.title, run: () => show(item.id) })),
    {
      title: "选楼层",
      run: () => {
        picker.value = true;
      },
    },
  ],
  ".wing-controls": wings.map((item) => ({
    title: item.title,
    run: () => setWing(item.id),
  })),
  ".tour": [{ title: "手动漫游", run: toggleTour }],
};
const { placement, measureGuide, clearGuide } = useGuidePlacement(
  ".explorer",
  atlas,
  guideActions,
);
function moveGuide(next) {
  const map = guideSteps[next].map;
  if (map === "detail") {
    const id =
      placement.value?.action?.room ||
      atlasLevels[0].rooms.find((r) => r.id === "6107")?.id ||
      atlasLevels[0].rooms[0]?.id;
    if (id) openRoom(id, 1, true);
    else finishGuide();
    return;
  }
  clearGuide();
  if (map === "floor" || guideSteps[next].tour) enterFloor(1);
  else if (mode.value !== "split") show("split");
  guideStep.value = next;
}
function activateGuide(step, index) {
  if (step !== guideStep.value || !guideVisible.value) return;
  const current = guideSteps[step];
  if (current.map) return moveGuide(step + 1);
  const action = guideActions[current.selector]?.[index];
  if (!action) return;
  if (current.tour) {
    action.run();
    // The real walking controls stay interactive. Remount the guide on the
    // room marker when the visitor returns to the floor map.
    if (tour.value) {
      clearGuide();
      guideStep.value = step + 1;
    }
    return;
  }
  finishGuide();
  action.run();
}
function finishGuide() {
  clearGuide();
  guideVisible.value = false;
  // #ifdef H5
  nextTick(() =>
    owner.$el?.querySelector(".guide-locate")?.focus({ preventScroll: true }),
  );
  // #endif
}
watch(
  () => props.active,
  async (active) => {
    if (!active) return clearGuide();
    await nextTick();
    atlas.value?.resize();
  },
);
function directory(query) {
  go(
    "search",
    "?entry=directory&floor=" +
      (mode.value === "floor" ? floor.value : 0) +
      "&q=" +
      encodeURIComponent(query),
  );
}
function show(next) {
  if (mode.value === next) return;
  zoomed.value = false;
  tour.value = false;
  sample.value = null;
  wing.value = "";
  numbers.value = false;
  mode.value = next;
}
function setWing(value) {
  wing.value = value;
}
const tourNotice = computed(() =>
  isSurvey && floor.value <= 8 && !openFloor(floor.value, roamConfig.value)
    ? modelNotice(floor.value, roamConfig.value) || "本层漫游暂时关闭"
    : "",
);
function toggleTour() {
  if (!tour.value) {
    if (tourNotice.value) return uni.showToast({ title: tourNotice.value, icon: "none" });
    tourFloor.value = floor.value;
    arrivalPoint.value = null;
  }
  numbers.value = false;
  zoomed.value = false;
  tour.value = !tour.value;
}
function toggleExpanded() {
  if (!wing.value) expanded.value = !expanded.value;
}
function collapse() {
  if (wing.value) wing.value = "";
  else expanded.value = false;
}
function enterFloor(n) {
  anchor.value = n;
  numbers.value = false;
  show("floor");
  floor.value = n;
  tour.value = false;
  sample.value = null;
}
// WeChat can deliver the page query after this component's setup.
watch(
  () => props.initialFloor,
  (n) => {
    if (atlasLevels[n - 1]) enterFloor(n);
  },
);
watch(
  () => [props.walkZone, props.initialFloor],
  ([zone, n]) => {
    if (!isSurvey || !zone || !atlasLevels[n - 1] || n > 8) return;
    enterFloor(n);
    toggleTour();
    if (tour.value) arrivalPoint.value = surveyOrigin(n, zone);
  },
  { immediate: true },
);
function pick(n) {
  picker.value = false;
  anchor.value = n;
  if (mode.value === "split") {
    atlas.value?.jump(n);
  } else enterFloor(n);
}
function openRoom(id, n = floor.value, guide = false) {
  go(
    "room",
    "?from=map&floor=" + n + "&id=" + encodeURIComponent(id) + (guide ? "&guide=1" : ""),
  );
}
function choose(item) {
  if (item.split) return show("split");
  if (item.blocked) return uni.showToast({ title: item.blocked, icon: "none" });
  if (item.search) return directory(item.search);
  if (item.point)
    return go(
      "location",
      "?pointFloor=" + item.floor + "&pointId=" + encodeURIComponent(item.point),
    );
  if (item.entry) return go("location", "?pointFloor=1&pointId=main-entry");
  if (item.room && !atlasLevels[item.floor - 1].illustrative)
    return openRoom(item.room, item.floor);
  if (mode.value !== "floor" || floor.value !== item.floor) enterFloor(item.floor);
  if (item.room) sample.value = level.value.rooms.find((r) => r.id === item.room);
}
async function locate() {
  if (!props.position) return go("location");
  const same = mode.value === "floor" && floor.value === props.position.floor;
  enterFloor(props.position.floor);
  await nextTick();
  if (same) atlas.value?.reset();
}
function toggleNumbers() {
  if (zoomed.value || numbers.value) return reset();
  numbers.value = true;
}
function reset() {
  numbers.value = false;
  (single.value || atlas.value)?.reset();
}
// #ifdef H5
let opener;
function pickerKey(event) {
  if (!picker.value) return;
  if (event.key === "Escape") {
    event.preventDefault();
    picker.value = false;
    return;
  }
  if (event.key !== "Tab") return;
  const controls = owner.$el.querySelectorAll('.picker-mask [tabindex="0"]');
  const first = controls[0],
    last = controls[controls.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}
onBeforeUnmount(() => document.removeEventListener("keydown", pickerKey));
watch(picker, async (open) => {
  if (open) {
    opener = owner.$el.querySelector(".jump");
    document.addEventListener("keydown", pickerKey);
  } else document.removeEventListener("keydown", pickerKey);
  await nextTick();
  const el = owner.$el;
  if (!el?.querySelector) return;
  const main = el.querySelectorAll(":scope > :not(.picker-mask)");
  for (const item of main) item.inert = open;
  if (open) el.querySelector(".picker-grid .picked")?.focus();
  else
    (opener?.isConnected && opener !== document.body
      ? opener
      : el.querySelector(".jump")
    )?.focus();
});
// #endif
function zoom(factor) {
  (single.value || atlas.value)?.zoomBy(factor);
}
watch([wing, expanded, () => props.active], async () => {
  await nextTick();
  (single.value || atlas.value)?.resize();
});
watch(
  () => props.position,
  (position, previous) => {
    if (
      position &&
      !props.trip &&
      (previous?.floor !== position.floor || previous?.id !== position.id)
    )
      enterFloor(position.floor);
  },
);
</script>
<style scoped>
.explorer {
  display: flex;
  flex-direction: column;
  position: relative;
  isolation: isolate;
  max-width: var(--content-width);
  height: 100vh;
  height: 100dvh;
  margin: auto;
  overflow: hidden;
  color: var(--ink);
  background: linear-gradient(#fff, #f8f8f6 21%, #fafaf8 60%, #f8f8f6);
  --pad: 19px;
}
.explorer.touring {
  max-width: none;
  padding-bottom: 0;
  background: var(--surface);
}
.walk-head {
  flex: none;
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  padding: 0 12px;
  min-height: 54px;
  font-weight: 650;
}
.walk-head button {
  display: flex;
  align-items: center;
  gap: 4px;
  min-height: 44px;
  font-size: 14px;
  font-weight: 550;
}
.walk-head button:last-child {
  justify-self: end;
}
@media (max-width: 385px) {
  .compact .modes button {
    padding: 0 7px;
    gap: 3px;
  }
  .compact .modes .jump {
    min-width: 60px;
  }
}
@media (max-width: 335px) {
  .compact .modes .tour {
    padding: 0 5px;
    font-size: 13px;
  }
  .compact .mode-tab button {
    padding: 0 5px;
  }
}
/* #ifdef MP-WEIXIN */
.explorer.touring:not(.focused) {
  padding-top: var(--menu-bottom);
}
/* #endif */
.explorer-head {
  flex: none;
  padding: 0 var(--pad);
}
.identity,
.identity button,
.explorer-search,
.explorer-search > view,
.modes,
.modes button,
.mode-tab,
.circle,
.wing-controls,
.wing-controls button,
.stack-note,
.shortcut-row,
.shortcut-row button,
.floor-summary,
.floor-summary button,
.single-tools,
.single-tools button,
.expanded-title,
.expanded-title button,
.picker-title,
.resume-trip,
.resume-trip button {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
}
.identity {
  height: 58px;
  justify-content: flex-start;
  gap: 8px;
}
.identity button {
  min-height: 42px;
  font-weight: 600;
}
.brand {
  width: 31px;
  height: 31px;
}
.wordmark {
  font-size: 23px;
  font-family: "Songti SC", SimSun, serif;
  font-weight: 700;
}
.where:before {
  content: "";
  width: 1px;
  height: 18px;
  background: #dedbd5;
  margin: 0 9px 0 5px;
}
.identity .saved {
  margin-left: auto;
  font-size: 14px;
}
.explorer-search {
  width: 100%;
  height: 54px;
  border: 1px solid #e8e3dc;
  border-radius: 15px;
  box-shadow:
    0 2px 9px #51402810,
    0 1px 3px #51402806;
  background: white;
  padding: 0 10px 0 15px;
  gap: 10px;
  color: #54514b;
  font-size: 16px;
  font-weight: 500;
  white-space: nowrap;
}
.explorer-search > view {
  margin-left: auto;
  width: 35px;
  height: 35px;
  background: var(--accent);
  border-radius: 11px;
}
.modes {
  justify-content: space-between;
  margin: 12px 0 6px;
}
.mode-tab {
  background: #ebeae6;
  border-radius: 13px;
  padding: 3px;
  height: 43px;
  gap: 2px;
}
.modes button,
.expanded-title .jump {
  font-size: 14px;
  color: #55524c;
  min-height: 37px;
  font-weight: 640;
  padding: 0 10px;
  border-radius: 10px;
}
.mode-tab button.active {
  color: var(--accent);
  background: white;
  box-shadow: 0 2px 5px #32291c16;
}
.mode-tab .jump {
  min-width: 78px;
}
.modes .tour,
.circle {
  background: #fff;
  border: 1px solid #ece6df;
  box-shadow: 0 2px 7px #493d2e0c;
}
.modes .tour {
  min-height: 41px;
  color: var(--ink);
}
button.circle {
  width: 42px;
  height: 42px;
  border-radius: 50%;
  padding: 0;
}
.model-space {
  min-height: 0;
  flex: 1;
  position: relative;
  overflow: hidden;
  background: radial-gradient(#dfded8 0.65px, transparent 0.8px) 0 0/17px 17px;
}
.map-extras {
  z-index: 4;
  position: absolute;
  left: 12px;
  bottom: 6px;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.stack-note {
  height: 30px;
  color: #655f57;
  font-size: 12px;
  gap: 7px;
}
.whole-note {
  height: 40px;
}
@media (max-width: 360px) {
  .stack-note {
    gap: 4px;
    font-size: 11px;
  }
  .expanded-title .wing-reset {
    left: 31px;
  }
  .expanded-title .jump {
    padding: 0 5px;
  }
}
.wing-controls {
  align-self: center;
  height: 50px;
  gap: 4px;
  padding-bottom: 9px;
}
.wing-controls button {
  font-size: 13px;
  min-height: 38px;
  padding: 0 13px;
  background: #ffffffd9;
  border-radius: 24px;
  border: 1px solid #e9e4dc;
  color: #47443e;
  font-weight: 580;
}
.wing-controls .on {
  background: #333531;
  border-color: #333531;
  color: white;
  font-weight: 650;
}
.zone-dot {
  width: 9px;
  height: 9px;
  background: #df9858;
  border-radius: 3px;
}
.zone-dot.east {
  background: #7ba8d5;
}
.explore-tray {
  background: white;
  flex: none;
  border-top: 1px solid var(--line);
  border-radius: 25px 25px 0 0;
  padding: 0 var(--pad);
}
.shortcut-row {
  height: 62px;
  justify-content: space-between;
  gap: 0;
}
.shortcut-row button {
  font-size: 14px;
  font-weight: 580;
  min-height: 45px;
  padding: 0 4px;
  white-space: nowrap;
}
.floor-summary,
.resume-trip {
  justify-content: space-between;
  font-weight: 650;
  min-height: 44px;
  padding: 4px 0;
  border-bottom: 1px solid var(--line);
}
.floor-summary button,
.resume-trip button {
  color: #69665f;
  font-size: 14px;
  min-height: 38px;
  font-weight: 530;
}
.floor-summary > view {
  padding: 8px 0;
}
.floor-summary > view > text {
  display: block;
  color: #706b64;
  font-size: 13px;
  font-weight: 400;
}
.floor-summary .back-split {
  color: var(--accent);
  background: var(--accent-soft);
  padding: 4px 12px;
  border-radius: 13px;
}
.resume-trip button {
  min-height: 54px;
}
.resume-trip button:first-child {
  flex: 1;
  justify-content: flex-start;
  font-size: 15px;
  font-weight: 620;
  color: var(--ink);
}
.resume-trip text {
  color: var(--accent);
  margin-left: auto;
  font-size: 14px;
}
.resume-trip button:last-child {
  margin-left: 12px;
}
.single-tools {
  height: 46px;
  padding: 0 12px;
  gap: 3px;
}
.single-tools button {
  width: 38px;
  height: 38px;
  background: white;
  border-radius: 50%;
  border: 1px solid var(--line);
}
.single-tools .numbers-toggle {
  width: auto;
  border-radius: 18px;
  margin: 0 auto;
  padding: 0 12px;
  font-weight: 600;
  font-size: 13px;
  color: #4e4b46;
}
.single-tools .numbers-toggle.on {
  background: #343632;
  color: white;
}
.single-tools text {
  flex: 1;
  text-align: center;
  font-size: 12px;
  color: var(--ink-muted);
}
.expanded-title {
  height: 56px;
  position: relative;
  font-size: 18px;
  font-weight: 650;
}
.expanded-title button {
  position: absolute;
  left: 0;
  min-width: 40px;
  min-height: 40px;
}
.expanded-title .wing-reset {
  left: 42px;
  color: #5e5c57;
}
.expanded-title .jump {
  background: #eeede9;
  left: auto;
  right: 0;
}
.expanded,
.focused {
  padding-bottom: env(safe-area-inset-bottom);
}
.picker-mask {
  position: absolute;
  inset: 0;
  background: #1f201f55;
  z-index: 55;
  display: flex;
  align-items: flex-end;
}
.floor-picker {
  width: 100%;
  background: white;
  border-radius: 24px 24px 0 0;
  padding: 13px 19px calc(14px + env(safe-area-inset-bottom));
}
.picker-title {
  justify-content: space-between;
  font-size: 19px;
  font-weight: 650;
}
.picker-title button {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
}
.picker-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 9px;
  margin: 12px 0;
}
.picker-grid button,
.cancel-picker {
  display: flex;
  align-items: center;
  justify-content: center;
  background: #f3f2ee;
  font-size: 16px;
  font-weight: 580;
  border-radius: 13px;
  min-height: 48px;
}
.picker-grid .picked {
  background: var(--accent);
  color: white;
}
.floor-picker > text {
  font-size: 13px;
  color: var(--ink-muted);
}
.cancel-picker {
  margin-top: 14px;
  width: 100%;
}
@media (max-width: 360px) {
  .explorer {
    --pad: 12px;
  }
  .explorer-search {
    font-size: 14px;
    gap: 7px;
    padding-left: 9px;
  }
  .shortcut-row button {
    font-size: 12px;
    padding: 0 2px;
    gap: 2px;
  }
  .wing-controls button {
    padding: 0 9px;
  }
  .modes button {
    padding: 0 7px;
  }
  .mode-tab .jump {
    min-width: 66px;
  }
  .single-tools {
    padding: 0 4px;
  }
  .single-tools button {
    width: 35px;
    height: 35px;
  }
  .single-tools text {
    font-size: 11px;
  }
  .single-tools .numbers-toggle {
    font-size: 12px;
    padding: 0 9px;
  }
}
@media (max-height: 700px) {
  .identity {
    height: 44px;
  }
  .explorer-search {
    height: 45px;
  }
  .modes {
    margin: 7px 0 3px;
  }
  .stack-note {
    height: 24px;
  }
  .wing-controls {
    height: 44px;
    padding-bottom: 6px;
  }
  .shortcut-row {
    height: 49px;
  }
  .compact .identity {
    display: none;
  }
  .compact .explorer-search {
    height: 40px;
    margin-top: 5px;
  }
  .compact .floor-summary:not(.study-floor) {
    display: none;
  }
  .compact .single-tools {
    height: 42px;
  }
  .expanded-title {
    height: 46px;
  }
}
.floor-instructions,
.stack-instructions > view {
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  color: var(--ink-secondary);
  gap: 4px;
}
.floor-instructions {
  min-height: 24px;
}
.stack-note.stack-instructions {
  height: 42px;
  flex-direction: column;
  gap: 0;
}
.stack-instructions > text {
  font-size: 11px;
  color: var(--ink-muted);
}
@media (max-height: 700px) {
  .stack-note.stack-instructions {
    height: 36px;
  }
  .floor-instructions {
    min-height: 20px;
  }
}
/* #ifdef MP-WEIXIN */
.model-space {
  overflow: visible;
}
.model-space.covered {
  visibility: hidden;
}
.map-extras {
  left: 10px;
  right: 10px;
  bottom: -43px;
  flex-direction: row;
  justify-content: space-between;
  pointer-events: none;
}
.map-extras button.circle {
  width: 38px;
  height: 38px;
  pointer-events: auto;
}
.explorer:not(.focused) .stack-note {
  height: 48px;
  gap: 4px;
}
@media (max-width: 365px) {
  .explorer:not(.focused) .stack-note {
    font-size: 10px;
    gap: 2px;
  }
}
.explorer {
  padding-top: var(--menu-bottom);
}
.explorer:not(.expanded):not(.focused):not(.touring) {
  padding-top: var(--menu-top);
}
.explorer .identity,
.compact .identity {
  display: flex;
  height: 44px;
  margin-right: calc(var(--menu-right) - var(--pad) + 10px);
  margin-bottom: 8px;
  gap: 6px;
  white-space: nowrap;
}
.identity .saved {
  min-width: 36px;
}
@media (max-width: 380px) {
  .identity .saved text {
    display: none;
  }
  .identity .brand {
    width: 26px;
    height: 26px;
  }
  .identity .wordmark {
    font-size: 20px;
  }
  .where:before {
    margin: 0 4px;
  }
}
/* #endif */
</style>
