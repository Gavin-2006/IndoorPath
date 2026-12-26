<template>
  <view
    v-if="allowed"
    @touchstart="recordActivity"
    @tap="recordActivity"
    :style="motionStyle"
    :class="[
      'journey-page',
      {
        'map-is-expanded': mapExpanded,
        'details-open': (timeline || reviewMode) && !guided && !mapExpanded,
        'route-unavailable': blockedPreview,
      },
    ]"
  >
    <view v-if="blockedPreview" class="blocked-preview">
      <view class="blocked-header">
        <view class="blocked-brand"><text>知楼</text><text>IndoorPath</text></view>
        <text class="blocked-building">{{ buildingLabel }}</text>
      </view>
      <view class="blocked-content">
        <view class="blocked-symbol" aria-hidden="true">!</view>
        <view class="blocked-title">没找到通往目的地的路线</view>
        <view class="blocked-copy">
          请先确认起点和目的地，<br />再看看现场的指路牌。
        </view>
        <button class="primary-button blocked-back" @click="leaveBlockedPreview">
          返回地图
        </button>
      </view>
    </view>
    <view v-if="navigationHint && !mapExpanded && !blockedPreview" class="status-note">{{
      navigationHint
    }}</view>
    <template v-if="route">
      <view v-if="guided && !mapExpanded" class="guide-head">
        <button aria-label="返回完整路线" @click="overview">
          <GuideIcon name="back" />
        </button>
        <text>去{{ destinationLabel }}</text>
        <button @click="endTrip">结束</button>
      </view>
      <view v-else-if="!mapExpanded && !timeline && !reviewMode" class="route-pair">
        <view class="endpoint-card">
          <button :disabled="readOnly" @click="changeOrigin">
            <view class="source-mark" /><text
              >{{ state.startFloor }}F · {{ startPoint.name }}</text
            ><GuideIcon v-if="!readOnly" name="edit" :size="16" color="#69665f" />
          </button>
          <button :disabled="readOnly" @click="openSearch">
            <view class="target-mark" /><text
              >{{ room.floor }}F · {{ destinationLabel }}</text
            ><GuideIcon v-if="!readOnly" name="edit" :size="16" color="#69665f" />
          </button>
        </view>
      </view>
      <view class="journey-map" :class="{ overview: allLevels && !guided }">
        <view class="journey-stage">
          <BuildingAtlas
            ref="map"
            mode="route"
            :route="route"
            :selected="room"
            :focus-floor="allLevels && !guided ? 0 : viewFloor"
            :focus-step="focusedStep?.kind || ''"
            :focus-leg="focusedStep?.legIndex ?? -1"
            :obscured="confirming"
            :position="displayPosition"
            :reduced-motion="interactionPreferences.reducedMotion"
            @choose="inspectRoom"
            @expand="mapExpanded = !mapExpanded"
          />
        </view>
        <view class="map-floor-bar">
          <view class="map-floor-tabs">
            <button
              v-if="!guided"
              :class="{ selected: allLevels }"
              @click="showWholeRoute"
            >
              全程
            </button>
            <picker
              v-if="route.segments.length > 2"
              mode="selector"
              :range="routeFloorLabels"
              :value="routeFloorIndex"
              @change="pickRouteFloor"
            >
              <view
                class="floor-choice"
                :class="{ selected: !allLevels || guided }"
                role="button"
                aria-label="选择路线楼层"
              >
                {{ allLevels && !guided ? "选楼层" : viewFloor + "F" }}
                <GuideIcon name="down" :size="14" />
              </view>
            </picker>
            <template v-else>
              <button
                v-for="segment in route.segments"
                :key="segment.floor"
                :class="{
                  selected: (!allLevels || guided) && segment.floor === viewFloor,
                }"
                @click="showFloor(segment.floor)"
              >
                {{ segment.floor }}F
              </button>
            </template>
          </view>
          <button
            v-if="!allLevels || guided"
            class="locate-me"
            aria-label="回到当前位置"
            @click="readOnly ? map?.reset() : locate()"
          >
            <GuideIcon name="locate" :size="18" />
          </button>
          <button aria-label="切换地图大小" @click="mapExpanded = !mapExpanded">
            <GuideIcon :name="mapExpanded ? 'close' : 'expand'" :size="18" />
          </button>
        </view>
        <view class="journey-map-tools">
          <button aria-label="放大" @click="map?.zoomBy(1.2)">
            <GuideIcon name="plus" />
          </button>
          <button aria-label="缩小" @click="map?.zoomBy(1 / 1.2)">
            <GuideIcon name="minus" />
          </button>
          <button aria-label="重置视角" @click="map?.reset()">
            <GuideIcon name="reset" />
          </button>
        </view>
      </view>
      <view v-if="!mapExpanded" class="journey-body">
        <view v-if="guided && !readOnly" class="step-panel">
          <view class="step-count"
            ><text>第 {{ stepIndex + 1 }} 步</text
            ><text>共 {{ steps.length }} 步 · {{ step.floor }}F</text></view
          >
          <view class="step-track"
            ><view :style="{ width: ((stepIndex + 1) / steps.length) * 100 + '%' }"
          /></view>
          <view :key="step.id" class="instruction-enter">
            <view class="step-heading">
              <view class="step-symbol">
                <GuideIcon :name="step.icon" :size="26" color="#ac4328" />
              </view>
              <view class="step-title">{{ step.title }}</view>
            </view>
            <view class="step-copy"><RouteText :value="step.copy" /></view>
          </view>
          <view v-if="viewFloor !== step.floor" class="view-note"
            >当前显示 {{ viewFloor }}F，这一步在 {{ step.floor }}F。<button
              @click="viewFloor = step.floor"
            >
              回到 {{ step.floor }}F
            </button></view
          >
          <button class="primary-button" @click="advance">{{ step.action }}</button>
          <view class="step-secondary"
            ><button v-if="stepIndex === 0" @click="changeOrigin">更换起点</button>
            <button v-else @click="previousStep">上一步</button
            ><button v-if="tourAvailable" @click="tour">自动漫游</button
            ><button @click="overview">查看全程</button></view
          >
        </view>
        <view v-else-if="outdated && !readOnly" class="overview-panel">
          <view class="journey-note">请重新打开地图，确认目的地后再规划路线。</view>
          <button class="primary-button" @click="endTrip">结束导航</button>
        </view>
        <view v-else class="overview-panel">
          <view v-if="route.crossFloor && !readOnly" class="mode-line">
            <view class="journey-modes">
              <button
                v-for="option in methods"
                :key="option.id"
                :class="{ selected: state.travelMode === option.id }"
                @click="changeMode(option.id)"
              >
                <GuideIcon
                  :name="option.icon"
                  :size="16"
                  :color="state.travelMode === option.id ? '#ac4328' : '#544f48'"
                />{{ option.label }}
              </button>
            </view>
            <text>经{{ transferNames }}</text>
          </view>
          <view v-if="!timeline && !reviewMode" class="journey-note">
            <view class="note-heading">
              <GuideIcon name="route" :size="18" color="#ac4328" />
              <text>{{
                stepIndex
                  ? "接着走 · 第 " + (stepIndex + 1) + " 步"
                  : "全程 " + steps.length + " 步"
              }}</text>
            </view>
            <view class="note-body"><RouteText :value="routeSummary" /></view>
            <view v-if="route.crossFloor && state.travelMode === 'lift'" class="lift-note"
              >电梯是否运行，请看现场提示。</view
            >
          </view>
          <template v-if="!readOnly">
            <view class="plan-actions">
              <button class="primary-button" @click="startGuidance">
                {{ stepIndex ? "继续导航" : "开始导航"
                }}<GuideIcon name="go" color="#fff" :size="18" />
              </button>
              <button v-if="tourAvailable" class="preview-tour" @click="tour">
                <GuideIcon name="cube" :size="18" />自动漫游
              </button>
            </view>
            <view class="access-row">
              <button @click="toggleTimeline" :aria-expanded="timeline">
                {{ timeline ? "收起路线" : "路线详情" }}
              </button>
              <button @click="confirming = true">我到门口了</button>
              <button @click="endTrip">结束导航</button>
            </view>
          </template>
          <template v-else>
            <button class="primary-button" @click="returnToArrival">
              {{ fromHistory ? "返回导航记录" : "返回到达记录" }}
            </button>
            <button class="text-action" @click="openSearch">找下一个房间</button>
          </template>
          <view v-if="timeline || reviewMode" class="detail-head">
            <text>全程 {{ steps.length }} 步</text><text>点步骤看对应路线</text>
          </view>
          <RouteTimeline
            v-if="timeline || reviewMode"
            :route="route"
            :start-floor="state.startFloor"
            :start-name="startPoint.name"
            :active-index="previewIndex"
            :editable="!readOnly"
            @view-floor="showFloor"
            @change-start="changeOrigin"
            @change-destination="openSearch"
          />
        </view>
      </view>
    </template>
    <view v-else-if="!readOnly && state.recovery" class="trip-review">
      <view class="review-heading"
        ><GuideIcon name="route" color="#ac4328" />继续上次的导航</view
      >
      <view class="review-title">{{ reviewInfo.title }}</view>
      <view class="review-copy">{{
        state.recovery.notes.join(" ") || reviewInfo.reason
      }}</view>
      <view class="review-ticket">
        <text>上次的目的地</text><view>{{ state.recovery.previous }}</view>
        <template v-if="state.recovery.room">
          <text>{{ state.recovery.kind === "moved" ? "新位置" : "最新信息" }}</text>
          <view
            >{{ state.recovery.room.floor }}F · {{ state.recovery.room.code }}
            {{ roomLabel(state.recovery.room) }}</view
          >
        </template>
      </view>
      <view class="review-copy" v-if="currentPosition"
        >上次位置 · {{ currentPosition.floor }}F · {{ currentPosition.name }}</view
      >
      <button class="primary-button" @click="acceptChange">
        {{ reviewInfo.action }}
      </button>
      <button
        v-if="state.recovery.room"
        class="secondary-button"
        @click="selectNewDestination"
      >
        换一个目的地
      </button>
      <button class="text-action" @click="dismissTrip">结束上次导航</button>
    </view>
    <view v-else-if="!blockedPreview" class="no-route-panel">
      <view class="unavailable-symbol"><AppIcon name="layers" :size="32" /></view>
      <view class="step-title">{{
        reviewMode
          ? "找不到这条路线了"
          : !state.destinationConfirmed
            ? "你想去哪里？"
            : startPoint
              ? state.travelMode === "lift"
                ? "目前没有可用的电梯路线"
                : "暂时找不到路线"
              : "请确认当前位置"
      }}</view>
      <view v-if="!reviewMode && state.destinationConfirmed" class="step-copy">{{
        startPoint
          ? "目的地已保留，换个起点试试。"
          : "在地图上选你附近的房间、楼梯或电梯。"
      }}</view>
      <view v-if="room && state.destinationConfirmed" class="preserved-destination"
        ><text>目的地</text
        ><text>{{ room.floor }}F · {{ room.code }} {{ roomLabel(room) }}</text></view
      >
      <button
        v-if="alternateTravelMode"
        class="primary-button"
        @click="changeMode(alternateTravelMode)"
      >
        {{ alternateTravelMode === "lift" ? "改乘电梯" : "改走楼梯" }}
      </button>
      <button
        v-if="!reviewMode && state.destinationConfirmed"
        class="secondary-button"
        @click="changeOrigin"
      >
        确认当前位置
      </button>
      <button class="text-action" @click="openSearch">选择目的地</button>
    </view>
    <ArrivalConfirm
      v-if="confirming && route && !readOnly && (guided || !outdated)"
      :room="room"
      :busy="saving"
      @close="confirming = false"
      @confirm="confirmArrival"
    />
  </view>
</template>
<script setup>
import { roomLabel } from "../../services/roomLabel.js";
import { usePageAccess } from "../../services/pageAccess.js";
import { isMember, recordActivity } from "../../services/account.js";
const allowed = usePageAccess();
import { destinationFor, buildingLabel } from "../../data/building.js";

import { interactionHaptic, useInteraction } from "../../services/interaction.js";
const { interactionPreferences, motionStyle } = useInteraction();
import { ref, computed, nextTick, watch } from "vue";
import {
  canStartNavigation,
  mapOutdated,
  remainingBlocked,
  syncPassages,
  passageHint,
  status as passageStatus,
} from "../../services/passages.js";
import { apiRoot } from "../../services/catalogSync.js";
import { onLoad, onShow, onHide, onUnload } from "@dcloudio/uni-app";
import GuideIcon from "../../components/GuideIcon.vue";
import BuildingAtlas from "../../components/BuildingAtlas.vue";
import { confirmNavigationEnd } from "../../services/navigationConfirmation.js";

import RouteText from "../../components/RouteText.vue";
import RouteTimeline from "../../components/RouteTimeline.vue";
import ArrivalConfirm from "../../components/ArrivalConfirm.vue";
import AppIcon from "../../components/AppIcon.vue";
import { getFloor } from "../../data/building.js";
import { getOrigin } from "../../services/navigationOrigin.js";
import { canWalkRoute } from "../../services/mapMotion.js";
import { readSession, saveSession } from "../../services/session.js";
import {
  journeyRoute,
  journeyKey,
  manualSteps,
  overviewDirections,
  readManualProgress,
  saveManualProgress,
  completeJourney,
  readCompletedJourney,
} from "../../services/navigationJourney.js";
const state = ref(readSession()),
  reviewMode = ref(false),
  fromHistory = ref(false),
  blockedPreview = ref(false),
  guided = ref(false),
  stepIndex = ref(0),
  viewFloor = ref(state.value.startFloor),
  map = ref(null),
  mapExpanded = ref(false),
  confirming = ref(false),
  saving = ref(false);
const readOnly = computed(() => reviewMode.value || blockedPreview.value);
const outdated = computed(mapOutdated);
const pinned = ref(null);
const route = computed(() =>
  blockedPreview.value
    ? null
    : (guided.value && pinned.value) || journeyRoute(state.value),
);
const transferNames = computed(() =>
  [...new Set((route.value?.transitions || []).map((v) => v.name))].join("、"),
);
const navigationHint = computed(() => passageHint(readOnly.value ? null : route.value));
const tourAvailable = computed(
  () =>
    !readOnly.value &&
    !outdated.value &&
    state.value.destinationConfirmed &&
    canWalkRoute(route.value),
);
const reviewInfo = computed(() => {
  const kind = state.value.recovery?.kind;
  const [title, reason, action] =
    {
      updated: ["房间信息有更新", "位置没变，可继续原路线。", "继续导航"],
      moved: ["目的地已搬迁", "请核对新位置，确认后重新规划路线。", "确认并查看路线"],
      deleted: ["上次的目的地已删除", "请选择新的目的地。", "换个目的地"],
      check: ["上次要去的是哪间房？", "请在房间目录里核对。", "打开房间目录"],
      origin: ["请重新选起点", "上次的起点找不到了，目的地没变。", "选择起点"],
      route: ["路线有变化", "请从当前位置重新规划路线。", "重新规划路线"],
    }[kind] || [];
  return { title, reason, action };
});
function selectNewDestination() {
  uni.navigateTo({ url: "/pages/search/search?entry=directory" });
}
function dismissTrip() {
  uni.showModal({
    title: "结束上次导航？",
    content: "结束后保留已确认的位置。",
    confirmText: "结束导航",
    success({ confirm }) {
      if (!confirm) return;
      if (
        !saveSession({
          destinationConfirmed: false,
          startId: "",
          pendingDestination: null,
        })
      )
        return;
      uni.reLaunch({ url: "/pages/index/index" });
    },
  });
}
function acceptChange() {
  const { kind, room } = state.value.recovery;
  if (!room) return selectNewDestination();
  const keep = kind === "updated",
    here = state.value.position;
  if (!keep && (!here || kind === "origin")) {
    return uni.navigateTo({
      url:
        "/pages/location/location?destinationFloor=" +
        room.floor +
        "&destinationId=" +
        encodeURIComponent(room.id),
    });
  }
  const next = {
    ...state.value,
    floor: room.floor,
    roomId: room.id,
    destinationConfirmed: true,
  };
  if (!keep) {
    next.startFloor = here.floor;
    next.startId = here.id;
  }
  const progress = keep ? readManualProgress(next, journeyKey(state.value)) : 0;
  const saved = saveSession(next);
  if (!saved) return;
  state.value = saved;
  stepIndex.value = progress;
  saveManualProgress(state.value, progress);
  viewFloor.value = state.value.startFloor;
  allLevels.value = true;
  if (keep && route.value) startGuidance();
}
const alternateTravelMode = computed(() => {
  const session = state.value;
  if (readOnly.value || route.value || session.startFloor === session.floor) return null;
  const travelMode = session.travelMode === "stairs" ? "lift" : "stairs";
  return journeyRoute({ ...session, travelMode }) ? travelMode : null;
});
const room = computed(() =>
  destinationFor(getFloor(state.value.floor), state.value.roomId),
);
const destinationLabel = computed(() => {
  const item = room.value;
  if (!item) return "";
  if (item.id.startsWith("wc-")) return item.zoneName + item.name;
  return item.name === item.code ? item.code : item.code + " " + roomLabel(item);
});
const startPoint = computed(() =>
  getOrigin(getFloor(state.value.startFloor), state.value.startId),
);
const steps = computed(() => manualSteps(route.value));
const step = computed(() => steps.value[stepIndex.value] || steps.value[0]);
const currentPosition = computed(() => {
  const position = reviewMode.value ? null : state.value.position;
  return (
    position && {
      ...getOrigin(getFloor(position.floor), position.id),
      floor: position.floor,
    }
  );
});
const displayPosition = computed(() =>
  currentPosition.value?.floor === viewFloor.value ? currentPosition.value : null,
);
const allLevels = ref(true),
  timeline = ref(false);
const previewIndex = ref(-1);
const focusedStep = computed(() => {
  const current = guided.value ? step.value : steps.value[previewIndex.value];
  return current?.floor === viewFloor.value ? current : null;
});
const routeSummary = computed(() => overviewDirections(steps.value, stepIndex.value));
const methods = [
  { id: "stairs", label: "走楼梯", icon: "stairs" },
  { id: "lift", label: "乘电梯", icon: "lift" },
];
function toggleTimeline() {
  timeline.value = !timeline.value;
  if (!timeline.value) showWholeRoute();
}
function showWholeRoute() {
  previewIndex.value = -1;
  allLevels.value = true;
}
const routeFloorLabels = computed(
  () => route.value?.segments.map((s) => s.floor + "F") ?? [],
);
const routeFloorIndex = computed(() =>
  Math.max(0, routeFloorLabels.value.indexOf(viewFloor.value + "F")),
);
function pickRouteFloor(e) {
  const floor = route.value?.segments[Number(e.detail.value)]?.floor;
  if (floor) showFloor(floor);
}
function showFloor(n, preview = -1) {
  previewIndex.value = preview;
  viewFloor.value = n;
  allLevels.value = false;
}
async function tour() {
  if (!tourAvailable.value) return;
  const id = ++checkId;
  if (apiRoot()) await syncPassages();
  if (id !== checkId || !canStartNavigation() || !tourAvailable.value) return;
  const floor = guided.value
    ? step.value.floor
    : allLevels.value
      ? state.value.startFloor
      : viewFloor.value;
  const leg = guided.value ? step.value.legIndex : 0;
  uni.navigateTo({
    url: "/pages/index/index?roam=1&viewFloor=" + floor + "&leg=" + leg,
  });
}
function endTrip() {
  if (readOnly.value) return;
  confirmNavigationEnd(room.value, () => {
    if (
      !saveSession({ destinationConfirmed: false, pendingDestination: null, startId: "" })
    )
      return;
    uni.reLaunch({ url: "/pages/index/index" });
  });
}
function inspectRoom(item) {
  if (!readOnly.value && item.room) openRoom(item.room, item.floor);
}
function openRoom(id, floor = viewFloor.value) {
  uni.navigateTo({
    url: `/pages/room/room?floor=${floor}&id=${encodeURIComponent(id)}&from=route`,
  });
}
onLoad((options) => {
  if (process.env.NODE_ENV === "development" && options?.demo === "blocked") {
    blockedPreview.value = true;
    return;
  }
  reviewMode.value = options?.review === "1";
  if (reviewMode.value) {
    fromHistory.value = isMember.value && typeof options?.history === "string";
    const saved = readCompletedJourney(options?.history);
    if (saved) state.value = { ...saved, destinationConfirmed: true };
    else state.value = { ...state.value, destinationConfirmed: false };
  }
  stepIndex.value = readManualProgress(state.value);
  viewFloor.value = state.value.startFloor;
  if (!reviewMode.value && route.value) {
    if (options?.view === "steps") startGuidance();
    if (options?.view === "arrival") confirming.value = true;
  }
});
let timer = null,
  checkId = 0;
function stopChecks() {
  checkId++;
  clearInterval(timer);
  timer = null;
}
onUnload(stopChecks);
onShow(() => {
  if (!readOnly.value) refreshRoute();
  if (apiRoot()) {
    void syncPassages();
    clearInterval(timer);
    timer = setInterval(() => {
      if (guided.value) void syncPassages();
    }, 30000);
  }
});
onHide(() => {
  stopChecks();
  confirming.value = false;
});
function overview() {
  guided.value = false;
  showWholeRoute();
}
watch(guided, (active) => {
  if (!active) pinned.value = null;
  uni.setNavigationBarTitle?.({ title: active ? "步行导航" : "路线预览" });
});
watch([mapExpanded, guided, timeline], async () => {
  await nextTick();
  map.value?.resize();
});
function refreshRoute() {
  if (readOnly.value) return;
  const previous = journeyKey(state.value);
  const position = state.value.position;
  state.value = readSession();
  if (
    journeyKey(state.value) !== previous ||
    position?.floor !== state.value.position?.floor ||
    position?.id !== state.value.position?.id
  ) {
    pinned.value = null;
    stepIndex.value = 0;
    guided.value = guided.value && !!route.value;
    previewIndex.value = -1;
    viewFloor.value = state.value.startFloor;
    saveManualProgress(state.value, 0);
  } else stepIndex.value = readManualProgress(state.value);
}
watch(
  passageStatus,
  (now, before) => {
    if (
      !now ||
      readOnly.value ||
      !state.value.destinationConfirmed ||
      (now.passageRevision === before?.passageRevision &&
        now.snapshotId === before?.snapshotId)
    )
      return;
    if (!guided.value && !stepIndex.value) return;
    const current = pinned.value || journeyRoute(state.value, before);
    const originalSteps = manualSteps(current);
    const blocked = remainingBlocked(current, originalSteps[stepIndex.value], now);
    // A closure behind us invalidates the saved route from its old origin.
    // Persist the walk from the last confirmed point so resume and arrival
    // validate only the stretch the visitor still has to walk.
    if (!blocked && !remainingBlocked(current, originalSteps[0], now)) return;
    const previous = state.value;
    const position = previous.position;
    const next =
      stepIndex.value > 0 && position
        ? { ...previous, startId: position.id, startFloor: position.floor }
        : previous;
    const updated = journeyRoute(next);
    checkId++;
    const keepWalking =
      !blocked && guided.value && stepIndex.value > 0 && position && updated;
    pinned.value = keepWalking ? updated : null;
    if (!keepWalking) {
      guided.value = false;
      confirming.value = false;
    }
    stepIndex.value = 0;
    previewIndex.value = -1;
    const saved = saveSession({ ...next, destinationConfirmed: true });
    if (!saved) {
      guided.value = confirming.value = false;
      pinned.value = null;
      state.value = next;
      return;
    }
    state.value = saved;
    saveManualProgress(state.value, 0);
    viewFloor.value = state.value.startFloor;
    if (keepWalking) return;
    uni.showToast({
      title: updated ? "通行情况有变化，请确认新路线" : "路线已暂停，请重新确认位置",
      icon: "none",
    });
  },
  { flush: "sync" },
);
async function startGuidance() {
  const id = ++checkId;
  if (apiRoot()) await syncPassages();
  if (id !== checkId || !canStartNavigation()) return;
  if (readOnly.value || !route.value) return;
  pinned.value = journeyRoute(state.value);
  guided.value = true;
  timeline.value = false;
  previewIndex.value = -1;
  viewFloor.value = step.value.floor;
}
function advance() {
  if (readOnly.value || !route.value) return;
  if (step.value.kind === "destination") {
    confirming.value = true;
    return;
  }
  const saved = saveSession({ position: step.value.position });
  if (!saved) return;
  state.value = saved;
  interactionHaptic();
  stepIndex.value++;
  saveManualProgress(state.value, stepIndex.value);
  viewFloor.value = step.value.floor;
}
function previousStep() {
  if (stepIndex.value <= 0) return;
  stepIndex.value--;
  saveManualProgress(state.value, stepIndex.value);
  viewFloor.value = step.value.floor;
}
function changeMode(travelMode) {
  if (readOnly.value || travelMode === state.value.travelMode) return;
  const saved = saveSession({ travelMode });
  if (!saved) return;
  state.value = saved;
  stepIndex.value = 0;
  guided.value = false;
  showWholeRoute();
  viewFloor.value = state.value.startFloor;
  saveManualProgress(state.value, 0);
}
function changeOrigin() {
  uni.navigateTo({ url: "/pages/location/location" });
}
function leaveBlockedPreview() {
  uni.navigateBack({ fail: () => uni.redirectTo({ url: "/pages/building/building" }) });
}
async function locate() {
  if (!currentPosition.value) return changeOrigin();
  previewIndex.value = -1;
  viewFloor.value = currentPosition.value.floor;
  await nextTick();
  map.value?.focusPosition();
}
function openSearch() {
  uni.navigateTo({ url: "/pages/search/search" });
}
function returnToArrival() {
  const url = fromHistory.value ? "/pages/profile/profile" : "/pages/arrival/arrival";
  uni.navigateBack({ fail: () => uni.redirectTo({ url }) });
}
function confirmArrival() {
  if (saving.value || readOnly.value || !route.value) return;
  if (!guided.value && !canStartNavigation()) return;
  saving.value = true;
  try {
    const completed = completeJourney(state.value);
    if (completed === false) return;
    if (!completed) {
      confirming.value = false;
      refreshRoute();
      uni.showToast({ title: "路线有变化，请再确认一下", icon: "none" });
      return;
    }
    confirming.value = false;
    interactionHaptic();
    uni.redirectTo({ url: "/pages/arrival/arrival" });
  } catch {
    uni.showToast({ title: "没能保存路线，请重试", icon: "none" });
  } finally {
    saving.value = false;
  }
}
</script>
<style scoped>
.status-note {
  font-size: 12px;
  color: #864520;
  background: #fff5e8;
  padding: 6px 12px;
  text-align: center;
}
.trip-review {
  padding: 24px 20px;
  overflow: auto;
  min-height: 0;
  background: #fff;
  flex: 1;
}
.review-heading {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 600;
  color: #a33e26;
}
.review-title {
  font-size: 23px;
  font-weight: 680;
  margin: 25px 0 10px;
}
.review-copy,
.review-ticket > text {
  font-size: 14px;
  color: var(--ink-muted);
  line-height: 1.7;
  margin-bottom: 18px;
}
.review-ticket {
  padding: 8px 16px 16px;
  background: #f6f4ee;
  border-radius: 17px;
  margin-bottom: 18px;
  line-height: 1.55;
  font-weight: 620;
}
.review-ticket > text {
  display: block;
  margin: 7px 0 4px;
  font-weight: 450;
}
.trip-review button {
  width: 100%;
  margin: 10px 0;
  min-height: 46px;
}
.route-unavailable {
  background: var(--canvas);
}
.blocked-preview {
  padding: 0 22px;
}
.blocked-header {
  min-height: 64px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  border-bottom: 1px solid var(--line);
}
.blocked-brand {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-size: 20px;
  font-weight: 700;
}
.blocked-brand text:last-child {
  font-size: 12px;
  font-weight: 500;
  color: var(--ink-muted);
}
.blocked-building {
  padding: 5px 10px;
  border-radius: 999px;
  background: var(--surface-raised);
  color: var(--ink-muted);
  font-size: 12px;
}
.blocked-content {
  padding: 0 14px;
  margin: 0 auto;
  padding-top: clamp(64px, 17vh, 152px);
  max-width: 360px;
  text-align: center;
}
.blocked-symbol {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 58px;
  height: 58px;
  border-radius: 50%;
  margin: 0 auto 16px;
  color: var(--ink-muted);
  background: var(--accent-soft);
  font-size: 29px;
  line-height: 1;
}
.blocked-title {
  font-size: 19px;
  line-height: 1.5;
  font-weight: 700;
}
.blocked-copy {
  margin: 10px 0 22px;
  color: var(--ink-muted);
  font-size: 14px;
  line-height: 1.8;
}
.blocked-back {
  min-height: 48px;
  border-radius: 15px;
  background: var(--accent);
  font-size: 16px;
}
.instruction-enter {
  animation: ip-content-enter var(--motion-enter, 240ms) var(--motion-ease) both;
}
.journey-page {
  max-width: var(--content-width);
  margin: 0 auto;
  min-height: calc(100vh - var(--window-top, 0px));
  min-height: calc(100dvh - var(--window-top, 0px));
  display: flex;
  flex-direction: column;
  background: var(--map-bg);
}
.guide-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 15px;
  background: white;
  gap: 8px;
}
.guide-head text {
  font-size: 18px;
  font-weight: 650;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.guide-head button {
  min-width: 44px;
  min-height: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 15px;
}
.guide-head button:last-child {
  color: var(--accent);
}
.route-pair {
  background: white;
  padding: 12px 19px 14px;
  border-radius: 0 0 24px 24px;
  box-shadow: 0 3px 14px #362a2206;
}
.endpoint-card {
  background: #f7f6f3;
  border-radius: 16px;
  padding: 0 14px;
  position: relative;
}
.endpoint-card:before {
  content: "";
  position: absolute;
  top: 26px;
  bottom: 26px;
  left: 19px;
  border-left: 1px dashed #a9a69f;
}
.endpoint-card button,
.plan-actions,
.plan-actions button,
.step-count,
.step-secondary,
.access-row,
.mode-line,
.journey-modes,
.journey-modes button,
.map-floor-bar,
.map-floor-bar button,
.map-floor-tabs,
.journey-map-tools button {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.endpoint-card button {
  width: 100%;
  min-height: 48px;
  text-align: left;
  font-size: 16px;
  font-weight: 530;
  gap: 13px;
  background: transparent;
  color: var(--ink);
}
.endpoint-card button > text {
  flex: 1;
  padding: 8px 0;
}
.endpoint-card button + button {
  border-top: 1px solid #e5e1db;
}
.source-mark,
.target-mark {
  width: 12px;
  height: 12px;
  border: 3px solid var(--position);
  background: #fff;
  border-radius: 50%;
}
.target-mark {
  border-color: var(--accent);
  border-radius: 3px;
}
.journey-map {
  min-height: 280px;
  flex: 1;
  position: relative;
  background: radial-gradient(#e3e0da 0.65px, transparent 0.8px) 0 0/17px 17px;
}
.journey-stage {
  position: absolute;
  inset: 58px 0 0;
}
.overview .journey-stage {
  top: 56px;
}
.map-floor-bar {
  position: absolute;
  top: 12px;
  left: 16px;
  right: 16px;
  gap: 7px;
}
.map-floor-tabs,
.map-floor-bar > button,
.journey-map-tools {
  background: white;
  border-radius: 13px;
  box-shadow: 0 2px 12px #32291c0f;
  border: 1px solid #eee9e2;
}
.map-floor-tabs {
  padding: 3px;
  gap: 3px;
  margin-right: auto;
  min-width: 0;
  overflow-x: auto;
  scrollbar-width: none;
}
.map-floor-tabs button {
  flex-shrink: 0;
}
.floor-choice {
  min-width: 70px;
  min-height: 36px;
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 4px;
  color: var(--ink-muted);
  font-size: 14px;
  font-weight: 600;
  white-space: nowrap;
  border-radius: 10px;
  cursor: pointer;
}
.map-floor-bar button,
.journey-map-tools button {
  justify-content: center;
  min-width: 43px;
  min-height: 40px;
  font-size: 14px;
  font-weight: 600;
  border-radius: 10px;
}
.map-floor-tabs button {
  min-height: 36px;
  min-width: 48px;
  color: var(--ink-muted);
}
.map-floor-tabs .selected {
  background: var(--accent-soft);
  color: var(--accent);
}
.journey-map-tools {
  position: absolute;
  right: 14px;
  bottom: 20px;
}
.journey-map-tools button + button {
  border-top: 1px solid var(--line);
  border-radius: 0;
}
.journey-body {
  background: #fff;
  border-radius: 24px 24px 0 0;
  padding: 18px 19px calc(6px + env(safe-area-inset-bottom));
  box-shadow: 0 -4px 20px #352b2408;
}
.details-open .journey-map {
  min-height: 208px;
}
.details-open .journey-body {
  max-height: 58vh;
  overflow-y: auto;
  overscroll-behavior: contain;
}
.detail-head,
.note-heading,
.step-heading {
  display: flex;
  align-items: center;
  gap: 8px;
}
.detail-head {
  margin-top: 6px;
  padding-top: 12px;
  border-top: 1px solid var(--line);
  font-size: 12px;
  color: var(--ink-muted);
  justify-content: space-between;
}
.detail-head text:first-child,
.note-heading {
  color: var(--accent);
  font-size: 14px;
  font-weight: 600;
}
.note-body {
  margin-top: 6px;
  font-size: 15px;
  color: var(--ink);
}
.lift-note {
  margin-top: 4px;
}
.step-symbol {
  display: flex;
  flex: 0 0 40px;
  height: 40px;
  justify-content: center;
  align-items: center;
  background: var(--accent-soft);
  border-radius: 12px;
}
.mode-line {
  margin-bottom: 10px;
  font-size: 13px;
  color: var(--ink-muted);
}
.journey-modes {
  background: #eeedea;
  padding: 3px;
  gap: 2px;
  border-radius: 13px;
  flex: none;
}
.journey-modes button {
  font-size: 14px;
  padding: 0 10px;
  height: 38px;
  border-radius: 10px;
  gap: 5px;
  font-weight: 600;
}
.journey-modes .selected {
  background: white;
  color: var(--accent);
  box-shadow: 0 1px 6px #332a220f;
}
.plan-actions button {
  font-weight: 650;
  font-size: 16px;
  height: 52px;
  justify-content: center;
}
.plan-actions .primary-button {
  flex: 1;
}
.preview-tour {
  background: var(--surface-raised);
  border-radius: 13px;
  min-width: 106px;
  white-space: nowrap;
  padding: 0 8px;
}
.step-secondary button,
.view-note button,
.access-row button {
  display: flex;
  align-items: center;
}
.access-row button {
  color: var(--ink-muted);
  font-size: 13px;
  min-height: 44px;
}
.step-count {
  font-size: 14px;
  font-weight: 550;
  color: var(--ink-muted);
}
.step-track {
  margin: 8px 0 12px;
  height: 4px;
  border-radius: 4px;
  background: var(--surface-raised);
  overflow: hidden;
}
.step-track view {
  background: var(--accent);
  height: 100%;
  border-radius: 8rpx;
  transition: width var(--motion-enter, 240ms) var(--motion-ease);
}
.step-title {
  font-size: 22px;
  font-weight: 600;
  line-height: 1.45;
}
.step-copy {
  font-size: 16px;
  color: var(--ink-secondary);
  line-height: 1.65;
  margin: 6px 0 14px;
}
.step-secondary {
  margin-top: 18rpx;
}
.step-secondary button {
  justify-content: center;
  font-size: 14px;
  min-height: 44px;
  padding: 6px 8px;
  color: var(--ink-muted);
}
.step-secondary button[disabled] {
  background: none;
  color: var(--ink-disabled);
}
.view-note,
.journey-note {
  color: var(--ink-muted);
  font-size: 13px;
  line-height: 1.6;
  margin: 0 0 14px;
}
.view-note button {
  min-height: 44px;
  color: var(--accent);
  text-align: left;
  margin-top: 6rpx;
}
.text-action {
  width: 100%;
  min-height: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--accent);
  font-size: 14px;
  margin-top: 8rpx;
}
.button-arrow {
  margin-left: 18rpx;
}
.no-route-panel {
  padding: 22px 18px;
  text-align: center;
}
.unavailable-symbol {
  width: 112rpx;
  height: 112rpx;
  background: var(--accent-soft);
  border-radius: 32rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--ink-muted);
  margin: 0 auto 32rpx;
}
.preserved-destination {
  display: flex;
  flex-direction: column;
  gap: 12rpx;
  padding: 24rpx;
  border-radius: 18rpx;
  background: var(--surface-subtle);
  margin: 24rpx 0;
  font-size: 14px;
  overflow-wrap: break-word;
  overflow-wrap: anywhere;
}
.preserved-destination text:first-child {
  color: var(--ink-muted);
  font-size: 13px;
}
@media (max-height: 700px) {
  .journey-map {
    min-height: 245px;
  }
  .route-pair {
    padding: 5px 14px 8px;
  }
  .endpoint-card button {
    min-height: 40px;
    font-size: 14px;
  }
  .journey-body {
    padding: 10px 14px calc(3px + env(safe-area-inset-bottom));
  }
  .journey-note {
    margin: 6px 0;
  }
  .plan-actions button {
    height: 46px;
  }
}
@media (max-width: 350px) {
  .journey-modes button {
    padding: 0 5px;
  }
  .mode-line {
    font-size: 12px;
  }
  .plan-actions .preview-tour {
    min-width: 98px;
    font-size: 15px;
    gap: 5px;
  }
  .access-row button {
    font-size: 12px;
  }
}
/* #ifdef MP-WEIXIN */
.journey-map-tools {
  display: flex;
  top: 12px;
  bottom: auto;
  right: 12px;
}
.journey-map-tools button + button {
  border-top: 0;
  border-left: 1px solid var(--line);
}
.journey-map-tools button,
.map-floor-bar button {
  min-width: 38px;
}
.map-floor-bar {
  left: 12px;
  right: 136px;
  gap: 5px;
}
.map-floor-tabs button {
  min-width: 42px;
}
@media (max-width: 335px) {
  .map-floor-bar {
    left: 6px;
    right: 116px;
    gap: 3px;
  }
  .journey-map-tools {
    right: 6px;
  }
  .journey-map-tools button,
  .map-floor-bar button {
    min-width: 34px;
  }
}
/* #endif */
</style>
