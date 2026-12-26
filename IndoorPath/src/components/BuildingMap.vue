<template>
  <view
    class="map-host"
    :class="{
      'map-arriving': arriving && !reducedMotion,
      'walk-stage': !!walkOrigin,
      'walk-standalone': !!walkOrigin && !roam,
    }"
    :style="{ '--map-entry-offset': entryOffset + 'px' }"
    @animationend="synchronizeSize"
  >
    <!-- #ifdef H5 -->
    <view
      v-if="!error"
      class="webgl-host map-canvas"
      @touchstart="touchStart"
      @touchmove.stop.prevent="touchMove"
      @touchend="touchEnd"
      @touchcancel="cancelTouch"
      @mousedown="mouseStart"
      @mousemove="mouseMove"
      @mouseup="mouseEnd"
      @mouseleave="mouseCancel"
      @dblclick.stop="doubleClick"
      @wheel.stop.prevent="wheel"
      @gesturestart.stop.prevent="trackpadStart"
      @gesturechange.stop.prevent="trackpadChange"
      @gestureend.stop.prevent="trackpadEnd"
      @contextmenu.prevent
    />
    <!-- #endif -->
    <!-- #ifdef MP-WEIXIN -->
    <canvas
      v-if="!error"
      id="building-canvas"
      canvas-id="building-canvas"
      type="webgl"
      class="map-canvas"
      @touchstart="touchStart"
      @touchmove.stop.prevent="touchMove"
      @touchend="touchEnd"
      @touchcancel="cancelTouch"
    />
    <!-- #endif -->
    <view v-if="!error" class="label-layer">
      <view v-for="label in labels" :key="label.id">
        <view
          v-if="label.pin"
          :class="['callout', label.zone, { chosen: label.kind === 'selected' }]"
        >
          <view
            v-for="(line, index) in label.segments"
            :key="index"
            class="leader"
            :style="{
              left: line.x + 'px',
              top: line.y + 'px',
              width: line.width + 'px',
              height: line.height + 'px',
            }"
          />
          <view
            class="room-pin"
            :style="{ left: label.pin.x + 'px', top: label.pin.y + 'px' }"
          />
          <button
            class="doorplate"
            :aria-label="label.text"
            :aria-pressed="label.kind === 'selected'"
            :style="{
              left: label.x + 'px',
              top: label.y + 'px',
              width: label.w + 'px',
              height: label.h + 'px',
              fontSize: label.fontSize + 'px',
            }"
            @click.stop="selectRoom(label.id)"
          >
            {{ label.text }}
          </button>
        </view>
        <view
          v-else-if="label.symbol"
          :class="['map-symbol', label.symbol]"
          :aria-label="label.name || label.text"
          :title="label.name || label.text"
          :style="{ left: label.x + 'px', top: label.y + 'px' }"
        >
          <view v-if="label.symbol === 'stairs'" class="stair-mark" />
          <text v-else-if="label.symbol === 'elevator'">↕</text>
        </view>
        <view
          v-else-if="!label.hidden"
          :class="['map-label', label.kind]"
          :style="{
            left: label.x + 'px',
            top: label.y + 'px',
            fontSize: label.fontSize ? label.fontSize + 'px' : '',
          }"
          >{{ label.text }}</view
        >
      </view>
    </view>
    <view v-if="choosing && active" class="roam-controls stop-panel">
      <view class="roam-top"
        ><text>{{ nearby?.name }} · {{ floor }}F</text>
        <button class="roam-button" @click="cancelTransfer">取消</button></view
      >
      <view class="stop-choices"
        ><button
          v-for="n in choices"
          :key="n"
          class="roam-button"
          @click="beginTransfer(nearby.id, n)"
        >
          {{
            nearby.id === "lift"
              ? n + "F"
              : (n > floor ? "上楼" : "下楼") + " · " + n + "F"
          }}
        </button></view
      >
    </view>
    <view v-else-if="inTransit && motor && active" class="roam-controls">
      <view class="roam-top">
        <text class="roam-instruction">{{ rideLabel }}</text>
        <button class="roam-button" @click="cycleSpeed">{{ speed }}×</button>
        <button class="roam-button" @click="cancelTransfer">返回</button>
      </view>
    </view>
    <WalkControls v-else-if="manual && !error && active" :hint="walkHint" @steer="steer">
      <view class="transfer-buttons">
        <button v-if="inTransit" class="walk-action" @click="cancelTransfer">
          返回 {{ floor }}F
        </button>
        <button v-else-if="nearby && !showRoam" class="walk-action" @click="chooseStop">
          {{ nearby.name }}
        </button>
        <button
          v-if="!inTransit && (showRoam || manualLanding)"
          class="walk-action"
          @click="returnToRoute"
        >
          自动漫游
        </button>
        <button
          class="walk-action speed"
          :aria-label="'漫游速度 ' + speed + ' 倍，点击切换'"
          @click="cycleSpeed"
        >
          <GuideIcon name="clock" :size="17" color="#fff" />{{ speed }}×
        </button>
      </view>
      <text v-if="inTransit" class="stair-progress">{{ rideLabel }}</text>
    </WalkControls>
    <view v-else-if="showRoam && sceneReady && active" class="roam-controls">
      <template v-if="cameraStage">
        <text class="roam-message" role="status">{{ cameraStatus }}</text>
        <view class="roam-calibration">
          <button
            v-if="cameraStage === 'start' || cameraStage === 'end'"
            class="roam-button"
            :disabled="cameraSignalLost"
            @click="captureAnchor"
          >
            <text>{{ cameraStage === "start" ? "我在主入口" : "我到门厅了" }}</text>
          </button>
          <button class="roam-button" @click="stopCamera()"><text>停止定位</text></button>
        </view>
      </template>
      <template v-else>
        <view class="roam-top">
          <text v-if="roamInstruction" class="roam-instruction">{{
            roamInstruction
          }}</text>
          <text v-else class="roam-instruction">{{
            reducedMotion ? "拖动进度条查看路线" : "沿路线自动漫游"
          }}</text>
          <button v-if="walkOrigin" class="roam-button" @click="takeControl">
            手动漫游
          </button>
          <!-- #ifdef MP-WEIXIN -->
          <button
            v-if="cameraSync && floor === 1 && !roamPlaying"
            class="roam-button"
            @click="startCamera"
          >
            <text>用相机定位</text>
          </button>
          <!-- #endif -->
        </view>
        <view class="roam-playback">
          <button class="roam-button play-button" @click="toggleRoam">
            <text>{{ roamPlaying ? "暂停" : roamProgress >= 1 ? "重播" : "播放" }}</text>
          </button>
          <slider
            class="roam-slider"
            aria-label="本层自动漫游进度"
            :value="Math.round(roamProgress * 1000)"
            :max="1000"
            :block-size="14"
            active-color="#963f2c"
            @changing="seekRoam"
            @change="seekRoam"
          />
          <button
            class="roam-button speed"
            :aria-label="'漫游速度 ' + speed + ' 倍，点击切换'"
            @click="cycleSpeed"
          >
            {{ speed }}×
          </button>
        </view>
        <text v-if="cameraMessage" class="roam-message" role="status">{{
          cameraMessage
        }}</text>
      </template>
    </view>
    <view
      v-if="loading && active"
      class="map-loading"
      role="status"
      @touchstart.stop
      @touchmove.stop
      @touchend.stop
    >
      <view class="loading-building"><view /><view /><view /></view>
      <text
        >正在加载 {{ floorData.building.floor }}F
        {{ walkOrigin ? "漫游场景" : "地图" }}</text
      >
    </view>
    <view
      v-if="error"
      class="fallback-notice"
      @touchstart.stop
      @touchmove.stop
      @touchend.stop
    >
      <view class="fallback-message"
        ><text>{{ walkOrigin ? "漫游场景加载失败" : "楼层地图加载失败" }}</text
        ><text class="fallback-error">请重试，或返回后重新打开。</text></view
      >
      <button @click.stop="retry">重新加载</button>
    </view>
  </view>
</template>
<script setup>
import {
  ref,
  computed,
  getCurrentInstance,
  watch,
  onMounted,
  onBeforeUnmount,
  nextTick,
} from "vue";
import WalkControls from "./WalkControls.vue";
import GuideIcon from "./GuideIcon.vue";
import { createBuildingScene } from "../scene/createBuildingScene.js";
import {
  roamFloor,
  openFloor,
  destinations,
  modelNotice,
  isSurvey,
} from "../services/roamFloors.js";
import { journey } from "../scene/verticalPassage.js";
import {
  carAt,
  carLetter,
  carFromLink,
  closedCars,
  markLifts,
  liftCars,
} from "../data/liftCars.js";
import { floorConnections } from "../data/floorConnections.js";
import { status as passageStatus } from "../services/passages.js";
import { roamConfig } from "../services/roamConfig.js";
import { getFloor } from "../data/building.js";
import {
  buildRouteMotion,
  createPanInertia,
  createFrameScheduler,
  walkthroughLength,
  walkthroughCues,
} from "../services/mapMotion.js";
import {
  alongCalibration,
  calibratedPosition,
  startVisionTracking,
} from "../services/visualTracking.js";
import { createMapGestures, createTrackpadGestures } from "../services/mapGestures.js";
import { getCanvasRuntime } from "../services/canvasRuntime.js";
// #ifdef H5
import * as WebThree from "three";
// #endif
// #ifdef MP-WEIXIN
import { createScopedThreejs } from "threejs-miniprogram";
// #endif

const props = defineProps({
  walkOrigin: Object,
  manualLanding: Boolean,
  expanded: Boolean,
  selectingOrigin: Boolean,
  compactOrigins: Boolean,
  floor: { type: Number, default: 1 },
  active: { type: Boolean, default: true },
  selected: String,
  route: Object,
  position: Object,
  reducedMotion: Boolean,
  roam: Boolean,
  autoPlay: Boolean,
  initialLeg: Number,
  nextFloor: Number,
  sameStair: Boolean,
  cameraSync: Boolean,
});
defineOptions({ options: { virtualHost: true } });
const emit = defineEmits([
  "select",
  "origin",
  "fallback",
  "toggle-expand",
  "preview",
  "direction",
  "manual",
  "next-floor",
  "cabin-floor",
  "arrival",
  "rejoin",
  "closed",
]);
const instance = getCurrentInstance();
const labels = ref([]),
  error = ref("");
const preview = ref(null);
const sceneReady = ref(false);
const loading = ref(false),
  arriving = ref(false),
  entryOffset = ref(6);
let loadingTimer;
function startLoading() {
  clearTimeout(loadingTimer);
  arriving.value = false;
  loading.value = false;
  loadingTimer = setTimeout(() => {
    if (alive) loading.value = true;
  }, 180);
}
function finishLoading() {
  clearTimeout(loadingTimer);
  loading.value = false;
  arriving.value = true;
}
const closedLifts = computed(() =>
  closedCars(floorConnections, passageStatus.value?.closed, props.floor),
);
const floorData = computed(() =>
  props.walkOrigin
    ? roamFloor(props.floor, roamConfig.value)
    : markLifts(getFloor(props.floor), closedLifts.value),
);
const nearby = ref(null),
  choosing = ref(false),
  inTransit = ref(false),
  rideLabel = ref(""),
  motor = ref(false);
const nearLink = computed(() =>
  nearby.value?.id === "lift" ? carAt(nearby.value.side) : nearby.value?.id,
);
const choices = computed(() =>
  destinations(nearLink.value, props.floor, roamConfig.value),
);
const walkHint = computed(() => {
  if (inTransit.value) return "向前走 · 后退返回";
  const site = nearby.value;
  if (!site) return "";
  if (!choices.value.length)
    return (
      modelNotice(props.floor, roamConfig.value, nearLink.value) ||
      (site.id === "lift" ? site.name + "已封闭" : "此处暂时关闭")
    );
  if (site.id === "lift") return "走进" + site.name + "后选楼层";
  if (site.id === "hall")
    return props.floor === 1 ? "沿弧形楼梯上二楼" : "沿弧形楼梯下一楼";
  if (props.floor === site.last)
    return site.id === "west" ? "西梯到顶 · 右侧下楼" : "右侧下楼";
  if (props.floor === site.first) return "左侧上楼";
  return "面对楼梯 · 左上右下";
});
let heldInput = null,
  crossing = false,
  trip,
  progress = 0,
  motorFrame = null,
  lastTick = 0;
function chooseStop() {
  stopWalking();
  if (!choices.value.length)
    return uni.showToast({ title: walkHint.value || "这处通道暂时关闭", icon: "none" });
  choosing.value = true;
}
function pauseMotor() {
  if (motorFrame !== null) inertiaScheduler?.cancel(motorFrame);
  motorFrame = null;
}
// Keep the route on its boarding floor until the doors open and the walker
// steps out. Only the displayed floor follows the moving car.
let cabinFloor = 0;
function showCabinFloor(n) {
  if (cabinFloor === n) return;
  cabinFloor = n;
  emit("cabin-floor", n);
}
function cancelTransfer() {
  pauseMotor();
  choosing.value = false;
  showCabinFloor(0);
  if (!trip) return;
  trip = null;
  stopWalking();
  inTransit.value = false;
  scene?.setPassage?.(null);
}
// Pause inside the cabin after turning to face the doors, before the lift moves.
const chooseFloorAt = 3.32;
function advance(seconds) {
  if (!trip) return;
  progress = Math.max(0, Math.min(1, progress + (seconds * speed.value) / trip.duration));
  if (trip.boarding && progress * trip.duration >= chooseFloorAt) {
    progress = chooseFloorAt / trip.duration;
    scene.setPassage(trip, progress);
    choosing.value = true;
    pauseMotor();
    return;
  }
  const display = scene.setPassage(trip, progress);
  if (trip.id === "lift" && !trip.boarding) showCabinFloor(display);
  rideLabel.value =
    trip.id === "lift"
      ? trip.boarding
        ? "进入 " + carLetter(trip.car) + " 梯"
        : carLetter(trip.car) + " 梯 " + display + "F · 前往 " + trip.to + "F"
      : (trip.to > trip.from ? "上楼" : "下楼") +
        " · " +
        trip.to +
        "F · " +
        Math.round(progress * 100) +
        "%";
  if (progress === 1) {
    const { to, arrival, automatic } = trip;
    showCabinFloor(0);
    crossing = !motor.value;
    trip = null;
    stopWalking();
    pauseMotor();
    inTransit.value = false;
    if (automatic) emit("next-floor", to);
    else emit("arrival", { floor: to, origin: arrival });
  } else if (progress === 0 && seconds < 0) cancelTransfer();
}
function runMotor() {
  if (!trip || choosing.value || !motor.value || !props.active || motorFrame !== null)
    return;
  lastTick = Date.now();
  function tick() {
    motorFrame = null;
    if (!alive || !trip || !props.active) return;
    const now = Date.now();
    advance(Math.max(0, Math.min(0.14, (now - lastTick) / 1000)));
    lastTick = now;
    if (trip && !choosing.value) motorFrame = inertiaScheduler.request(tick);
  }
  motorFrame = inertiaScheduler.request(tick);
}
function beginTransfer(id, to, walking = false, side = nearby.value?.side) {
  if (!alive || !props.active || !sceneReady.value || (trip && !trip.boarding)) return;
  const automatic = showRoam.value && !manual.value;
  const boarded = !!trip?.boarding;
  if (id === "lift") id = trip?.car || carAt(side);
  const boarding = liftCars.includes(id) && to == null;
  if (boarding) to = destinations(id, props.floor, roamConfig.value)[0];
  if (!destinations(id, props.floor, roamConfig.value).includes(to)) {
    if (!walking)
      uni.showToast({
        title:
          modelNotice(props.floor, roamConfig.value, id, to) || "这个楼层或通道暂时关闭",
        icon: "none",
      });
    if (automatic) emit("closed");
    return;
  }
  choosing.value = false;
  const curve =
    id === "hall" && getFloor(1).facilities.find((f) => f.id === "hall-stair");
  trip = journey(
    id,
    props.floor,
    to,
    roamConfig.value,
    nearby.value?.side,
    curve,
    automatic && props.sameStair,
  );
  if (!trip) return uni.showToast({ title: "这个楼层或通道暂时关闭", icon: "none" });
  trip.boarding = boarding;
  trip.automatic = automatic;
  motor.value = automatic || trip.id === "lift";
  if (!walking || motor.value) stopWalking();
  pauseRoam();
  cancelTouch();
  inTransit.value = true;
  progress = boarded ? chooseFloorAt / trip.duration : 0;
  advance(0);
  runMotor();
}
function continueRoute() {
  if (!showRoam.value || roamProgress.value !== 1 || !props.nextFloor) return;
  if (!floorData.value.roamModel) return emit("next-floor", props.nextFloor);
  const point = props.route.points.at(-1);
  const id = (point.localId || point.id).replace(/(-stair)?-start$/, "");
  beginTransfer(carFromLink(props.route.connector) || id, props.nextFloor);
}

const roamMotion = computed(() => buildRouteMotion(props.route?.points));
const showRoam = computed(
  () =>
    props.roam &&
    !error.value &&
    (roamMotion.value.length > 0 || !!(props.nextFloor && props.route?.points?.length)),
);
const cameraStage = ref("");
const takeover = ref(false);
const manual = computed(
  () => !!props.walkOrigin && !cameraStage.value && (!showRoam.value || takeover.value),
);
const speeds = [0.5, 1, 1.5, 2];
const speed = ref(1);
const walkSpeed = 2.35;
function cycleSpeed() {
  speed.value = speeds[(speeds.indexOf(speed.value) + 1) % speeds.length];
}
let controlFrame = null,
  steering,
  previousTick;
function stopWalking() {
  if (controlFrame !== null) inertiaScheduler?.cancel(controlFrame);
  controlFrame = null;
  steering = null;
}
function steer(input) {
  heldInput = input;
  if (!input.forward && !input.right && !input.turn) return stopWalking();
  if (!manual.value || !props.active || !sceneReady.value || !alive) return;
  steering = input;
  if (controlFrame !== null) return;
  previousTick = Date.now();
  function tick() {
    if (!steering || !manual.value || !props.active || !sceneReady.value || !alive)
      return stopWalking();
    const now = Date.now();
    const dt = Math.max(0, Math.min(100, now - previousTick)) / 1000;
    previousTick = now;
    if (trip) {
      if (!motor.value) advance(dt * Math.max(-1, Math.min(1, steering.forward || 0)));
      if (!trip) return;
    } else {
      const entry = scene?.moveWalk?.(steering, dt * walkSpeed * speed.value, dt);
      if (entry && !choosing.value) {
        beginTransfer(entry.id, entry.to, true, entry.side);
        if (!steering) return;
      }
    }
    controlFrame = inertiaScheduler.request(tick);
  }
  controlFrame = inertiaScheduler.request(tick);
}
function takeControl() {
  if (!props.walkOrigin || !showRoam.value || cameraStage.value) return;
  pauseRoam();
  cancelTouch();
  scene?.takeControl?.();
  routePreviewing.value = false;
  takeover.value = true;
}
function returnToRoute() {
  if (props.manualLanding && !showRoam.value) return emit("rejoin");
  if (!showRoam.value || !takeover.value) return;
  stopWalking();
  takeover.value = false;
  if (props.reducedMotion) {
    routePreviewing.value = true;
    setRoamProgress(roamProgress.value);
  } else toggleRoam();
}
const roamProgress = ref(0);
const roamPlaying = ref(false);
const routePreviewing = ref(false);
const cues = computed(() => walkthroughCues(props.route));
const cueIndex = computed(() => {
  if (!routePreviewing.value) return -1;
  const current = cues.value.findIndex((cue) => cue.progress > roamProgress.value);
  return (current === -1 ? cues.value.length : current) - 1;
});
watch(cueIndex, (index) => emit("direction", index));
const roamInstruction = computed(() => {
  const step = cues.value[cueIndex.value]?.step;
  if (!step) return "";
  if (
    props.floor === 1 &&
    props.route.points[0]?.id === "main-entry" &&
    props.route.points[1]?.id === "hall-south" &&
    roamProgress.value * walkthroughLength(roamMotion.value) < 13
  )
    return "从蓝色学院墙右侧绕行";
  if (roamProgress.value === 1 && step.kind === "destination")
    return "模拟到达 · " + step.endName;
  if (
    step.kind === "destination" &&
    (1 - roamProgress.value) * walkthroughLength(roamMotion.value) < 4
  )
    return "即将到达 · " + step.endName;
  if (step.kind === "transfer") return step.summary;
  return step.nextTurn ? "到" + step.endName + step.nextTurn : step.title;
});
let playbackTimer;
watch(manual, (value) => emit("manual", value), { immediate: true });
const cameraMessage = ref("");
const cameraSignalLost = ref(false);
const cameraPosition = ref(null);
const cameraAnchors = computed(() => {
  if (props.floor !== 1) return [];
  return ["main-entry", "hall-south"].map((id) =>
    floorData.value.nodes.find((p) => p.id === id),
  );
});
const cameraPrompts = {
  requesting: "请允许使用相机",
  warming: "站在一楼主入口，面向门厅，慢慢左右移动手机。",
  start: "在一楼主入口点「我在主入口」。",
  end: "沿走廊到门厅，点「我到门厅了」。",
  tracking: "正在定位 · 一楼主入口到门厅",
};
const cameraStatus = computed(() => {
  if (cameraSignalLost.value)
    return cameraPosition.value
      ? "定位中断，蓝点停在上次的位置。"
      : "定位中，请对准走廊明亮处。";
  return cameraMessage.value || cameraPrompts[cameraStage.value];
});
const mapPosition = computed(() => {
  const stage = cameraStage.value;
  if (stage === "start" || stage === "end") {
    const index = stage === "start" ? 0 : 1;
    return {
      ...cameraAnchors.value[index],
      preview: true,
      label: index === 0 ? "主入口" : "门厅",
    };
  }
  return cameraPosition.value || props.position;
});
let sceneCanvas;
let stopVision;
let cameraRevision = 0;
let latestPose;
let firstPose;
let secondPose;
let cameraWatchdog;

let scene,
  bounds,
  gesture,
  resizeHandler,
  sizeObserver,
  inertiaScheduler,
  focusPending = false,
  alive = true,
  generation = 0;
let layoutRevision = 0;
let sizeSyncPending = null,
  sizeSyncAgain = false;
async function layoutReady() {
  await nextTick();
  // Wait for native setData/layout as well as Vue's reactive update.
  // #ifdef MP-WEIXIN
  await new Promise((resolve) => wx.nextTick(resolve));
  // #endif
}

function queryRect() {
  return new Promise((resolve) =>
    uni
      .createSelectorQuery()
      .in(instance.proxy)
      .select(!error.value ? ".map-canvas" : ".map-host")
      .boundingClientRect(resolve)
      .exec(),
  );
}
async function initialize() {
  sceneReady.value = false;
  startLoading();
  resetRoam();
  const revision = ++generation;
  const current = () => alive && revision === generation;
  panInertia.stop();
  scene?.dispose();
  scene = null;
  sceneCanvas = null;
  labels.value = [];
  preview.value = null;
  gesture = null;
  error.value = "";
  const data = floorData.value;
  nearby.value = null;
  if (
    props.walkOrigin &&
    isSurvey &&
    props.floor <= 8 &&
    !openFloor(props.floor, roamConfig.value)
  ) {
    finishLoading();
    uni.showToast({
      title: modelNotice(props.floor, roamConfig.value) || "本层漫游暂时关闭",
      icon: "none",
    });
    emit("closed");
    return;
  }
  try {
    await layoutReady();
    if (!current()) return;
    let canvas, THREE;
    // #ifdef H5
    const host = instance.proxy.$el;
    const container = host.querySelector(".webgl-host");
    container.replaceChildren();
    canvas = document.createElement("canvas");
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.style.display = "block";
    container.appendChild(canvas);
    THREE = WebThree;
    // #endif
    // #ifdef MP-WEIXIN
    const result = await new Promise((resolve) =>
      uni
        .createSelectorQuery()
        .in(instance.proxy)
        .select("#building-canvas")
        .fields({ node: true, size: true })
        .exec(resolve),
    );
    if (!current()) return;
    canvas = result?.[0]?.node;
    if (!canvas) throw new Error("这台设备暂时打不开三维地图，请更新微信后再试。");
    THREE = getCanvasRuntime(canvas, createScopedThreejs);
    // #endif
    if (!canvas) throw new Error("地图没能加载出来");
    const nextBounds = await queryRect();
    if (!current() || !nextBounds?.width || !nextBounds?.height) return;
    bounds = nextBounds;
    sceneCanvas = canvas;
    const scheduler = createFrameScheduler(canvas);
    inertiaScheduler = scheduler;
    const info = uni.getSystemInfoSync();
    scene = createBuildingScene(
      THREE,
      canvas,
      bounds.width,
      bounds.height,
      info.pixelRatio,
      {
        floorData: data,
        nearby: data.roamModel
          ? (value) => {
              if (current())
                nearby.value =
                  value?.id === "lift"
                    ? { ...value, name: carLetter(carAt(value.side)) + " 梯" }
                    : value;
            }
          : null,
        originPicking: props.selectingOrigin,
        compactOrigins: props.compactOrigins,
        reducedMotion: props.reducedMotion,
        origin: (id) => emit("origin", id),
        labels: (value) => {
          if (current()) labels.value = value;
        },
        select: selectRoom,
        requestFrame: scheduler.request,
        cancelFrame: scheduler.cancel,
        preview: (value) => {
          if (current()) publishPreview(value);
        },
      },
    );
    scene.setActive(props.active);
    scene.setSelection(props.selected);
    scene.setRoute(props.route);
    if (mapPosition.value) scene.setPosition(mapPosition.value);
    error.value = "";
    scene.setWalkOrigin?.(props.walkOrigin);
    setRoamProgress(roamProgress.value);
    await synchronizeSize();
    if (current()) {
      if (props.manualLanding) takeover.value = true;
      sceneReady.value = true;
      finishLoading();
      if (props.autoPlay && showRoam.value && !manual.value && !routePreviewing.value) {
        const start = cues.value[props.initialLeg || 0]?.progress || 0;
        routePreviewing.value = true;
        setRoamProgress(start);
        if (props.nextFloor && (!roamMotion.value.length || start === 1)) {
          setRoamProgress(1);
          continueRoute();
        } else if (start < 1) toggleRoam();
      }
      if (crossing && heldInput && manual.value) steer(heldInput);
      crossing = false;
    }
  } catch (e) {
    if (current()) {
      scene?.dispose();
      scene = null;
      error.value = e.message || "这台设备暂时打不开三维地图。";
      console.error("[IndoorPath 3D]", error.value);
      emit("fallback", error.value);
      finishLoading();
      if (focusPending) await synchronizeSize();
    }
  }
}
function setRoamProgress(value) {
  roamProgress.value = Math.max(0, Math.min(1, value));
  scene?.setRoamProgress?.(
    showRoam.value && !cameraStage.value && (routePreviewing.value || !props.walkOrigin)
      ? roamProgress.value
      : null,
  );
}
function pauseRoam() {
  clearTimeout(playbackTimer);
  roamPlaying.value = false;
}
function resetRoam() {
  cancelTransfer();
  stopWalking();
  takeover.value = false;
  pauseRoam();
  routePreviewing.value = false;
  roamProgress.value = 0;
  stopCamera();
}
function seekRoam(event) {
  const value = event.detail.value;
  if (
    trip ||
    !showRoam.value ||
    manual.value ||
    cameraStage.value ||
    !Number.isFinite(value)
  )
    return;
  pauseRoam();
  scene?.alignWalk?.();
  routePreviewing.value = true;
  setRoamProgress(value / 1000);
  if (roamProgress.value === 1 && props.nextFloor) continueRoute();
}
function toggleRoam() {
  if (roamPlaying.value) return pauseRoam();
  if (
    !sceneReady.value ||
    !props.active ||
    !showRoam.value ||
    manual.value ||
    cameraStage.value
  )
    return;
  routePreviewing.value = true;
  scene?.alignWalk?.();
  setRoamProgress(roamProgress.value >= 1 ? 0 : roamProgress.value);
  const length = walkthroughLength(roamMotion.value);
  if (length <= 0) {
    setRoamProgress(1);
    if (props.nextFloor) continueRoute();
    return;
  }
  let last = Date.now();
  roamPlaying.value = true;
  function tick() {
    if (!roamPlaying.value || !alive) return;
    const now = Date.now();
    const dt = Math.max(0, Math.min(200, now - last)) / 1000;
    last = now;
    setRoamProgress(roamProgress.value + (dt * walkSpeed * speed.value) / length);
    if (roamProgress.value >= 1) {
      pauseRoam();
      if (props.nextFloor) continueRoute();
    } else playbackTimer = setTimeout(tick, 33);
  }
  // The preview clock and the scene's native canvas animation have independent lifetimes.
  playbackTimer = setTimeout(tick, 33);
}
function stopCamera() {
  cameraRevision++;
  clearInterval(cameraWatchdog);
  stopVision?.();
  stopVision = null;
  latestPose = firstPose = secondPose = null;
  const wasSyncing = !!cameraStage.value;
  cameraPosition.value = null;
  cameraSignalLost.value = false;
  cameraStage.value = "";
  cameraMessage.value = "";
  if (wasSyncing && alive) {
    scene?.setWalkOrigin?.(props.walkOrigin);
    setRoamProgress(roamProgress.value);
  }
}
function cameraFailed(message) {
  stopCamera();
  cameraMessage.value = message;
}
function startCamera() {
  if (!props.cameraSync || !props.active || !sceneReady.value || cameraStage.value)
    return;
  if (!cameraAnchors.value[0] || !cameraAnchors.value[1]) {
    cameraMessage.value = "相机定位只能在一楼主入口到门厅这段路上用。";
    return;
  }
  // #ifdef MP-WEIXIN
  if (typeof wx.createVKSession !== "function" || !wx.isVKSupport?.("v2")) {
    cameraMessage.value = "设备不支持相机定位，请从地图选位置。";
    return;
  }
  pauseRoam();
  cancelTouch();
  panInertia.stop();
  cameraStage.value = "requesting";
  cameraMessage.value = "";
  scene.setWalkOrigin?.(null);
  scene.setRoamProgress(null);
  const revision = ++cameraRevision;
  const current = () => revision === cameraRevision && props.active && alive;
  const sessionError = (error) => {
    if (!current()) return;
    console.warn("[IndoorPath camera]", error);
    cameraFailed("相机没能启动。请检查微信的相机权限，再试一次。");
  };
  wx.authorize({
    scope: "scope.camera",
    success() {
      if (!current()) return;
      cameraStage.value = "warming";
      try {
        const stop = startVisionTracking(wx, sceneCanvas, scene.getContext(), {
          sample(pose, time) {
            if (current()) updateCameraPose(pose, time);
          },
          error: sessionError,
        });
        if (!current()) return stop();
        stopVision = stop;
        const started = Date.now();
        cameraWatchdog = setInterval(() => {
          const now = Date.now();
          if (!latestPose && now - started >= 16000) {
            cameraFailed("相机还没定位。请站在主入口，把镜头对准门厅亮处再试。");
          } else if (latestPose) cameraSignalLost.value = now - latestPose.time > 1000;
        }, 250);
      } catch (error) {
        sessionError(error);
      }
    },
    fail() {
      if (current()) cameraFailed("请在小程序设置里允许使用相机，再试一次。");
    },
  });
  // #endif
  // #ifdef H5
  cameraMessage.value = "请用手机打开微信小程序，再试试相机定位。";
  // #endif
}
function captureAnchor() {
  if (!latestPose || Date.now() - latestPose.time > 1000) {
    cameraSignalLost.value = true;
    return;
  }
  if (cameraStage.value === "start") {
    firstPose = latestPose;
    cameraStage.value = "end";
    cameraMessage.value = "";
  } else if (cameraStage.value === "end") {
    if (!alongCalibration(firstPose, latestPose, latestPose)) {
      cameraMessage.value = "请走到门厅再试。";
      return;
    }
    secondPose = latestPose;
    cameraStage.value = "tracking";
    updateCameraPose(latestPose, latestPose.time);
  }
}
function updateCameraPose(pose, time) {
  if (!pose) return;
  latestPose = { ...pose, time };
  cameraSignalLost.value = false;
  if (cameraStage.value === "warming") cameraStage.value = "start";
  if (cameraStage.value !== "tracking") return;
  const position = calibratedPosition(cameraAnchors.value, firstPose, secondPose, pose);
  if (!position) {
    cameraMessage.value = "已走出相机定位范围，蓝点停在上次的位置。";
    return;
  }
  cameraMessage.value = "";
  const previous = cameraPosition.value;
  if (!previous || previous.x !== position.x || previous.z !== position.z)
    cameraPosition.value = { ...position, floor: props.floor, label: "你在这里" };
}
function synchronizeSize() {
  sizeSyncAgain = true;
  if (sizeSyncPending) return sizeSyncPending;
  sizeSyncPending = (async () => {
    do {
      sizeSyncAgain = false;
      await synchronizeSizeNow();
    } while (sizeSyncAgain && alive);
  })().finally(() => {
    sizeSyncPending = null;
  });
  return sizeSyncPending;
}
async function synchronizeSizeNow() {
  const request = ++layoutRevision,
    revision = generation;
  await layoutReady();
  const rect = await queryRect();
  if (
    !alive ||
    request !== layoutRevision ||
    revision !== generation ||
    !rect?.width ||
    !rect?.height
  )
    return;
  bounds = rect;
  scene?.resize(rect.width, rect.height);
  if (focusPending && request === layoutRevision && revision === generation) {
    if (scene) {
      focusPending = false;
      scene.focusPosition();
    }
  }
}
function publishPreview(value) {
  preview.value = value;
  emit("preview", value);
}
async function selectRoom(id) {
  if (props.walkOrigin) pauseRoam();
  emit("select", id);
  if (!props.expanded || !props.active || props.selectingOrigin) return;
  await nextTick();
  if (!alive || !props.expanded || !props.active) return;
  if (props.reducedMotion) {
    publishPreview({ roomId: id, phase: "details" });
    return;
  }
  scene?.previewRoom(id);
}
function cancelPreview() {
  scene?.cancelPreview?.();
  if (props.reducedMotion && preview.value) publishPreview(null);
  else preview.value = null;
}
async function retry() {
  scene?.dispose();
  scene = null;
  error.value = "";
  await nextTick();
  initialize();
}
function local(point) {
  return {
    x: (point.clientX ?? point.pageX ?? point.x + bounds.left) - bounds.left,
    y: (point.clientY ?? point.pageY ?? point.y + bounds.top) - bounds.top,
  };
}
const panInertia = createPanInertia({
  transform: (value) => scene?.transformView(value),
  request: (callback) => inertiaScheduler?.request(callback),
  cancel: (id) => inertiaScheduler?.cancel(id),
  enabled: () =>
    props.active && !props.reducedMotion && (!props.walkOrigin || !!cameraStage.value),
});
const touchGesture = createMapGestures({
  inertia: panInertia,
  transform: (value) => {
    if (roamPlaying.value) pauseRoam();
    scene?.transformView(value);
  },
  pick: (x, y) => scene?.pick(x, y),
  toggleExpand: () => emit("toggle-expand"),
});
let directTouchCount = 0;
const trackpadGesture = createTrackpadGestures({
  transform: (value) => scene?.transformView(value),
});
function trackpadStart(event) {
  panInertia.stop();
  if (!bounds || !props.active || error.value || directTouchCount) return;
  trackpadGesture.start(event);
}
function trackpadChange(event) {
  if (!bounds || !props.active || error.value || directTouchCount) return;
  trackpadGesture.change(event);
}
function trackpadEnd() {
  trackpadGesture.end();
}
function refreshOrigin() {
  // A room page or a location form can scroll between two taps.
  // #ifdef H5
  const rect = sceneCanvas?.getBoundingClientRect?.();
  if (rect?.width && rect.height) bounds = rect;
  // #endif
}
function touchPoints(e) {
  const points = Array.from(e.touches || []);
  return (
    manual.value ? points.filter((p) => lookPointers.has(p.identifier)) : points
  ).map(local);
}
function begin(point) {
  if (!bounds) return;
  panInertia.start();
  refreshOrigin();
  cancelPreview();
  const p = local(point);
  gesture = {
    x: p.x,
    y: p.y,
    lastX: p.x,
    lastY: p.y,
    moved: false,
    rotate: point.button === 2 || point.altKey || point.shiftKey,
  };
}
function move(point) {
  if (!gesture || !bounds) return;
  const p = local(point),
    delta = p.x - gesture.lastX;
  if (Math.hypot(p.x - gesture.x, p.y - gesture.y) > 6) gesture.moved = true;
  if (gesture.moved) {
    if (roamPlaying.value) pauseRoam();
    if (gesture.rotate) scene?.rotate(delta * 0.008);
    else {
      panInertia.record(delta, p.y - gesture.lastY);
      scene?.pan(delta, p.y - gesture.lastY);
    }
  }
  gesture.lastY = p.y;
  gesture.lastX = p.x;
}
function end(point) {
  if (gesture?.moved && !gesture.rotate) panInertia.release();
  if (gesture && !gesture.moved && !gesture.rotate && point) {
    const p = local(point);
    scene?.pick(p.x, p.y);
  }
  gesture = null;
}
const lookPointers = new Set();
function touchStart(e) {
  if (error.value || !bounds) return;
  for (const p of Array.from(e.changedTouches || e.touches || []))
    lookPointers.add(p.identifier);
  directTouchCount = touchPoints(e).length;
  refreshOrigin();
  cancelPreview();
  touchGesture.start(touchPoints(e));
}
function touchMove(e) {
  if (error.value || !bounds) return;
  touchGesture.move(touchPoints(e));
}
function touchEnd(e) {
  if (error.value || !bounds) return;
  for (const p of Array.from(e.changedTouches || [])) lookPointers.delete(p.identifier);
  directTouchCount = touchPoints(e).length;
  touchGesture.end(touchPoints(e));
}
function cancelTouch() {
  lookPointers.clear();
  directTouchCount = 0;
  touchGesture.cancel();
  trackpadGesture.cancel();
  gesture = null;
}
function mouseStart(e) {
  if (e.sourceCapabilities?.firesTouchEvents) return;
  begin(e);
}
function mouseMove(e) {
  move(e);
}
function mouseEnd(e) {
  end(e);
}
function wheel(event) {
  if (!bounds || !props.active || error.value || directTouchCount) return;
  panInertia.stop();
  trackpadGesture.wheel(event);
}
function doubleClick(event) {
  if (!bounds || !props.active) return;
  refreshOrigin();
  const point = local(event);
  if (!scene?.pick(point.x, point.y)) emit("toggle-expand");
}
function mouseCancel() {
  panInertia.stop();
  gesture = null;
}
watch(
  () => props.expanded,
  (value) => {
    cancelTouch();
    if (!value) cancelPreview();
    synchronizeSize();
  },
);
watch(
  () =>
    props.walkOrigin &&
    [
      roamConfig.value.revision,
      ...roamConfig.value.closedFloors,
      "models",
      ...(roamConfig.value.unmodelledFloors || []),
      ...roamConfig.value.closedLinks,
    ].join("/"),
  (next, previous) => {
    if (next && previous && next !== previous) initialize();
  },
);
watch(
  () => closedLifts.value.join("/"),
  () => {
    if (!props.walkOrigin) initialize();
  },
);
// WeChat can retain a component across key changes; rebuild on the floor prop.
watch(
  () => props.floor,
  (value, previous) => {
    entryOffset.value = value > previous ? 7 : -7;
    initialize();
  },
);
watch(
  () => props.active,
  (value) => {
    scene?.setActive(value);
    if (!value) {
      pauseMotor();
      heldInput = null;
      stopWalking();
      pauseRoam();
      stopCamera();
      clearTimeout(loadingTimer);
      loading.value = false;
      cancelTouch();
      cancelPreview();
    } else {
      synchronizeSize();
      runMotor();
    }
  },
);
watch(
  () => props.selectingOrigin,
  (value) => scene?.setOriginPicking(value),
);
watch(
  () => props.walkOrigin,
  (origin) => {
    if (!cameraStage.value) scene?.setWalkOrigin?.(origin);
  },
);
watch(
  () => props.selected,
  (value) => scene?.setSelection(value),
);
// A passage check rebuilds the segment even when the walk is identical.
// Compare the segment's contents and transfer, so a poll cannot cancel a flight.
watch(
  [() => JSON.stringify(props.route), () => props.nextFloor, () => props.sameStair],
  () => {
    panInertia.stop();
    resetRoam();
    scene?.setRoute(props.route);
    setRoamProgress(0);
  },
);
watch(
  () => props.roam,
  () => {
    resetRoam();
    setRoamProgress(0);
  },
);
watch(
  () => props.cameraSync,
  (value) => {
    if (!value) stopCamera();
  },
);
watch(mapPosition, (value) => scene?.setPosition(value));
watch(cameraStage, (value) => {
  if (value === "start" || value === "end") scene?.focusPosition?.();
});
watch(
  () => props.reducedMotion,
  (value) => {
    panInertia.stop();
    if (value) pauseRoam();
    scene?.setReducedMotion?.(value);
  },
);
onMounted(() => {
  initialize();
  resizeHandler = synchronizeSize;
  uni.onWindowResize(resizeHandler);
  // #ifdef H5
  if (typeof ResizeObserver === "function") {
    sizeObserver = new ResizeObserver(synchronizeSize);
    sizeObserver.observe(instance.proxy.$el);
  }
  // #endif
});
onBeforeUnmount(() => {
  alive = false;
  resetRoam();
  generation++;
  layoutRevision++;
  clearTimeout(loadingTimer);
  cancelTouch();
  scene?.dispose();
  sizeObserver?.disconnect();
  uni.offWindowResize(resizeHandler);
});
defineExpose({
  cancelPreview,
  previewDirection(index) {
    const cue = cues.value[index];
    if (!cue || cameraStage.value || !showRoam.value) return;
    stopWalking();
    takeover.value = false;
    pauseRoam();
    routePreviewing.value = true;
    setRoamProgress(cue.progress);
  },
  focusCameraPosition() {
    if (!cameraStage.value || !mapPosition.value || !scene) return false;
    panInertia.stop();
    scene.focusPosition();
    return true;
  },
  focusPosition() {
    panInertia.stop();
    if (showRoam.value || props.walkOrigin) {
      resetRoam();
      setRoamProgress(0);
    }
    if (!props.position && !props.walkOrigin) return;
    focusPending = true;
    return synchronizeSize();
  },
  reset() {
    cancelTransfer();
    panInertia.stop();
    return scene?.reset();
  },
  zoomBy: (factor) => scene?.zoomBy(factor),
  resize: () => resizeHandler?.(),
});
</script>
<style scoped>
.map-host {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
}
.transfer-buttons,
.stop-choices {
  display: flex;
  gap: 6px;
  align-items: center;
}
.transfer-buttons .walk-action {
  padding: 0 10px;
  min-width: 0;
}
.stair-progress {
  color: white;
  background: #172430cc;
  font-size: 12px;
  border-radius: 16px;
  padding: 4px 12px;
}
.stop-choices .roam-button {
  flex: 1;
  padding: 0;
  min-width: 0;
}
.stop-panel .roam-top {
  font-weight: 600;
  font-size: 14px;
  justify-content: space-between;
}
.walk-action {
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 76px;
  min-height: 44px;
  gap: 6px;
  padding: 0 14px;
  background: #161c29ba;
  color: white;
  border: 1px solid #ffffff6b;
  font-size: 14px;
  border-radius: 25px;
  font-weight: 600;
}
.speed {
  font-variant-numeric: tabular-nums;
  min-width: 54px;
}
.roam-controls {
  position: absolute;
  z-index: 3;
  bottom: 8px;
  left: 8px;
  right: 8px;
  margin: 0 auto;
  max-width: 420px;
  max-height: calc(100% - 16px);
  overflow-y: auto;
  padding: 6px 10px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface);
  color: var(--ink-secondary);
  font-size: 12px;
}
.roam-top,
.roam-calibration {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: center;
  gap: 4px 8px;
  text-align: center;
}
.roam-message {
  display: block;
  padding: 6px 4px;
  text-align: center;
  line-height: 1.5;
  overflow-wrap: break-word;
  overflow-wrap: anywhere;
}
.roam-instruction {
  color: var(--ink);
  flex: 1;
  min-width: 0;
  text-align: left;
  font-size: 14px;
  font-weight: 600;
}
.roam-controls .roam-button {
  display: flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  width: auto;
  max-width: 100%;
  min-height: 44px;
  margin: 0;
  padding: 6px 10px;
  border-radius: 9px;
  color: var(--accent);
  background: var(--accent-soft);
  font-size: 13px;
  font-weight: 600;
  line-height: 1.25;
  text-align: center;
}
.roam-controls .roam-button[disabled] {
  color: var(--ink-disabled);
  background: var(--surface-raised);
}
.roam-playback {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 4px;
}
.roam-controls .play-button {
  min-width: 52px;
  flex-shrink: 0;
  background: var(--accent);
  color: var(--surface);
}
.roam-slider {
  flex: 1;
  min-width: 0;
  margin: 0 4px;
}
.map-arriving {
  animation: map-enter var(--motion-floor, 280ms) var(--motion-ease) both;
}
.map-arriving .map-label {
  animation: map-label-enter var(--motion-enter, 240ms) var(--motion-ease) both;
}
.map-arriving .room {
  animation-delay: var(--motion-stagger, 40ms);
}
@keyframes map-label-enter {
  from {
    opacity: 0.55;
  }
  to {
    opacity: 1;
  }
}
@keyframes map-enter {
  from {
    opacity: 0.72;
    transform: translateY(var(--map-entry-offset, 6px));
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
.map-loading {
  position: absolute;
  inset: 0;
  z-index: 6;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 28rpx;
  background: var(--map-bg);
  color: var(--ink-secondary);
  font-size: 14px;
}
.loading-building {
  width: 90rpx;
  height: 80rpx;
  position: relative;
}
.loading-building view {
  position: absolute;
  width: 44rpx;
  height: 54rpx;
  border: 3rpx solid var(--accent);
  border-radius: 5rpx;
  background: var(--accent-soft);
  animation: map-enter var(--motion-floor, 280ms) var(--motion-ease) both;
}
.loading-building view:nth-child(1) {
  left: 0;
  top: 26rpx;
}
.loading-building view:nth-child(2) {
  left: 40rpx;
  top: 0;
  animation-delay: var(--motion-stagger, 40ms);
}
.loading-building view:nth-child(3) {
  left: 40rpx;
  top: 42rpx;
  height: 38rpx;
  animation-delay: calc(var(--motion-stagger, 40ms) * 2);
}
.map-canvas {
  display: block;
  width: 100%;
  height: 100%;
  touch-action: none;
  cursor: grab;
}
.map-canvas:active {
  cursor: grabbing;
}
/* #ifdef MP-WEIXIN */
/* Keep essential controls outside the WebGL surface even when the native
   canvas is composited above the webview. */
.walk-stage {
  --walk-space: 132px;
  background: var(--surface);
}
.walk-standalone {
  --walk-space: calc(132px + env(safe-area-inset-bottom));
}
.walk-stage .map-canvas {
  height: calc(100% - var(--walk-space));
}
.walk-stage .roam-controls {
  bottom: 10px;
  max-height: 114px;
}
.walk-standalone .roam-controls {
  bottom: calc(10px + env(safe-area-inset-bottom));
}
.stop-panel .stop-choices .roam-button {
  padding: 6px 0;
}
/* #endif */
.label-layer {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  overflow: hidden;
  pointer-events: none;
}
.map-symbol {
  position: absolute;
  transform: translate(-50%, -50%);
  width: 14px;
  height: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 3px;
  color: #fff;
  background: #625d54;
  line-height: 1;
  font-size: 12px;
  font-weight: 700;
}
.map-symbol.point {
  border-radius: 50%;
  width: 11px;
  height: 11px;
  background: var(--position);
  border: 2px solid #fff;
  z-index: 2;
}
.map-symbol.blocked {
  width: 12px;
  height: 12px;
  background: #9d422c;
  border-radius: 50%;
}
.map-symbol.blocked::after {
  content: "";
  width: 7px;
  height: 2px;
  background: #fff;
}
.stair-mark {
  width: 4px;
  height: 4px;
  border-top: 1.4px solid;
  border-right: 1.4px solid;
  transform: rotate(180deg);
}
.stair-mark::after,
.stair-mark::before {
  content: "";
  position: absolute;
  width: 3px;
  height: 3px;
  border-top: 1.4px solid;
  border-right: 1.4px solid;
}
.stair-mark::after {
  left: 3px;
  top: 2px;
}
.stair-mark::before {
  left: -3px;
  top: -4px;
}
.map-label {
  position: absolute;
  transform: translate(-50%, -50%);
  white-space: nowrap;
  color: var(--ink-secondary);
  font-size: 18rpx;
}
.map-label.walk-room {
  padding: 3px 7px;
  border: 1px solid var(--line);
  border-radius: 5px;
  background: var(--sign);
  color: var(--surface);
  font-size: 12px;
  line-height: 1.25;
  font-weight: 650;
}
.map-label.amenity {
  background: #f0f7f4;
  color: #245949;
  border: 1px solid #72a698;
  padding: 2px 5px;
  border-radius: 4px;
  font-size: 11px;
  max-width: 112px;
  text-overflow: ellipsis;
  overflow: hidden;
}
.map-label.walk-room.selected {
  background: var(--destination);
  color: var(--ink);
}
.user-position {
  color: var(--surface);
  background: var(--position);
  border: 1px solid var(--surface);
  border-radius: 10rpx;
  padding: 3rpx 10rpx;
  font-size: 20rpx;
  font-weight: 600;
  transform: translate(-50%, -100%);
}
.landmark {
  font-size: 10px;
  color: var(--ink-secondary);
}
.callout {
  --plate-ink: #813f1d;
  --plate-bg: #fff7ee;
  --plate-edge: #deb58e;
  --plate-stroke: #aa6235;
}
.callout.east {
  --plate-ink: #214f78;
  --plate-bg: #f3f9ff;
  --plate-edge: #a5bfd6;
  --plate-stroke: #4c7b9f;
}
.callout.wc {
  --plate-ink: #225a49;
  --plate-bg: #eef8f2;
  --plate-edge: #93bbac;
  --plate-stroke: #43816b;
}
.callout.chosen {
  --plate-ink: #fff;
  --plate-bg: #983822;
  --plate-edge: #983822;
  --plate-stroke: #9f2914;
}
.leader,
.room-pin,
.doorplate {
  position: absolute;
}
.leader {
  background-color: var(--plate-stroke);
  box-shadow: 0 0 0 0.55px rgba(255, 255, 255, 0.78);
  z-index: 1;
}
.room-pin {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  border: 1px solid #fff;
  background: var(--plate-stroke);
  transform: translate(-50%, -50%);
  z-index: 2;
}
.callout .doorplate {
  white-space: nowrap;
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 3;
  pointer-events: auto;
  transform: translate(-50%, -50%);
  background: var(--plate-bg);
  border: 1px solid var(--plate-edge);
  border-radius: 5px;
  color: var(--plate-ink);
  font-weight: 650;
  font-variant-numeric: tabular-nums;
  line-height: 1;
  padding: 0;
  min-width: 0;
  min-height: 0;
}
.callout .doorplate:active {
  transform: translate(-50%, -50%) scale(0.96);
}
.chosen .room-pin {
  width: 9px;
  height: 9px;
}
.chosen .leader {
  box-shadow: 0 0 0 0.5px var(--plate-stroke);
}
.fallback-notice {
  position: absolute;
  left: 24rpx;
  right: 24rpx;
  bottom: 16rpx;
  z-index: 6;
  font-size: 13px;
  color: var(--ink-secondary);
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 14rpx;
  padding: 14rpx 18rpx;
  display: flex;
  align-items: center;
  gap: 12rpx;
}
.fallback-message {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6rpx;
}
.fallback-error {
  font-size: 12px;
  color: var(--destination-ink);
  overflow-wrap: anywhere;
}
.fallback-notice button {
  flex-shrink: 0;
  min-height: 40px;
  padding: 4px 8px;
  border-radius: 8px;
  background: var(--accent-soft);
  color: var(--accent);
  font-size: 13px;
}
.origin {
  font-size: 17rpx;
  color: var(--surface);
  background: var(--position);
  border: 1px solid var(--surface);
  border-radius: 8rpx;
  padding: 4rpx 6rpx;
}
</style>
