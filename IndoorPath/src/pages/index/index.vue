<template>
  <ExplorerHome
    v-if="allowed && (!route || !touring)"
    :active="pageActive"
    :position="currentPosition"
    :trip="route"
    :recovery="session.recovery"
    :initial-floor="requestedFloor"
    :walk-zone="walkZone"
    @resume="openRouteGuide('steps')"
    @end="endNavigation"
  />
  <view
    v-else-if="allowed"
    @touchstart="recordActivity"
    @tap="recordActivity"
    :style="motionStyle"
    @mousemove="sheetMove"
    @mouseup="sheetEnd"
    @mouseleave="sheetCancel"
    :class="[
      'home',
      {
        'route-open': expanded,
        'map-expanded': mapExpanded,
        'has-cross-floor': crossFloor,
        navigating: !!route,
        roaming: !!mapRoute,
        'sheet-collapsed': !!route && sheetLevel === 0,
        'sheet-dragging': sheetDragging,
      },
    ]"
  >
    <view class="home-header">
      <view class="tour-title"
        ><button @click="leaveTour"><AppIcon name="close" :size="17" />返回路线</button
        ><text>{{ visibleFloorLabel }} · {{ manualTour ? "手动" : "自动" }}漫游</text
        ><button @click="endNavigation">结束导航</button></view
      >
    </view>
    <view class="map-area">
      <view class="scene"
        ><BuildingMap
          :floor="building.floor"
          ref="map"
          :walk-origin="walkOrigin"
          :manual-landing="!!manualLanding"
          @arrival="walkToFloor"
          @cabin-floor="cabinFloor = $event"
          @rejoin="switchFloor(manualLanding.returnFloor)"
          :expanded="mapExpanded"
          :active="pageActive"
          :reduced-motion="interactionPreferences.reducedMotion"
          :selected="
            inspectedRoom?.floor === building.floor
              ? inspectedRoom.id
              : session.destinationConfirmed && building.floor === selectedRoom.floor
                ? selectedRoom.id
                : ''
          "
          :route="mapRoute"
          :roam="session.destinationConfirmed && !!mapRoute"
          :auto-play="session.destinationConfirmed && !!mapRoute"
          :initial-leg="initialLeg"
          :next-floor="nextTourFloor"
          :same-stair="sameStair"
          camera-sync
          @next-floor="switchFloor"
          @closed="touring = false"
          @manual="manualTour = $event"
          :position="displayPosition"
          @select="selectRoom"
          @preview="onRoomPreview"
          @direction="simulationLeg = $event"
          @toggle-expand="toggleMap"
      /></view>
      <view v-if="mapExpanded" class="map-navigation-status map-glass">
        <text>去 {{ selectedRoom.code }} · {{ visibleFloorLabel }}</text>
      </view>
      <view class="map-side">
        <button class="size-toggle" aria-label="切换漫游画面大小" @click="toggleMap">
          <GuideIcon :name="mapExpanded ? 'close' : 'expand'" :size="19" />
        </button>
        <view
          v-if="crossFloor"
          class="floor-switch map-glass"
          :class="{ 'first-floor': building.floor === 1 }"
        >
          <button
            v-for="option in reversedFloors"
            :key="option.floor"
            :class="{ current: (cabinFloor || building.floor) === option.floor }"
            @click="switchFloor(option.floor)"
          >
            {{ option.label }}
          </button>
        </view>
      </view>
      <button
        v-if="route"
        class="reset-button"
        :class="{ located: currentPosition }"
        :aria-label="currentPosition ? '回到当前位置' : '回到主入口'"
        @click="locate"
      >
        <AppIcon name="target" :size="19" />
      </button>
      <view
        v-if="mapExpanded && inspectedRoom && inspectionPhase === 'details'"
        class="expanded-room-details"
      >
        <RoomDetails
          :room="inspectedRoom"
          information-only
          dismissible
          @close="closeInspection"
        />
      </view>
    </view>

    <view class="route-sheet" :style="sheetStyle">
      <view
        v-if="route"
        class="sheet-drag-area"
        @touchstart.stop="sheetStart"
        @touchmove.stop.prevent="sheetMove"
        @touchend.stop="sheetEnd"
        @touchcancel.stop="sheetCancel"
        @mousedown.stop="sheetStart"
        @mousemove.stop.prevent="sheetMove"
        @mouseup.stop="sheetEnd"
      >
        <view class="sheet-handle" />
        <button class="sheet-toggle" :aria-expanded="expanded" @click="toggleSheet">
          <view
            ><text>去 {{ selectedRoom.code }}</text
            ><text>{{ selectedRoom.floor }}F · {{ selectedRoom.name }}</text></view
          >
          <text>{{
            expanded ? "下滑收起⌄" : sheetLevel === 1 ? "上滑看全程⌃" : "上滑看路线⌃"
          }}</text>
        </button>
      </view>

      <view v-if="route && sheetLevel === 1" class="sheet-summary-actions">
        <view class="sheet-next">{{ nextInstruction }}</view>
        <view class="row"
          ><button class="primary-button" @click="openRouteGuide('steps')">
            <text>开始导航</text></button
          ><button class="secondary-button" @click="openLocation">
            <text>更新位置</text>
          </button></view
        >
      </view>
      <view v-if="route && expanded" class="navigation-controls"
        ><text>去 {{ selectedRoom.code }}</text
        ><view class="route-control-actions"
          ><button @click="openRouteGuide">完整路线</button
          ><button @click="endNavigation">结束导航</button></view
        ></view
      >
      <scroll-view
        class="route-content"
        scroll-y
        :show-scrollbar="false"
        v-show="!route || expanded"
      >
        <RoomDetails
          v-if="inspectedRoom && !mapExpanded"
          :room="inspectedRoom"
          @close="closeInspection"
          @navigate="navigateToRoom"
          @start="chooseRoomStart"
        />
        <view v-else>
          <view class="location-strip"
            ><view class="position-status"
              ><view class="status-dot" :class="{ confirmed: currentPosition }" /><text>{{
                currentPosition
                  ? `${currentPosition.floor}F · ${currentPosition.name}`
                  : "还没确认位置"
              }}</text></view
            ><view class="sheet-side"
              ><button @click="openLocation">
                <text>{{ currentPosition ? "更新位置" : "确认位置" }}</text
                ><AppIcon name="chevron" :size="14" /></button></view
          ></view>
          <view v-if="route || crossFloor" class="cross-floor-panel">
            <view v-if="crossFloor" class="travel-modes">
              <text>{{ session.startFloor }}F → {{ selectedRoom.floor }}F</text>
              <button
                :class="{ active: session.travelMode === 'stairs' }"
                @click="setTravelMode('stairs')"
              >
                走楼梯
              </button>
              <button
                :class="{ active: session.travelMode === 'lift' }"
                @click="setTravelMode('lift')"
              >
                乘电梯
              </button>
            </view>
            <RouteTimeline
              v-if="route"
              :route="route"
              :start-floor="session.startFloor"
              :start-name="startPoint.name"
              :active-index="simulationIndex"
              @view-floor="previewDirection"
              @change-start="openLocation"
              @change-destination="openSearch"
            />
          </view>
          <view
            v-if="session.destinationConfirmed && startPoint && !route"
            class="unavailable-route"
          >
            暂时找不到去 {{ selectedRoom.code }} 的路线。{{
              crossFloor ? "试试改走楼梯或改乘电梯。" : "换个起点或目的地试试。"
            }}
            <button v-if="crossFloor" @click="openSearch">换个目的地</button>
          </view>
          <view
            v-if="!route && !crossFloor && session.destinationConfirmed"
            class="destination-row"
            ><view class="room-badge"
              >{{ selectedRoom.zone === "west" ? "西" : "东"
              }}<text>{{ selectedRoom.floor }}F</text></view
            ><view class="destination-info"
              ><view class="room-title"
                >{{ selectedRoom.code
                }}<text v-if="selectedRoom.name !== selectedRoom.code">{{
                  roomLabel(selectedRoom)
                }}</text></view
              ><view class="room-meta"
                >{{ selectedRoom.zoneName }} · {{ selectedRoom.floor }}F
                <text class="meta-dot">·</text>
                {{
                  route
                    ? route.crossFloor
                      ? `从 ${session.startFloor}F 出发`
                      : route.crossZone
                        ? "经过中央门厅"
                        : "前往" + selectedRoom.zoneName
                    : "点开房间，选「去这里」"
                }}</view
              ></view
            ><view class="sheet-side"
              ><button
                class="change-room"
                aria-label="搜索其他目的地"
                @click="openSearch"
              >
                <AppIcon name="search" :size="18" /></button></view
          ></view>

          <button v-if="route" class="arrival-entry" @click="openRouteGuide('arrival')">
            <text>我到门口了</text><AppIcon name="arrow" :size="16" />
          </button>
        </view>
      </scroll-view>
      <view
        v-if="
          session.destinationConfirmed &&
          (route || !startPoint) &&
          (!inspectedRoom || mapExpanded) &&
          (!route || expanded)
        "
        class="action-row"
        ><button class="primary-button start-button" @click="primaryAction">
          <AppIcon name="arrow" :size="20" color="#ffffff" /><text>{{
            route ? "查看完整路线" : "选好起点看路线"
          }}</text>
        </button></view
      >
    </view>
    <BottomNav />
  </view>
</template>
<script setup>
import { roomLabel } from "../../services/roomLabel.js";
import { usePageAccess } from "../../services/pageAccess.js";
import { recordActivity } from "../../services/account.js";
const allowed = usePageAccess();
import { syncRoam } from "../../services/roamConfig.js";
import { canStartNavigation, syncPassages } from "../../services/passages.js";
import { apiRoot } from "../../services/catalogSync.js";
import { destinationFor } from "../../data/building.js";

import { useInteraction } from "../../services/interaction.js";
const { interactionPreferences, motionStyle } = useInteraction();
import { ref, computed, watch, nextTick, onBeforeUnmount } from "vue";
import { onLoad, onShow, onHide, onReady, onUnload } from "@dcloudio/uni-app";
import RouteTimeline from "../../components/RouteTimeline.vue";
import RoomDetails from "../../components/RoomDetails.vue";
import ExplorerHome from "../../components/ExplorerHome.vue";
import BuildingMap from "../../components/BuildingMap.vue";
import GuideIcon from "../../components/GuideIcon.vue";
import AppIcon from "../../components/AppIcon.vue";
import BottomNav from "../../components/BottomNav.vue";
import { getFloor, floorOptions, totalFloors } from "../../data/building.js";
import { readSession, saveSession, saveCurrentPosition } from "../../services/session.js";
import { getOrigin } from "../../services/navigationOrigin.js";
import {
  confirmDestination,
  confirmNavigationEnd,
} from "../../services/navigationConfirmation.js";
import { canWalkRoute, createFrameScheduler } from "../../services/mapMotion.js";
import { createSheetMotion } from "../../services/sheetMotion.js";
import { interactionHaptic } from "../../services/interaction.js";
import { routeBetweenFloors } from "../../services/routing.js";
const manualTour = ref(false);
const initialLeg = ref(0);
const map = ref(null),
  session = ref(readSession()),
  expanded = ref(false),
  mapExpanded = ref(false);
const touring = ref(false),
  requestedFloor = ref(0),
  walkZone = ref("");
function leaveTour() {
  if (getCurrentPages().length > 1) uni.navigateBack();
  else touring.value = false;
}
const inspectedRoom = ref(null);
const inspectionPhase = ref(null);
let inspectionSheetLevel = null;
const pageActive = ref(true);
const sheetHeight = ref(null),
  sheetLevel = ref(0),
  sheetDragging = ref(false);
let sheetStops = [88, 220, 400];
let sheetGesture = null;
let suppressSheetClickUntil = 0;
let sheetMeasureRevision = 0;
const sheetScheduler = createFrameScheduler();
const sheetMotion = createSheetMotion({
  readHeight: () => sheetHeight.value ?? sheetStops[sheetLevel.value],
  writeHeight: (height) => {
    sheetHeight.value = height;
  },
  request: sheetScheduler.request,
  cancel: sheetScheduler.cancel,
});
const sheetStyle = computed(() =>
  route.value && sheetHeight.value !== null
    ? { height: sheetHeight.value + "px", maxHeight: "none" }
    : {},
);
async function measureSheet() {
  if (!touring.value || !route.value || !uni.createSelectorQuery || sheetDragging.value)
    return;
  const revision = ++sheetMeasureRevision;
  await nextTick();
  // #ifdef MP-WEIXIN
  if (typeof wx !== "undefined") await new Promise((resolve) => wx.nextTick(resolve));
  // #endif
  const rects = await new Promise((resolve) =>
    uni
      .createSelectorQuery()
      .select(".sheet-drag-area")
      .boundingClientRect()
      .select(".map-area")
      .boundingClientRect()
      .select(".route-sheet")
      .boundingClientRect()
      .exec(resolve),
  );
  if (
    revision !== sheetMeasureRevision ||
    !pageActive.value ||
    !route.value ||
    sheetDragging.value
  )
    return;
  const [grip, area, sheet] = rects;
  if (!grip || !area || !sheet) return;
  const collapsed = grip.height + 16;
  const windowHeight = uni.getSystemInfoSync().windowHeight || 844;
  const mapMinimum = Math.min(300, windowHeight * 0.4);
  const available = Math.max(collapsed + 100, area.height + sheet.height - mapMinimum);
  const detail = Math.min(available, windowHeight * 0.48);
  sheetStops = [
    collapsed,
    Math.min(collapsed + 112, collapsed + (detail - collapsed) * 0.55),
    detail,
  ];
  sheetMotion.configure(sheetStops);
  sheetMotion.snap(sheetLevel.value, true);
}
function setSheetLevel(index) {
  sheetLevel.value = index;
  expanded.value = index === 2;
  sheetMotion.snap(index, interactionPreferences.reducedMotion);
}
function sheetStart(event) {
  if (event.sourceCapabilities?.firesTouchEvents || event.button > 0) return;
  if (event.touches && event.touches.length !== 1) return;
  const point = event.touches?.[0] || event;
  sheetGesture = { x: point.clientX, y: point.clientY, dy: 0 };
  sheetDragging.value = true;
  sheetMotion.start(point.clientY);
}
function sheetMove(event) {
  if (!sheetGesture) return;
  if (event.touches && event.touches.length !== 1) {
    sheetCancel();
    return;
  }
  const point = event.touches?.[0] || event;
  if (Math.abs(point.clientX - sheetGesture.x) > 70) return;
  sheetGesture.dy = point.clientY - sheetGesture.y;
  sheetMotion.move(point.clientY);
}
function sheetEnd() {
  if (!sheetGesture) return;
  const moved = Math.abs(sheetGesture.dy) >= 6;
  sheetGesture = null;
  sheetDragging.value = false;
  const index = sheetMotion.end();
  if (index !== null) setSheetLevel(index);
  if (moved) suppressSheetClickUntil = Date.now() + 400;
}
function sheetCancel() {
  if (!sheetGesture) return;
  sheetGesture = null;
  sheetDragging.value = false;
  sheetMotion.cancel();
  sheetMotion.snap(sheetLevel.value, interactionPreferences.reducedMotion);
}
function toggleSheet() {
  if (Date.now() < suppressSheetClickUntil) return;
  setSheetLevel((sheetLevel.value + 1) % 3);
}
function stopSheetMotion() {
  sheetMeasureRevision++;
  sheetGesture = null;
  sheetDragging.value = false;
  sheetMotion.cancel();
}
onBeforeUnmount(stopSheetMotion);
onBeforeUnmount(() => uni.offWindowResize?.(measureSheet));
onUnload(stopSheetMotion);
const initialFloor = (state) =>
  state.destinationConfirmed && state.startId
    ? state.startFloor
    : (state.position?.floor ?? (state.startId ? state.startFloor : 1));
const viewFloor = ref(initialFloor(session.value));
const reversedFloors = computed(() =>
  floorOptions
    .filter((o) => route.value?.segments.some((s) => s.floor === o.floor))
    .reverse(),
);
const floorData = computed(() => getFloor(viewFloor.value));
const building = computed(() => floorData.value.building);
const cabinFloor = ref(0);
const visibleFloorLabel = computed(() =>
  cabinFloor.value ? cabinFloor.value + "F" : building.value.floorLabel,
);
const selectedRoom = computed(
  () =>
    destinationFor(getFloor(session.value.floor), session.value.roomId) ||
    getFloor(session.value.floor).rooms[0],
);
const startPoint = computed(() =>
  getOrigin(getFloor(session.value.startFloor), session.value.startId),
);
const currentPosition = computed(() => {
  const position = session.value.position;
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
const route = computed(() =>
  session.value.destinationConfirmed && startPoint.value
    ? routeBetweenFloors(
        session.value.startFloor,
        startPoint.value.id,
        selectedRoom.value.floor,
        selectedRoom.value.id,
        session.value.travelMode,
      )
    : null,
);
const crossFloor = computed(() =>
  Boolean(
    session.value.destinationConfirmed &&
      startPoint.value &&
      session.value.startFloor !== selectedRoom.value.floor,
  ),
);
const mapRoute = computed(
  () => route.value?.segments.find((s) => s.floor === viewFloor.value) || null,
);
const nextTourFloor = computed(() => {
  const segments = route.value?.segments || [];
  const i = segments.findIndex((s) => s.floor === viewFloor.value);
  return i >= 0 ? segments[i + 1]?.floor : undefined;
});
const sameStair = computed(() => {
  const r = route.value;
  const i = r?.segments.findIndex((s) => s.floor === viewFloor.value);
  return (
    i >= 0 &&
    r.transitions[i]?.kind === "stairs" &&
    r.transitions[i + 1]?.id === r.transitions[i].id
  );
});
const simulationLeg = ref(-1);
const simulatedStep = computed(
  () => mapRoute.value?.directions[Math.max(0, simulationLeg.value)],
);
const simulationIndex = computed(() =>
  simulationLeg.value < 0
    ? -1
    : (route.value?.segments.flatMap((s) => s.directions).indexOf(simulatedStep.value) ??
      -1),
);
const nextInstruction = computed(
  () => simulatedStep.value?.summary || "选择楼层，查看这一段怎么走。",
);
// Keep exploration independent of the confirmed route and the user's saved position.
const manualLanding = ref(null);
function walkToFloor({ floor, origin }) {
  const returnFloor = mapRoute.value
    ? viewFloor.value
    : (manualLanding.value?.returnFloor ?? session.value.startFloor);
  switchFloor(floor);
  manualLanding.value = { origin, returnFloor };
}
const walkOrigin = computed(
  () =>
    manualLanding.value?.origin ||
    displayPosition.value ||
    mapRoute.value?.points[0] ||
    getOrigin(floorData.value, viewFloor.value === 1 ? "main-entry" : "hall-center"),
);
onLoad((options) => {
  touring.value =
    options?.roam === "1" &&
    session.value.destinationConfirmed &&
    canWalkRoute(route.value);
  initialLeg.value = Number(options?.leg) || 0;
  const floor = Number(options?.viewFloor);
  walkZone.value = options?.walkZone || "";
  if (Number.isInteger(floor) && floor >= 1 && floor <= totalFloors)
    requestedFloor.value = floor;
  if (
    floorOptions.some((option) => option.floor === floor) &&
    (!touring.value || route.value?.segments.some((s) => s.floor === floor))
  )
    viewFloor.value = floor;
});
// A newly planned route opens at its origin. Browsing another floor is a
// view-only action; returning from the background must keep that manual choice.
watch(
  () =>
    [
      session.value.floor,
      session.value.roomId,
      session.value.startFloor,
      session.value.startId,
      session.value.travelMode,
    ].join("|"),
  () => {
    viewFloor.value = initialFloor(session.value);
  },
  { flush: "sync" },
);
// A map or free walk can stay open across a closure. Use the same refresh
// interval as guided navigation and stop when this page is in the background.
let passageTimer;
function stopPassageChecks() {
  clearInterval(passageTimer);
  passageTimer = undefined;
}
onUnload(stopPassageChecks);
onBeforeUnmount(stopPassageChecks);
onShow(() => {
  pageActive.value = true;
  stopPassageChecks();
  if (apiRoot()) {
    void syncPassages();
    void syncRoam();
    passageTimer = setInterval(() => {
      void syncPassages();
      void syncRoam();
    }, 30000);
  }
  const previousPosition = session.value.position;
  session.value = readSession();
  const position = session.value.position;
  if (
    position &&
    (position.id !== previousPosition?.id || position.floor !== previousPosition?.floor)
  ) {
    viewFloor.value = position.floor;
    if (session.value.destinationConfirmed && !route.value)
      uni.showToast({ title: "位置已保存，没找到路线", icon: "none" });
    else if (!session.value.destinationConfirmed && !session.value.pendingDestination)
      uni.showToast({ title: "当前位置已更新", icon: "none" });
  }
  measureSheet();
  const request = session.value.pendingDestination;
  if (request) {
    const saved = saveSession({ pendingDestination: null });
    if (!saved) return;
    session.value = saved;
    const room = destinationFor(getFloor(request.floor), request.roomId);
    if (room) startNavigation(room);
    else uni.showToast({ title: "目的地已不可用，请重新选择", icon: "none" });
  }
});
onHide(() => {
  stopPassageChecks();
  pageActive.value = false;
  stopSheetMotion();
});
onReady(async () => {
  uni.onWindowResize?.(measureSheet);
  await nextTick();
  map.value?.resize();
  measureSheet();
});
watch(route, (value, previous) => {
  if (!value) manualLanding.value = null;
  if (value && !previous) {
    touring.value = false;
    setSheetLevel(0);
    measureSheet();
  }
  if (!value) {
    stopSheetMotion();
    sheetHeight.value = null;
    sheetLevel.value = 0;
  }
});
watch(expanded, (value) => {
  if (value && sheetLevel.value !== 2) setSheetLevel(2);
  if (!value && sheetLevel.value === 2) setSheetLevel(0);
});
watch(sheetHeight, async () => {
  await nextTick();
  map.value?.resize();
});
watch([expanded, inspectedRoom, crossFloor, route], async () => {
  await nextTick();
  map.value?.resize();
});
function toggleMap() {
  mapExpanded.value = !mapExpanded.value;
}
function selectRoom(id) {
  inspectionPhase.value = null;
  inspectedRoom.value = destinationFor(floorData.value, id) || null;
  if (inspectedRoom.value && route.value && !mapExpanded.value) {
    if (inspectionSheetLevel === null) inspectionSheetLevel = sheetLevel.value;
    setSheetLevel(2);
  }
}
function closeInspection() {
  inspectionPhase.value = null;
  inspectedRoom.value = null;
  if (inspectionSheetLevel !== null) {
    setSheetLevel(inspectionSheetLevel);
    inspectionSheetLevel = null;
  }
  map.value?.cancelPreview();
}
function onRoomPreview(value) {
  if (!mapExpanded.value) return;
  if (value && value.roomId === inspectedRoom.value?.id)
    inspectionPhase.value = value.phase;
  else if (!value && inspectionPhase.value) {
    inspectionPhase.value = null;
    inspectedRoom.value = null;
  }
}
function chooseRoomStart(room = inspectedRoom.value) {
  if (!room) return;
  closeInspection();
  uni.navigateTo({
    url: `/pages/location/location?pointFloor=${room.floor}&pointId=${encodeURIComponent(`room:${room.id}`)}`,
  });
}
function navigateToRoom(room = inspectedRoom.value) {
  if (room) confirmDestination(room, () => startNavigation(room));
}
async function startNavigation(room) {
  if (apiRoot()) await syncPassages();
  if (!canStartNavigation()) return;
  closeInspection();
  const position = currentPosition.value;
  if (position) {
    const next = saveCurrentPosition(position.floor, position.id, {
      floor: room.floor,
      roomId: room.id,
    });
    if (!next) return;
    session.value = next;
    viewFloor.value = position.floor;
    mapExpanded.value = false;
    setSheetLevel(0);
    interactionHaptic();
    openRouteGuide();
    return;
  }
  uni.navigateTo({
    url: `/pages/location/location?destinationFloor=${room.floor}&destinationId=${encodeURIComponent(room.id)}`,
  });
}
function endNavigation() {
  if (route.value) confirmNavigationEnd(selectedRoom.value, finishNavigation);
}
function finishNavigation() {
  const floor = viewFloor.value;
  closeInspection();
  const saved = saveSession({
    destinationConfirmed: false,
    pendingDestination: null,
    startId: "",
  });
  if (!saved) return;
  session.value = saved;
  viewFloor.value = floor;
  expanded.value = false;
  mapExpanded.value = false;
  map.value?.reset();
}
function openSearch() {
  closeInspection();
  uni.navigateTo({ url: "/pages/search/search" });
}
function openLocation() {
  closeInspection();
  uni.navigateTo({ url: "/pages/location/location" });
}
async function locate() {
  if (map.value?.focusCameraPosition?.()) return;
  const floor = currentPosition.value?.floor ?? 1;
  switchFloor(
    touring.value && !route.value?.segments.some((s) => s.floor === floor)
      ? session.value.startFloor
      : floor,
  );
  await nextTick();
  map.value?.focusPosition();
}
function openRouteGuide(view = "overview") {
  closeInspection();
  const target = ["steps", "arrival"].includes(view) ? `?view=${view}` : "";
  uni.navigateTo({ url: "/pages/navigation/navigation" + target });
}
function primaryAction() {
  if (!session.value.destinationConfirmed) openSearch();
  else if (!route.value && !startPoint.value) openLocation();
  else openRouteGuide();
}
function switchFloor(number) {
  if (number === viewFloor.value) return;
  manualLanding.value = null;
  initialLeg.value = 0;
  closeInspection();
  viewFloor.value = number;
}
async function previewDirection(number, _index, legIndex) {
  switchFloor(number);
  setSheetLevel(0);
  await nextTick();
  map.value?.previewDirection(legIndex);
}
function setTravelMode(travelMode) {
  const saved = saveSession({ travelMode });
  if (saved) session.value = saved;
}
</script>
<style scoped>
.tour-title,
.tour-title button {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 7px;
  min-height: 40px;
  font-weight: 630;
}
.tour-title button {
  color: var(--accent);
  font-size: 14px;
}
.tour-title > text {
  font-size: 18px;
}

.home {
  --layout-inset: 16px;
  display: flex;
  flex-direction: column;
  max-width: var(--workspace-width);
  height: 100vh;
  height: 100dvh;
  margin: 0 auto;
  min-height: 0;
  overflow: hidden;
  background: var(--surface);
}
.home-header {
  padding: var(--menu-bottom, 12px) var(--layout-inset) 6px;
  z-index: 3;
  flex-shrink: 0;
}
.map-area {
  --stage-top: 70px;
  --stage-bottom: 36px;
  --map-control: 44px;
  position: relative;
  flex: 1;
  min-height: 0;
  overflow: hidden;
  background-color: var(--map-bg);
  background-image: radial-gradient(rgba(105, 81, 52, 0.09) 0.6px, transparent 0.8px);
  background-size: 7px 7px;
}
.scene {
  position: absolute;
  top: var(--stage-top);
  right: var(--layout-inset);
  bottom: var(--stage-bottom);
  left: var(--layout-inset);
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: 4px 12px 6px 9px;
  background: var(--surface-raised);
  box-shadow: 3px 3px 0 rgba(104, 83, 58, 0.13);
}
.map-side {
  position: absolute;
  top: calc(var(--stage-top) + 10px);
  right: calc(var(--layout-inset) + 10px);
  z-index: 2;
}
.floor-switch {
  position: relative;
  display: flex;
  flex-direction: column;
  padding: 3px;
  border-radius: 10px;
}
.floor-switch {
  max-height: 43vh;
  overflow-y: auto;
  scrollbar-width: none;
}
.floor-switch button {
  flex-shrink: 0;
}
.floor-switch button,
.reset-button {
  display: flex;
  align-items: center;
  justify-content: center;
  width: var(--map-control);
  height: var(--map-control);
  border-radius: 6px;
}
.floor-switch button {
  position: relative;
  color: var(--ink-muted);
  font-family: var(--font-mono);
  font-size: 13px;
}
.floor-switch button.current {
  background: var(--ink);
  color: var(--surface);
  font-weight: 700;
}
.reset-button {
  position: absolute;
  bottom: calc(var(--stage-bottom) + 10px);
  left: calc(var(--layout-inset) + 10px);
  z-index: 2;
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--accent);
  box-shadow: var(--shadow-float);
}
.reset-button.located {
  border-color: var(--position-soft);
  background: var(--position-soft);
  color: var(--position);
}
.route-sheet {
  flex-shrink: 0;
  z-index: 3;
  padding: 8px var(--layout-inset);
  border-top: 1px solid var(--line);
  background: var(--surface);
}
.location-strip,
.position-status,
.location-strip button {
  display: flex;
  align-items: center;
}
.location-strip {
  justify-content: space-between;
  gap: 8px;
  min-height: 48px;
}
.position-status {
  gap: 9px;
  min-width: 0;
  color: var(--ink-secondary);
  font-size: 14px;
  font-weight: 550;
  line-height: 1.45;
}
.status-dot {
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--destination-ink);
  box-shadow: 0 0 0 3px var(--destination-soft);
}
.status-dot.confirmed {
  background: var(--position);
  box-shadow: 0 0 0 3px var(--position-soft);
}
.sheet-side {
  flex: none;
}
.location-strip button {
  flex: none;
  min-height: 44px;
  padding: 0 10px;
  gap: 4px;
  border-radius: var(--radius-control);
  background: var(--surface-subtle);
  color: var(--accent);
  font-size: 14px;
  font-weight: 650;
  white-space: nowrap;
}
.sheet-drag-area {
  flex-shrink: 0;
  touch-action: none;
  cursor: ns-resize;
  padding-top: 4px;
}
.sheet-handle {
  width: 32px;
  height: 4px;
  margin: 0 auto 8px;
  border-radius: 4px;
  background: var(--accent-line);
  transition:
    transform var(--motion-short, 120ms) var(--motion-ease),
    background-color var(--motion-short, 120ms) ease;
}
.sheet-dragging .sheet-handle {
  transform: scaleX(1.2);
  background: var(--accent);
}
.sheet-toggle {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 3px 0 8px;
  text-align: left;
}
.sheet-toggle > view {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}
.sheet-toggle > view > text:first-child {
  font-size: 18px;
  font-weight: 680;
  line-height: 1.35;
}
.sheet-toggle > view > text:last-child {
  color: var(--ink-muted);
  font-size: 13px;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.sheet-toggle > text {
  flex-shrink: 0;
  color: var(--accent);
  font-size: 13px;
  font-weight: 600;
}
.sheet-summary-actions {
  flex: 1;
  min-height: 0;
  padding: 4px 0 8px;
  overflow-y: auto;
}
.sheet-next {
  margin-bottom: 8px;
  color: var(--ink-secondary);
  font-size: 14px;
  line-height: 1.55;
}
.sheet-summary-actions .row {
  align-items: stretch;
  gap: 8px;
}
.sheet-summary-actions button {
  flex: 1;
  min-width: 0;
  min-height: 44px;
  margin: 0;
  padding: 7px;
  font-size: 14px;
}
.sheet-summary-actions .primary-button {
  flex: 1.5;
}
.home .room-details,
.sheet-summary-actions {
  animation: ip-content-enter var(--motion-enter, 240ms) var(--motion-ease) both;
}
.navigation-controls,
.map-navigation-status {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  color: var(--ink-secondary);
  font-size: 13px;
  line-height: 1.4;
}
.navigation-controls {
  flex-shrink: 0;
  padding-bottom: 8px;
}
.route-control-actions {
  display: flex;
  gap: 6px;
  align-items: center;
}
.navigation-controls button {
  min-height: 40px;
  padding: 6px 8px;
  border-radius: 8px;
  background: var(--danger-soft);
  color: var(--danger-ink);
  font-weight: 600;
  white-space: nowrap;
}
.route-control-actions button:first-child {
  background: var(--accent-soft);
  color: var(--accent);
}
.destination-row {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 10px 0;
}
.room-badge {
  display: flex;
  flex: none;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 48px;
  border-radius: var(--radius-control);
  background: var(--destination-soft);
  color: var(--destination-ink);
  font-size: 17px;
  font-weight: 700;
  line-height: 1.2;
}
.room-badge text {
  font-family: var(--font-mono);
  font-size: 12px;
}
.destination-info {
  flex: 1;
  min-width: 0;
}
.room-title {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 7px;
  font-size: 19px;
  font-weight: 700;
}
.room-title > text {
  font-size: 14px;
  font-weight: 550;
}
.room-meta {
  margin-top: 4px;
  font-size: 13px;
  color: var(--ink-muted);
}
.meta-dot {
  margin: 0 3px;
}
.change-room {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border-radius: var(--radius-control);
  background: var(--accent-soft);
  color: var(--accent);
}
.cross-floor-panel {
  padding: 8px 10px;
  border-radius: var(--radius-control);
  background: var(--surface-subtle);
}
.travel-modes {
  display: flex;
  align-items: center;
  gap: 5px;
}
.travel-modes > text {
  flex: 1;
  color: var(--ink-secondary);
  font-family: var(--font-mono);
  font-size: 13px;
  font-weight: 650;
}
.travel-modes button {
  min-height: 40px;
  padding: 6px 10px;
  border-radius: 8px;
  background: var(--surface);
  color: var(--ink-secondary);
  font-size: 13px;
}
.travel-modes button.active {
  color: var(--surface);
  background: var(--accent);
}
.unavailable-route {
  margin: 10px 0;
  padding: 10px 12px;
  border-radius: var(--radius-control);
  background: var(--destination-soft);
  color: var(--destination-ink);
  font-size: 14px;
  line-height: 1.6;
}
.unavailable-route button {
  display: block;
  min-height: 44px;
  color: inherit;
  font-weight: 650;
}
.arrival-entry {
  display: flex;
  justify-content: space-between;
  align-items: center;
  width: 100%;
  min-height: 44px;
  margin-top: 8px;
  border-top: 1px solid var(--line);
  color: var(--accent);
  font-size: 14px;
}
.action-row {
  flex-shrink: 0;
  padding-top: 8px;
}
.start-button {
  gap: 8px;
  min-height: 44px;
}
.home.navigating .route-sheet,
.has-cross-floor .route-sheet {
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
}
.has-cross-floor:not(.navigating) .route-sheet {
  max-height: 46vh;
}
.home.navigating .route-sheet {
  height: 48vh;
  height: 48dvh;
  max-height: 48dvh;
}
.home.navigating.sheet-collapsed .route-sheet {
  height: auto;
  max-height: none;
}
.home.navigating .route-content,
.has-cross-floor .route-content {
  height: 0;
  min-height: 0;
  flex: 1;
}
.home.route-open:not(.map-expanded) .location-strip {
  margin-bottom: 6px;
}
.home.roaming {
  max-width: none;
}
.home.roaming .map-area {
  --stage-top: 0px;
  --stage-bottom: 0px;
}
.home.roaming .scene {
  inset: 0;
  border: 0;
  border-radius: 0;
  box-shadow: none;
}
.home.roaming .reset-button {
  top: calc(var(--stage-top) + 12px);
  left: 14px;
  bottom: auto;
}
.home.map-expanded .map-area {
  --stage-top: calc(4px + env(safe-area-inset-top));
  --stage-bottom: env(safe-area-inset-bottom);
  position: fixed;
  inset: 0;
  z-index: 20;
}
.home.map-expanded .scene {
  bottom: var(--stage-bottom);
}
.map-side {
  display: flex;
  flex-direction: column;
  gap: 7px;
  right: 14px;
  top: calc(var(--stage-top) + 12px);
}
.size-toggle {
  display: flex;
  align-items: center;
  justify-content: center;
  width: var(--map-control);
  height: var(--map-control);
  border-radius: 8px;
  background: #fffffff0;
  box-shadow: var(--shadow-float);
}
.map-navigation-status {
  position: absolute;
  justify-content: center;
  top: calc(var(--stage-top) + 12px);
  right: 68px;
  left: 68px;
  z-index: 26;
  min-height: 48px;
  padding: 3px 6px 3px 10px;
  border-radius: var(--radius-control);
  overflow-wrap: anywhere;
}
.expanded-room-details {
  position: absolute;
  z-index: 30;
  left: var(--layout-inset);
  right: var(--layout-inset);
  bottom: calc(var(--stage-bottom) + 12px);
  max-width: 440px;
  margin: 0 auto;
}
/* #ifdef H5 */
@media (min-width: 760px) {
  .home {
    --layout-inset: 24px;
    border-right: 1px solid var(--line);
    border-left: 1px solid var(--line);
  }
}
/* #endif */

/* #ifdef MP-WEIXIN */
.home.map-expanded .map-area {
  --stage-top: var(--menu-bottom);
}
/* #endif */
</style>
