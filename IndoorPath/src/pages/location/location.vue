<template>
  <view v-if="allowed" @touchstart="recordActivity" @tap="recordActivity">
    <view
      :style="motionStyle"
      :class="['page location-page', { 'map-expanded': mapExpanded }]"
    >
      <view v-if="panel === 'home'" class="locate-home">
        <view class="page-row">
          <button
            v-if="destination || returnToAssistant"
            aria-label="返回"
            @click="leaveSelection"
          >
            <GuideIcon name="back" />
          </button>
          <text>{{ destination ? "选择起点" : "当前位置" }}</text>
          <button @click="openBuilding">楼层介绍</button>
        </view>
        <view class="location-banner">
          <GuideIcon name="locate" :size="28" color="#514d46" />
          <view
            ><text>{{ destination ? "去 " + destination.code : siteBuilding.name }}</text>
            <view>{{
              savedSpot ? saved.position.floor + "F · " + savedSpot.name : "还没确认位置"
            }}</view></view
          >
        </view>
        <view class="locate-title">你现在在哪儿？</view>
        <button class="locate-row" @click="panel = 'map'">
          <GuideIcon name="plan" color="#ac4328" />
          <view>在地图上选<text>点附近的房间、楼梯或电梯</text></view
          ><GuideIcon name="forward" :size="16" />
        </button>
        <button class="locate-row" @click="panel = 'list'">
          <GuideIcon name="grid" color="#ac4328" />
          <view>从列表里选<text>搜房间号，或选入口、楼梯、电梯</text></view
          ><GuideIcon name="forward" :size="16" />
        </button>
        <button class="locate-row" @click="locateWifi" :disabled="locating">
          <GuideIcon name="wifi" color="#ac4328" />
          <view
            >{{ locating ? "读取中…" : "Wi-Fi 定位"
            }}<text>连接 jxnu_stu 后估算所在区域</text></view
          >
          <GuideIcon name="forward" :size="16" />
        </button>
        <view v-if="locationStatus" class="wifi-estimate" role="status">
          <text>{{ locationStatus }}</text>
          <!-- #ifdef MP-WEIXIN -->
          <view v-if="wifiAction" class="wifi-choice">
            <button
              v-if="wifiAction === 'mini'"
              open-type="openSetting"
              @opensetting="afterWifiSetting"
            >
              小程序设置
            </button>
            <button v-if="wifiAction === 'app'" @click="openWifiPermissions">
              微信权限设置
            </button>
            <button @click="locateWifi" :disabled="locating">重新读取</button>
          </view>
          <!-- #endif -->
          <view v-for="item in localPoints" :key="item.key" class="wifi-choice">
            <text>曾标记 {{ item.label }}</text>
            <button @click="pickPoint(item)">核对起点</button>
          </view>
          <view v-for="item in estimates" :key="item.floor" class="wifi-choice">
            <text>{{ item.label }}</text>
            <button
              v-if="item.point"
              @click="pickPoint({ floor: item.floor, id: item.point })"
            >
              核对起点
            </button>
            <button v-else @click="checkFloor(item.floor)">地图核对</button>
            <button v-if="!item.single" @click="openWalk(item)">
              {{
                item.point ? "从此处漫游" : estimates.length > 1 ? "本层漫游" : "走廊漫游"
              }}
            </button>
          </view>
          <view v-if="lastHotspot" class="wifi-choice">
            <button @click="beginMark">标记这个热点</button>
            <text>{{
              isGuest ? "仅本次访客会话有效" : "仅保存在本机的 Wi-Fi 记录中"
            }}</text>
          </view>
        </view>
        <view class="locate-title">常用起点</view>
        <button
          v-for="item in landmarks"
          :key="item.floor + item.id"
          class="locate-row landmark"
          @click="pickPoint(item)"
        >
          <text>{{ item.floor }}F</text
          ><view
            >{{ item.label
            }}<text v-if="item.id === 'main-entry'">人工智能学院</text></view
          ><GuideIcon name="forward" :size="16" />
        </button>
        <view class="locate-title">其他工具</view>
        <button class="locate-row" @click="openWifi">
          <GuideIcon name="wifi" color="#ac4328" />
          <view>记录 Wi-Fi 信号<text>不会改变导航起点</text></view
          ><GuideIcon name="forward" :size="16" />
        </button>
      </view>
      <view v-else class="locate-sub">
        <button @click="home" aria-label="返回位置选择"><GuideIcon name="back" /></button>
        <text>{{
          marking
            ? "标记热点位置"
            : panel === "map"
              ? destination
                ? "选择起点"
                : "确认当前位置"
              : panel === "list"
                ? "选择位置"
                : "记录 Wi-Fi 信号"
        }}</text>
        <button v-if="panel === 'map'" @click="panel = 'list'">列表</button>
        <button v-else-if="panel === 'list'" @click="panel = 'map'">地图</button>
      </view>
      <view v-if="marking" class="page-copy">
        选择你现在所在的楼层和门口。保存时会重新读取
        Wi-Fi，记录热点编号、信号和所选位置，不更改导航起点。
      </view>
      <view v-if="panel === 'list'" class="point-list">
        <view class="point-search"
          ><GuideIcon name="search" :size="19" /><input
            v-model="pointQuery"
            @input="recordActivity"
            class="visitor-field"
            aria-label="搜索当前位置"
            placeholder="搜房间号、房间名或入口"
            confirm-type="search"
          /><button v-if="pointQuery" @click="pointQuery = ''">清除</button></view
        >
        <view class="point-filters">
          <button
            v-for="option in pointFloors"
            :key="option.floor"
            :class="{ active: pointFloor === option.floor }"
            :aria-pressed="pointFloor === option.floor"
            @click="pointFloor = option.floor"
          >
            {{ option.name }}
          </button>
        </view>
        <view class="locate-title">{{
          pointQuery.trim() ? "搜索结果" : "可选位置"
        }}</view>
        <button
          v-for="item in pointResults"
          :key="item.floor + item.id"
          class="locate-row landmark"
          @click="pickPoint(item)"
        >
          <text>{{ item.floor }}F</text
          ><view
            >{{ item.label }}<text v-if="item.hint">{{ item.caption }}</text></view
          ><GuideIcon name="forward" :size="16" />
        </button>
        <view v-if="!pointResults.length" class="empty"
          >没找到。试试输入房间号或「主入口」。<button
            class="secondary-button"
            @click="panel = 'map'"
          >
            在地图上选
          </button></view
        >
      </view>
      <template v-if="panel === 'map'">
        <view v-if="!marking" class="page-copy">{{
          destination
            ? "目的地 · " + destination.code
            : "先选楼层，再点附近的房间、楼梯或电梯。"
        }}</view>
        <view class="origin-card card">
          <view class="map-toolbar">
            <view class="floor-tabs">
              <button
                v-for="option in floorOptions"
                :key="option.floor"
                :class="{ active: floor === option.floor }"
                :aria-pressed="floor === option.floor"
                @click="chooseFloor(option.floor)"
              >
                {{ option.name }}
              </button>
            </view>
            <button class="map-instruction" @click="numbers = !numbers">
              {{ numbers ? "显示名称" : "显示房间号" }}
            </button>
            <button
              class="map-reset"
              :aria-label="mapExpanded ? '收起地图' : '展开地图'"
              @click="mapExpanded = !mapExpanded"
            >
              <GuideIcon :name="mapExpanded ? 'close' : 'expand'" />
            </button>
            <button
              class="map-reset map-glass"
              aria-label="重置视角"
              @click="map?.reset()"
            >
              <AppIcon name="target" :size="20" />
            </button>
          </view>
          <view class="location-map">
            <BuildingAtlas
              ref="map"
              mode="floor"
              :floor="floor"
              picking
              :numbers="numbers"
              :position="selectedPoint ? { ...selectedPoint, floor } : null"
              :reduced-motion="interactionPreferences.reducedMotion"
              @choose="pickOnMap"
              @expand="mapExpanded = !mapExpanded"
            />
          </view>
          <view class="selection-footer">
            <view class="selection-caption" aria-live="polite">
              <view
                :key="floor + '/' + selected"
                class="selection-pin"
                :class="{ marked: selectedPoint }"
                ><AppIcon name="pin" :size="19"
              /></view>
              <view
                ><text>{{
                  selectedPoint ? floor + "F · " + selectedPoint.name : "点选当前位置"
                }}</text>
                <text>{{
                  marking
                    ? "可在 Wi-Fi 记录中清除"
                    : destination || saved.destinationConfirmed
                      ? "确认后查看路线"
                      : "确认后标在地图上"
                }}</text></view
              >
            </view>
            <button
              class="primary-button confirm"
              :disabled="!selectedPoint || locating"
              @click="marking ? saveMark() : confirm()"
            >
              {{ marking ? (locating ? "正在核对…" : "保存标记") : "确认当前位置" }}
            </button>
          </view>
        </view>
      </template>
      <view v-if="samplingOpen" class="wifi-card card">
        <view class="wifi-heading">
          <view class="wifi-icon"><AppIcon name="wifi" :size="30" /></view>
          <text class="pill">{{
            monitoring ? "记录中" : lastReadAt ? "已停止" : "未开始"
          }}</text>
        </view>
        <view class="wifi-title">当前 Wi-Fi</view>
        <view class="page-copy tiny"
          >约每 3 秒记录一次 Wi-Fi 信号，切换热点不影响导航起点。</view
        >
        <view class="sampling-label">你在哪儿（选填）</view>
        <view class="sample-pickers">
          <picker
            :range="sampleFloorNames"
            :value="sampleFloorIndex"
            @change="sampleFloorIndex = Number($event.detail.value)"
          >
            <view class="sample-picker">{{ sampleFloorNames[sampleFloorIndex] }} ▾</view>
          </picker>
          <picker
            :range="sampleZoneNames"
            :value="sampleZoneIndex"
            @change="sampleZoneIndex = Number($event.detail.value)"
          >
            <view class="sample-picker">{{ sampleZoneNames[sampleZoneIndex] }} ▾</view>
          </picker>
        </view>
        <input
          class="sample-landmark visitor-field"
          aria-label="附近地标"
          v-model="sampleLandmark"
          @input="recordActivity"
          maxlength="80"
          placeholder="附近有什么？比如东6210门口"
        />
        <view class="sampling-note tiny">{{ annotationNote }}</view>
        <button class="primary-button wifi-button" @click="toggleMonitoring">
          {{ monitoring ? "停止记录" : "开始记录" }}
        </button>
        <view class="sampling-status tiny" aria-live="polite">{{
          monitoring
            ? loading
              ? "正在读取…"
              : "正在记录，信号强度会自动刷新"
            : "离开这个页面就会停止记录。"
        }}</view>
        <view v-if="wifiMessage" class="wifi-result tiny" aria-live="polite">{{
          wifiState === "error" ? wifiErrorText(wifiMessage) : wifiMessage
        }}</view>
        <view v-if="wifiInfo" class="wifi-detail">
          <text>Wi-Fi 名称：{{ wifiInfo.SSID || "没读到" }}</text>
          <text class="bssid">热点编号：{{ wifiInfo.BSSID || "没读到" }}</text>
          <text>信号强度：{{ signalText }}（不能用来判断距离）</text>
          <text v-if="Number.isFinite(wifiInfo.frequency)"
            >频率：{{ wifiInfo.frequency }} MHz</text
          >
          <text>{{ changeMessage }}</text>
          <text>同名 Wi-Fi 可以有多个热点。手机切换热点时，编号也会变。</text>
        </view>
        <view v-if="lastReadAt" class="sampling-status tiny"
          >上次读取：{{ formatTime(lastReadAt)
          }}{{
            wifiState === "error" ? "（读取失败）" : monitoring ? "" : "（已停止刷新）"
          }}</view
        >
        <button
          v-if="candidate?.startId && !loading"
          class="secondary-button"
          @click="confirmCandidate"
        >
          确认我在这里
        </button>
        <view v-if="sampleReadFailed" class="wifi-result tiny" role="alert">
          暂时读不到以前的 Wi-Fi 记录。新记录仅在本页保留，离开前请先复制。
          <button class="secondary-button" @click="loadSamples">重新加载</button>
        </view>
        <view v-if="samples.length" class="sample-history">
          <view class="sampling-label"
            >最近记录 · {{ samples.length }} 条 / {{ distinctAccessPoints }} 个热点</view
          >
          <view
            v-for="(sample, index) in recentSamples"
            :key="sample.capturedAt + '-' + index"
            class="sample-row"
          >
            <text
              >{{ formatTime(sample.capturedAt) }} · {{ sampleLocation(sample) }}</text
            >
            <text>{{
              sample.error
                ? wifiErrorText(sample.error)
                : sample.BSSID || "没读到热点编号"
            }}</text>
          </view>
          <button
            v-if="samples.length > 5"
            class="secondary-button"
            @click="allSamples = !allSamples"
          >
            {{ allSamples ? "收起记录" : "查看全部记录" }}
          </button>
          <button class="secondary-button" @click="copySamples">复制记录</button>
          <button
            v-if="!sampleReadFailed"
            class="secondary-button clear-samples"
            @click="clearSamples"
          >
            清空记录
          </button>
          <view v-if="!sampleReadFailed" class="sampling-note tiny" role="status">{{
            storageMessage ||
            (isGuest
              ? "访客退出后会清空本次记录。"
              : "记录只保存在这台设备上，最多保留 300 条。")
          }}</view>
          <button v-if="storageMessage" class="secondary-button" @click="persistSamples">
            重新保存
          </button>
        </view>
      </view>
    </view>
    <BottomNav
      v-if="panel === 'home' && !destination && !returnToAssistant"
      active="location"
      fixed
    />
  </view>
</template>
<script setup>
import { roomLabel } from "../../services/roomLabel.js";
import { usePageAccess } from "../../services/pageAccess.js";
import { isGuest, recordActivity } from "../../services/account.js";
const allowed = usePageAccess();
import { destinationFor, building as siteBuilding } from "../../data/building.js";

import { interactionHaptic, useInteraction } from "../../services/interaction.js";
const { interactionPreferences, motionStyle } = useInteraction();
import { ref, computed, watch, nextTick, onBeforeUnmount, getCurrentInstance } from "vue";
import { onLoad, onShow, onHide, onUnload } from "@dcloudio/uni-app";
import GuideIcon from "../../components/GuideIcon.vue";
import BottomNav from "../../components/BottomNav.vue";
import BuildingAtlas from "../../components/BuildingAtlas.vue";
import { getOrigin, searchOrigins } from "../../services/navigationOrigin.js";
import AppIcon from "../../components/AppIcon.vue";
import { getFloor, floorOptions, totalFloors } from "../../data/building.js";
import { readSession, saveCurrentPosition } from "../../services/session.js";
import { MAP_PAGE, openMainPage } from "../../services/mainPages.js";
import {
  estimateWifi,
  readConnectedWifi,
  matchAccessPoint,
  usableBssid,
  wifiErrorText,
} from "../../services/wifi.js";
import {
  createWifiMonitor,
  createWifiSample,
  wifiMark,
  markedWifiPoints,
  readWifiSamples,
  saveWifiSamples,
  formatWifiSampleReport,
  sampleLocation,
  WIFI_SAMPLE_LIMIT,
} from "../../services/wifiSampling.js";
let returnToDirectory = false;
const returnToAssistant = ref(false);
const owner = getCurrentInstance().proxy;
const saved = readSession();
const floor = ref(saved.position?.floor ?? 1);
const floorData = computed(() => getFloor(floor.value));
const selected = ref(saved.position?.id ?? "");
const map = ref(null),
  destination = ref(null),
  mapExpanded = ref(false);
const numbers = ref(false),
  panel = ref("home"),
  pointQuery = ref("");
const landmarks = floorOptions
  .flatMap(({ floor }) => {
    const level = getFloor(floor);
    return level.startPoints
      .filter(
        (p) =>
          p.id === level.defaultStartId ||
          p.id === "main-entry" ||
          p.id === "hall-center" ||
          p.kind === "lift",
      )
      .map((p) => ({
        floor,
        id: p.id,
        label: p.id === "main-entry" ? "主入口" : p.name,
      }));
  })
  .slice(0, 5);
const savedSpot =
  saved.position && getOrigin(getFloor(saved.position.floor), saved.position.id);
const optionsList = floorOptions.flatMap(({ floor }) => {
  const level = getFloor(floor);
  return [
    ...level.startPoints
      .filter((p) => getOrigin(level, p.id))
      .map((p) => ({ floor, id: p.id, label: p.name })),
    ...level.rooms.map((r) => ({
      floor,
      id: "room:" + r.id,
      label: r.code + "门口",
      hint: r.displayName || r.name,
      caption: roomLabel(r),
    })),
  ];
});
const pointFloors = [{ floor: 0, name: "全部楼层" }, ...floorOptions];
const pointFloor = ref(0);
const pointResults = computed(() =>
  searchOrigins(optionsList, pointQuery.value, pointFloor.value),
);
function leaveSelection() {
  uni.navigateBack({ fail: () => uni.reLaunch({ url: MAP_PAGE }) });
}
function pickPoint(item) {
  chooseFloor(item.floor);
  selectMapOrigin(item.id);
  panel.value = "map";
  uni.pageScrollTo({ scrollTop: 0, duration: 0 });
}
function home() {
  marking.value = false;
  stopMonitoring();
  samplingOpen.value = false;
  panel.value = "home";
  uni.pageScrollTo({ scrollTop: 0, duration: 0 });
}
const marking = ref(false),
  lastHotspot = ref(null),
  localPoints = computed(() =>
    markedWifiPoints(lastHotspot.value, samples.value).filter(
      (p) => !estimates.value.some((e) => e.floor === p.floor && e.point === p.id),
    ),
  );
function checkFloor(n) {
  chooseFloor(n);
  selected.value = "";
  panel.value = "map";
  uni.pageScrollTo({ scrollTop: 0, duration: 0 });
}
function beginMark() {
  if (!lastHotspot.value || locating.value) return;
  marking.value = true;
  pointFloor.value = 0;
  selected.value = pointQuery.value = "";
  panel.value = "list";
  uni.pageScrollTo({ scrollTop: 0, duration: 0 });
}
async function saveMark() {
  if (!marking.value || !selectedPoint.value || !lastHotspot.value || locating.value)
    return;
  const n = floor.value,
    point = selected.value;
  const request = ++lookup;
  locating.value = true;
  try {
    const info = await readConnectedWifi({
      interactive: true,
      active: () => request === lookup,
    });
    if (
      request !== lookup ||
      n !== floor.value ||
      point !== selected.value ||
      panel.value !== "map"
    )
      return;
    const row = wifiMark(info, n, point);
    if (!row || row.BSSID !== usableBssid(lastHotspot.value.BSSID)) {
      home();
      lastHotspot.value = null;
      estimates.value = [];
      locationStatus.value = "连接已变化，未保存标记。请在当前位置重新读取。";
      wifiAction.value = "retry";
      return;
    }
    loadSamples();
    const next = [...samples.value, row].slice(-WIFI_SAMPLE_LIMIT);
    if (sampleReadFailed.value || !saveWifiSamples(next)) {
      uni.showToast({ title: "标记保存失败，请重试", icon: "none" });
      return;
    }
    samples.value = next;
    home();
    locationStatus.value = "已保存标记。这个热点可能覆盖多处，请核对位置。";
  } catch (err) {
    if (request !== lookup) return;
    home();
    lastHotspot.value = null;
    estimates.value = [];
    locationStatus.value = err?.hint || "没能核对当前连接，未保存标记。请重新读取。";
    wifiAction.value = err?.action || "retry";
  } finally {
    if (request === lookup) locating.value = false;
  }
}
const locating = ref(false),
  locationStatus = ref(""),
  wifiAction = ref(""),
  estimates = ref([]);
let lookup = 0;
// #ifdef MP-WEIXIN
function afterWifiSetting(event) {
  if (event.detail?.authSetting?.["scope.userLocation"]) locateWifi();
}
let returningFromSettings = false;
onShow(() => {
  if (returningFromSettings) {
    returningFromSettings = false;
    if (panel.value === "home") locateWifi();
  }
});
function openWifiPermissions() {
  const fallback = () => {
    returningFromSettings = false;
    uni.showToast({ title: "请从手机设置中打开微信的位置权限", icon: "none" });
  };
  if (!wx.openAppAuthorizeSetting) return fallback();
  returningFromSettings = true;
  wx.openAppAuthorizeSetting({ fail: fallback });
}
// #endif
async function locateWifi() {
  if (locating.value) return;
  const request = ++lookup;
  locating.value = true;
  estimates.value = [];
  lastHotspot.value = null;
  locationStatus.value = "";
  wifiAction.value = "";
  try {
    const info = await readConnectedWifi({
      interactive: true,
      active: () => request === lookup,
    });
    if (request !== lookup) return;
    if (info?.SSID && info.SSID !== "jxnu_stu") {
      locationStatus.value = "当前网络不是 jxnu_stu。连接校园网后请重新读取。";
      wifiAction.value = "retry";
      return;
    }
    if (usableBssid(info?.BSSID) && info.SSID === "jxnu_stu")
      lastHotspot.value = { SSID: info.SSID, BSSID: info.BSSID };
    estimates.value = estimateWifi(info, undefined, { includeHints: true })
      .filter((item) => getFloor(item.floor).building.floor === item.floor)
      .sort((a, b) => a.floor - b.floor)
      .map((item) => ({
        ...item,
        point:
          item.point && getOrigin(getFloor(item.floor), item.point) ? item.point : null,
      }));
    locationStatus.value = !usableBssid(info?.BSSID)
      ? "微信没有返回热点编号，请检查手机和微信的位置权限。"
      : localPoints.value.length
        ? "你在这些位置连过同一热点。请核对楼层和附近门牌。"
        : !estimates.value.length
          ? lastHotspot.value
            ? "已连上 jxnu_stu。这个热点还没有现场记录，可以先标记你所在的位置。"
            : "已读到热点编号，暂时无法核对网络名称。请重新连接 jxnu_stu。"
          : estimates.value[0].ambiguous || estimates.value.length > 1
            ? "这个热点可能覆盖多层。候选按楼层排列，请对照楼层牌选择。"
            : estimates.value[0].single
              ? "该热点只有一次现场记录。请在地图上核对楼层和附近门牌。"
              : "可能在以下区域。请核对身边的标志，确认后才会更改起点。";
    if (!estimates.value.length && !localPoints.value.length) wifiAction.value = "retry";
  } catch (e) {
    if (request === lookup) {
      wifiAction.value = e?.action || "retry";
      locationStatus.value =
        e?.hint ||
        wifiErrorText([e?.errMsg, e?.errCode].filter(Boolean).join(" ")).replace(
          "开始记录",
          "Wi-Fi 定位",
        );
    }
  } finally {
    if (request === lookup) locating.value = false;
  }
}
function openWalk(item) {
  const zone = item.point?.startsWith("room:") ? item.point : item.zone;
  uni.navigateTo({
    url: MAP_PAGE + "?viewFloor=" + item.floor + "&walkZone=" + zone,
  });
}
function openWifi() {
  panel.value = "wifi";
  samplingOpen.value = true;
  uni.pageScrollTo({ scrollTop: 0, duration: 0 });
}
function openBuilding() {
  uni.navigateTo({ url: "/pages/building/building" });
}

const selectedPoint = computed(() => getOrigin(floorData.value, selected.value));
function pickOnMap(item) {
  if (item.blocked) return uni.showToast({ title: item.blocked, icon: "none" });
  if (item.room) selectMapRoom(item.room);
  else if (item.point) selectMapOrigin(item.point);
}
function selectMapOrigin(id) {
  if (getOrigin(floorData.value, id)) selected.value = id;
}
function selectMapRoom(id) {
  selectMapOrigin("room:" + id);
}
watch(mapExpanded, async () => {
  await nextTick();
  map.value?.resize();
});
onLoad((options) => {
  returnToDirectory = options?.returnTo === "directory";
  returnToAssistant.value = options?.returnTo === "assistant";
  if (!isGuest.value && options?.panel === "samples") {
    panel.value = "wifi";
    samplingOpen.value = true;
    allSamples.value = true;
  }
  const targetFloor = Number(options?.destinationFloor);
  const pointFloor = Number(options?.pointFloor);
  let pointFound = false;
  try {
    if (floorOptions.some((option) => option.floor === targetFloor)) {
      const id = decodeURIComponent(options.destinationId || "");
      destination.value = destinationFor(getFloor(targetFloor), id) || null;
    }
    if (floorOptions.some((option) => option.floor === pointFloor)) {
      const id = decodeURIComponent(options.pointId || "");
      if (getOrigin(getFloor(pointFloor), id)) {
        pointFound = true;
        floor.value = pointFloor;
        selected.value = id;
        panel.value = "map";
      }
    }
  } catch {
    uni.showToast({ title: "位置链接无效，请重新选择", icon: "none" });
    return;
  }
  if ((options?.destinationFloor || options?.destinationId) && !destination.value)
    uni.showToast({ title: "目的地已不可用，请重新选择", icon: "none" });
  else if ((options?.pointFloor || options?.pointId) && !pointFound)
    uni.showToast({ title: "起点已不可用，请重新选择", icon: "none" });
});

const samplingOpen = ref(false);
const loading = ref(false),
  monitoring = ref(false),
  wifiMessage = ref(""),
  wifiInfo = ref(null),
  wifiState = ref("idle"),
  candidate = ref(null),
  lastReadAt = ref(""),
  changeMessage = ref(""),
  storageMessage = ref(""),
  sampleReadFailed = ref(true),
  samples = ref([]);
function loadSamples() {
  if (!sampleReadFailed.value) return;
  sampleReadFailed.value = false;
  const previous = readWifiSamples(undefined, () => (sampleReadFailed.value = true));
  if (sampleReadFailed.value) return;
  const collected = samples.value;
  samples.value = [...previous, ...collected].slice(-WIFI_SAMPLE_LIMIT);
  if (collected.length) persistSamples();
}
loadSamples();
const sampleFloorNames = [
  "选择楼层",
  ...Array.from({ length: totalFloors }, (_, i) => `${i + 1}楼`),
];
const sampleZoneNames = ["选择区域", "东区", "西区", "中间区域"];
const sampleFloorIndex = ref(0),
  sampleZoneIndex = ref(0),
  sampleLandmark = ref("");
const annotation = computed(() => ({
  floor: sampleFloorIndex.value || null,
  zone: ["", "east", "west", "central"][sampleZoneIndex.value],
  landmark: sampleLandmark.value,
}));
const annotationNote = computed(() =>
  sampleFloorIndex.value && sampleZoneIndex.value
    ? `接下来的记录会标上“${sampleLocation(annotation.value)}”。`
    : "仅用于后续记录。",
);
const allSamples = ref(false);
const recentSamples = computed(() =>
  samples.value.slice(allSamples.value ? 0 : -5).reverse(),
);
const distinctAccessPoints = computed(
  () => new Set(samples.value.map((s) => s.BSSID).filter(Boolean)).size,
);
const signalText = computed(() =>
  Number.isFinite(wifiInfo.value?.signalStrength)
    ? String(wifiInfo.value.signalStrength)
    : "没读到",
);
let pendingAnnotation = {},
  previousBssid = "";
function formatTime(value) {
  const time = new Date(value);
  return `${time.getMonth() + 1}/${time.getDate()} ${[time.getHours(), time.getMinutes(), time.getSeconds()].map((n) => String(n).padStart(2, "0")).join(":")}`;
}
function recordSample(info, error = "") {
  const sample = createWifiSample(info, pendingAnnotation, Date.now(), error);
  samples.value = [...samples.value, sample].slice(-WIFI_SAMPLE_LIMIT);
  lastReadAt.value = sample.capturedAt;
  persistSamples();
}
function persistSamples() {
  if (sampleReadFailed.value) return;
  const retrying = !!storageMessage.value;
  storageMessage.value = saveWifiSamples(samples.value)
    ? ""
    : "这次没能保存记录。离开页面前，请先复制一份。";
  if (retrying && !storageMessage.value)
    uni.showToast({ title: "Wi-Fi 记录已保存", icon: "none" });
}
const monitor = createWifiMonitor({
  onReading() {
    loading.value = true;
    candidate.value = null;
    pendingAnnotation = { ...annotation.value };
  },
  onResult(info) {
    loading.value = false;
    wifiInfo.value = info;
    recordSample(info);
    const key = usableBssid(info?.BSSID);
    changeMessage.value = key
      ? previousBssid
        ? key === previousBssid
          ? "还连着上次的热点"
          : `上次连的是 ${previousBssid}`
        : "这是第一条记录"
      : "这次没读到热点编号";
    if (key) previousBssid = key;
    const areas = estimateWifi(info, undefined, { includeHints: true }).sort(
      (a, b) => a.floor - b.floor,
    );
    const known = matchAccessPoint(key);
    const found = known || areas[0];
    candidate.value =
      areas.length > 1
        ? null
        : known ||
          (areas.length === 1 && found.point ? { ...found, startId: found.point } : null);
    wifiState.value = found ? "matched" : "unmapped";
    wifiMessage.value = found
      ? areas.length > 1
        ? "这个热点可能覆盖多层，请对照楼层牌确认。" +
          areas.map((v) => v.label).join("、")
        : found.single
          ? `仅在${found.label}记录过一次，请核对楼层和附近门牌。`
          : `你可能在${found.label}。看看周围的标志，确认一下。`
      : key
        ? "还不能用这个 Wi-Fi 确定位置。按你填写的楼层和区域记录。"
        : "没读到热点编号。请检查 Wi-Fi 连接和手机权限。";
  },
  onError(error) {
    stopMonitoring();
    wifiInfo.value = null;
    candidate.value = null;
    wifiState.value = "error";
    wifiMessage.value =
      error?.errMsg ||
      error?.message ||
      "没读到 Wi-Fi 信息。请检查网络连接和微信权限，再试一次。";
    recordSample({}, wifiMessage.value);
  },
});
function stopMonitoring() {
  lookup++;
  locating.value = false;
  monitor.stop();
  monitoring.value = false;
  loading.value = false;
  candidate.value = null;
}
function toggleMonitoring() {
  if (monitoring.value) return stopMonitoring();
  if (sampleReadFailed.value) loadSamples();
  previousBssid = "";
  candidate.value = null;
  wifiInfo.value = null;
  wifiMessage.value = "";
  lastReadAt.value = "";
  wifiState.value = "idle";
  monitoring.value = true;
  monitor.start();
}
function clearSamples() {
  uni.showModal({
    title: "清空记录？",
    content:
      "这台设备上的 Wi-Fi 记录和热点标记都会删除。如果正在记录，也会一起停止。你确认过的位置会保留。",
    confirmText: "清空",
    confirmColor: "#ac4328",
    success({ confirm }) {
      if (!confirm) return;
      stopMonitoring();
      if (!saveWifiSamples([]))
        return uni.showToast({ title: "清空失败，请重试", icon: "none" });
      samples.value = [];
      lastHotspot.value = null;
      locationStatus.value = "";
      storageMessage.value = "";
      allSamples.value = false;
      uni.showToast({ title: "已清空记录", icon: "none" });
    },
  });
}
function copySamples() {
  uni.setClipboardData({
    data: formatWifiSampleReport(samples.value),
    success: () => uni.showToast({ title: "Wi-Fi 记录已复制", icon: "none" }),
    fail: () => uni.showToast({ title: "复制失败，请重试", icon: "none" }),
  });
}
onHide(stopMonitoring);
onUnload(stopMonitoring);
onBeforeUnmount(stopMonitoring);
function backToMap() {
  stopMonitoring();
  if (typeof getCurrentPages !== "function") return uni.reLaunch({ url: MAP_PAGE });
  return openMainPage(MAP_PAGE);
}
function chooseFloor(number) {
  if (floor.value === number) return;
  floor.value = number;
  selected.value = "";
}
function confirm() {
  if (!selectedPoint.value)
    return uni.showToast({ title: "请先选择当前位置", icon: "none" });
  const room = destination.value;
  const target = room ? { floor: room.floor, roomId: room.id } : null;
  if (saveCurrentPosition(floor.value, selected.value, target)) {
    interactionHaptic();
    if (returnToAssistant.value) {
      owner.getOpenerEventChannel?.()?.emit?.("positionConfirmed");
      return uni.navigateBack();
    }
    if (returnToDirectory) return uni.navigateBack();
    if (room) uni.redirectTo({ url: "/pages/navigation/navigation" });
    else if (
      saved.destinationConfirmed &&
      typeof getCurrentPages === "function" &&
      getCurrentPages().slice(-2)[0]?.route === "pages/navigation/navigation"
    )
      uni.navigateBack();
    else backToMap();
  }
}

function confirmCandidate() {
  const found = candidate.value;
  const candidateFloor = Number(found?.floor || floor.value);
  if (
    found &&
    floorOptions.some((f) => f.floor === candidateFloor) &&
    getOrigin(getFloor(candidateFloor), found.startId)
  ) {
    chooseFloor(candidateFloor);
    selected.value = found.startId;
    confirm();
  } else uni.showToast({ title: "请在地图上另选起点", icon: "none" });
}
</script>
<style scoped>
.sample-history .clear-samples {
  color: #a33e26;
  margin-top: 8px;
}
.wifi-estimate {
  margin: 8px 0 16px;
  padding: 14px;
  border-radius: 14px;
  background: #f0f4ef;
  color: #456459;
  font-size: 13px;
  line-height: 1.5;
}
.wifi-choice {
  display: flex;
  gap: 8px;
  align-items: center;
  margin-top: 12px;
  font-weight: 600;
}
.wifi-choice text {
  flex: 1;
}
.wifi-choice button {
  font-size: 12px;
  background: #fff;
  color: #285a50;
  padding: 0 8px;
  border-radius: 8px;
  line-height: 34px;
}
.wifi-card {
  margin-top: 14rpx;
  background: var(--surface);
}
.wifi-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 8px;
}
.wifi-icon {
  width: 88rpx;
  height: 88rpx;
  border-radius: 24rpx;
  color: var(--ink-secondary);
  background: var(--accent-soft);
  display: flex;
  justify-content: center;
  align-items: center;
}
.wifi-title {
  font-size: 18px;
  font-weight: 600;
  margin: 26rpx 0 15rpx;
  text-align: center;
}
.wifi-button {
  margin-top: 28rpx;
}
.wifi-result {
  margin-top: 24rpx;
  color: var(--destination-ink);
  background: var(--destination-soft);
  border-radius: 14rpx;
  padding: 20rpx;
}
.sampling-label {
  margin-top: 24rpx;
  font-size: 14px;
  font-weight: 600;
}
.sample-pickers {
  display: flex;
  gap: 16rpx;
  margin-top: 16rpx;
}
.sample-pickers picker {
  flex: 1;
  min-width: 0;
}
.sample-picker {
  padding: 11px 8px;
  border-radius: var(--radius-control);
  background: var(--surface-raised);
  font-size: 14px;
  text-align: center;
}
.sample-landmark {
  flex: none;
  width: 100%;
  margin-top: 16rpx;
  padding: 0 12px;
  border: 1px solid var(--line);
  border-radius: 14rpx;
}
.sampling-note,
.sampling-status {
  margin-top: 14rpx;
  color: var(--ink-muted);
}
.sample-history {
  border-top: 1px solid var(--line);
  margin-top: 24rpx;
}
.sample-row {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
  padding: 16rpx 0;
  border-bottom: 1px solid var(--line);
  font-size: 13px;
  line-height: 1.6;
  overflow-wrap: anywhere;
  color: var(--ink-muted);
}
.wifi-detail .bssid {
  color: var(--ink);
  font-weight: 600;
}
.wifi-detail {
  margin-top: 18rpx;
  display: flex;
  flex-direction: column;
  gap: 8rpx;
  color: var(--ink-muted);
  font-size: 13px;
  overflow-wrap: anywhere;
}
.origin-card {
  margin-top: 6px;
  padding: 0;
  overflow: hidden;
}
.map-toolbar {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  background: var(--surface);
}
.map-toolbar .floor-tabs {
  flex: none;
  flex-wrap: wrap;
  max-width: 100%;
  margin: 0;
  padding: 2px;
  gap: 3px;
  border-radius: var(--radius-control);
  background: var(--surface-raised);
}
.location-map {
  position: relative;
}
.map-instruction {
  display: flex;
  align-items: center;
  flex: none;
  white-space: nowrap;
  min-height: 40px;
  font-weight: 650;
  font-size: 12px;
  line-height: 1.45;
  color: var(--ink-muted);
  text-align: right;
}
.map-reset {
  flex: none;
  width: 40px;
  height: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--accent);
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
}
.selection-footer {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px;
  border-top: 1px solid var(--line);
  background: var(--surface);
}
.selection-caption {
  flex: 1;
  min-width: 0;
  display: flex;
  gap: 8px;
  align-items: center;
  color: var(--ink);
}
.selection-caption > view:last-child {
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.selection-caption text:first-child {
  font-size: 15px;
  font-weight: 600;
}
.selection-caption text:last-child {
  font-size: 13px;
  color: var(--ink-muted);
  line-height: 1.6;
}
.selection-footer .confirm {
  flex: none;
  white-space: nowrap;
  width: auto;
  max-width: 100%;
  margin: 0;
  min-height: 46px;
  padding: 6px 10px;
  font-size: 14px;
}
.selection-footer .confirm[disabled] {
  background: var(--surface-raised);
  color: var(--ink-disabled);
}
.location-page.map-expanded {
  animation: none;
  transform: none;
}
.map-expanded .origin-card {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 30;
  margin: 0;
  border-radius: 0;
  border: 0;
  display: flex;
  flex-direction: column;
  padding-bottom: env(safe-area-inset-bottom);
}
.map-expanded .origin-card .location-map {
  flex: 1;
  height: auto;
  max-height: none;
  min-height: 0;
}
.map-expanded .selection-footer {
  flex-shrink: 0;
}
.map-expanded .map-toolbar {
  flex-shrink: 0;
}

.floor-tabs {
  display: flex;
}
.floor-tabs button {
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 44px;
  min-height: 44px;
  padding: 0 8px;
  font-size: 14px;
  border-radius: 8px;
  color: var(--ink-muted);
}
.floor-tabs button.active {
  background: var(--accent);
  color: var(--surface);
}
.selection-pin {
  flex: none;
  width: 34px;
  height: 34px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  background: var(--surface-raised);
  color: var(--ink-secondary);
}
.selection-pin.marked {
  background: var(--position-soft);
  color: var(--position);
  animation: pin-settle var(--motion-enter, 240ms) var(--motion-ease) both;
}
@keyframes pin-settle {
  0% {
    transform: scale(0.9);
  }
  65% {
    transform: scale(1.04);
  }
  100% {
    transform: scale(1);
  }
}
@media (max-width: 380px) {
  .selection-footer {
    gap: 8px;
  }
  .selection-caption text:first-child {
    font-size: 14px;
  }
  .selection-caption text:last-child {
    font-size: 12px;
    line-height: 1.45;
  }
}
@media (max-width: 350px) {
  .map-toolbar {
    padding: 8px 4px;
    gap: 5px;
  }
  .selection-pin {
    display: none;
  }
}

.location-page {
  padding: 0 19px calc(72px + env(safe-area-inset-bottom));
}
.page-row,
.locate-sub,
.locate-row,
.location-banner,
.point-search {
  display: flex;
  align-items: center;
}
.page-row {
  height: 70px;
  justify-content: space-between;
  font-size: 24px;
  font-weight: 700;
}
.page-row button,
.point-filters button,
.point-search button,
.locate-sub button {
  display: flex;
  align-items: center;
  justify-content: center;
}
.page-row button,
.locate-sub button {
  font-size: 14px;
  font-weight: 550;
  min-height: 42px;
  padding: 0 4px;
}
.location-banner {
  padding: 16px 18px;
  position: relative;
  gap: 16px;
  border-radius: 19px;
  background: #f1f0ec;
  isolation: isolate;
  overflow: hidden;
}
.location-banner:after {
  content: "";
  position: absolute;
  right: -10px;
  bottom: -70px;
  width: 137px;
  height: 137px;
  border-radius: 50%;
  border: 1px solid #e1ded8;
  box-shadow:
    0 0 0 18px #f1f0ec,
    0 0 0 19px #e5e2dd;
  z-index: -1;
}
.location-banner text {
  font-size: 13px;
  color: var(--ink-muted);
}
.location-banner > view > view {
  font-size: 18px;
  font-weight: 650;
  color: var(--ink-secondary);
  margin-top: 3px;
}
.locate-title {
  font-size: 18px;
  font-weight: 660;
  margin: 13px 0 3px;
}
.locate-row {
  min-height: 65px;
  border-bottom: 1px solid var(--line);
  gap: 14px;
  width: 100%;
  text-align: left;
  font-size: 16px;
  font-weight: 580;
}
.locate-row > view {
  flex: 1;
  min-width: 0;
}
.locate-row > view > text {
  display: block;
  font-size: 13px;
  color: var(--ink-muted);
  font-weight: 430;
  margin-top: 3px;
}
.locate-row.landmark {
  min-height: 57px;
}
.landmark > text {
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 650;
  width: 44px;
  height: 44px;
  border-radius: 12px;
  background: var(--surface-raised);
  color: var(--ink-secondary);
}
.locate-sub {
  height: 56px;
  justify-content: space-between;
  position: relative;
}
.locate-sub button {
  min-width: 40px;
}
.locate-sub > text {
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  white-space: nowrap;
  font-size: 18px;
  font-weight: 650;
}
.point-search {
  height: 49px;
  background: #f5f4f1;
  padding: 0 14px;
  gap: 10px;
  border-radius: 14px;
  margin-bottom: 10px;
}
.point-search button {
  flex: none;
  color: var(--accent);
  font-size: 14px;
  min-height: 42px;
}
.point-filters {
  display: flex;
  flex-wrap: wrap;
  padding: 3px;
  background: var(--surface-raised);
  border-radius: 13px;
  gap: 3px;
}
.point-filters button {
  flex: 1 0 80px;
  padding: 0 8px;
  min-height: 41px;
  border-radius: 10px;
  font-size: 15px;
}
.point-filters button.active {
  background: var(--surface);
  color: var(--accent);
  font-weight: 650;
  box-shadow: 0 1px 4px #3826171c;
}
.location-page .page-copy {
  font-size: 14px;
}
.location-page .location-map {
  background:
    radial-gradient(#e3e0da 0.65px, transparent 0.8px) 0 0/17px 17px,
    var(--map-bg);
  height: clamp(295px, calc(100vh - 258px - env(safe-area-inset-bottom)), 685px);
  height: clamp(295px, calc(100dvh - 258px - env(safe-area-inset-bottom)), 685px);
}
@media (max-height: 700px) {
  .page-row {
    height: 55px;
  }
  .locate-row {
    min-height: 60px;
  }
  .locate-row.landmark {
    min-height: 52px;
  }
  .locate-title {
    margin-top: 10px;
  }
}
/* #ifdef MP-WEIXIN */
.location-page,
.map-expanded .origin-card {
  padding-top: var(--menu-bottom);
}
.location-page .location-map {
  height: clamp(
    260px,
    calc(100vh - 258px - var(--menu-bottom) - env(safe-area-inset-bottom)),
    685px
  );
}
/* #endif */
</style>
