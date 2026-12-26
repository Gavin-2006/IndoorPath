<template>
  <view
    v-if="allowed"
    @touchstart="recordActivity"
    @tap="recordActivity"
    :class="{ 'assistant-layout': searchMode === 'assistant' }"
  >
    <view
      :style="motionStyle"
      class="page search-page"
      :class="{ 'assistant-page': searchMode === 'assistant' }"
    >
      <view class="finder-top">
        <button aria-label="返回" @click="goBack"><GuideIcon name="back" /></button>
        <view
          class="search-modes"
          :class="{ 'directory-active': searchMode === 'directory' }"
        >
          <button
            :class="{ active: searchMode === 'assistant' }"
            :aria-pressed="searchMode === 'assistant'"
            @click="searchMode = 'assistant'"
          >
            <GuideIcon
              name="spark"
              :color="searchMode === 'assistant' ? '#ac4328' : '#69665f'"
              :size="16"
            /><text>AI 问路</text>
          </button>
          <button
            :class="{ active: searchMode === 'directory' }"
            :aria-pressed="searchMode === 'directory'"
            @click="openDirectory"
          >
            <text>房间目录</text>
          </button>
        </view>
        <button
          v-if="isMember && searchMode === 'assistant'"
          aria-label="新对话"
          @click="assistant?.reset()"
        >
          <GuideIcon name="edit" />
        </button>
        <button v-else-if="isMember" aria-label="我的收藏" @click="openSaved">
          <GuideIcon name="save" />
        </button>
        <button v-else aria-label="新手指引" @click="startGuide">
          <GuideIcon name="info" />
        </button>
      </view>
      <!-- WeChat ignores v-show on a virtualHost. Hide the real container
           to keep the draft and the current thread mounted across tabs. -->
      <view
        v-if="assistantMounted"
        class="assistant-host"
        :class="{ 'assistant-hidden': searchMode !== 'assistant' }"
      >
        <SearchAssistant
          ref="assistant"
          :active="visible && searchMode === 'assistant'"
          @choose="choose"
          @directory="showAllRooms"
      /></view>
      <view v-if="directoryMounted" v-show="searchMode === 'directory'">
        <view class="search-head">
          <view class="search-heading">
            <view class="page-title">找房间</view>
            <text>{{ buildingLabel }}</text>
          </view>
          <view class="search-input">
            <AppIcon name="search" :size="20" />
            <input
              class="visitor-field"
              v-model="query"
              @input="recordActivity"
              aria-label="搜索房间号或用途"
              placeholder="输入房间号或名称"
              confirm-type="search"
            />
            <button v-if="query" @click="query = ''">清除</button>
          </view>
        </view>
        <view v-if="catalogNotice || searchIssue" class="directory-notice" role="status">
          <view v-if="catalogNotice">{{ catalogNotice }}</view>
          <view v-if="searchIssue">{{ searchIssue }}</view>
        </view>
        <view class="directory-controls">
          <view class="filters floor-filters"
            ><button
              :class="{ active: floor === 0 }"
              :aria-pressed="floor === 0"
              @click="floor = 0"
            >
              全部楼层</button
            ><button
              v-for="option in floorOptions"
              :key="option.floor"
              :class="{ active: floor === option.floor }"
              :aria-pressed="floor === option.floor"
              @click="floor = option.floor"
            >
              {{ option.name }}
            </button></view
          >
          <view class="filters zone-filters"
            ><button
              v-for="item in filters"
              :key="item.id"
              :class="{ active: zone === item.id }"
              :aria-pressed="zone === item.id"
              @click="zone = item.id"
            >
              {{ item.text }}
            </button></view
          >
        </view>
        <button v-if="nearby" class="nearby-origin" @click="chooseOrigin">
          <GuideIcon name="locate" color="#28614f" :size="18" />
          <text>{{
            nearby.origin
              ? "从" + nearby.origin + "出发 · 同层优先"
              : "选起点看最近的房间"
          }}</text>
          <GuideIcon name="forward" :size="15" />
        </button>
        <view class="row results-head"
          ><text>{{ query ? "搜索结果" : "全部房间" }} · {{ results.length }}</text>
          <button
            v-if="query || floor || zone !== 'all'"
            class="reset-search"
            @click="resetFilters"
          >
            清除筛选
          </button></view
        >
        <view v-if="results.length" class="directory">
          <view v-for="room in visibleRooms" :key="roomKey(room)" class="directory-entry">
            <button class="room-result" @click="choose(room, answerMatches?.guideStart)">
              <view class="result-icon" :class="room.zone">{{ room.floor }}F</view>
              <view class="result-info">
                <view
                  >{{ room.code
                  }}{{ room.plateCode ? " · 门牌 " + room.plateCode : "" }}</view
                >
                <text
                  >{{ room.zoneName }} ·
                  {{
                    room.name !== room.code
                      ? roomLabel(room)
                      : room.purpose || room.tags[0]
                  }}{{
                    room.purpose && room.name !== room.code && room.name !== room.purpose
                      ? " · " + room.purpose
                      : ""
                  }}</text
                >
              </view>
            </button>
            <FavoriteRoomButton v-if="isMember" :room="room" icon-only />
          </view>
        </view>
        <button
          v-if="moreRooms"
          class="secondary-button directory-more"
          @click="showMoreRooms"
        >
          查看更多房间
        </button>
        <view v-if="!results.length" class="search-empty card">
          <view class="empty-search-icon"><AppIcon name="search" :size="28" /></view>
          <view>没找到房间</view>
          <text>{{ emptyHint }}</text>
          <button class="secondary-button" @click="resetFilters">查看全部房间</button>
        </view>
      </view>
    </view>
    <BottomNav
      active="search"
      class="search-bottom"
      :fixed="searchMode === 'directory'"
    />
  </view>
</template>
<script setup>
import { roomLabel } from "../../services/roomLabel.js";
import { usePageAccess } from "../../services/pageAccess.js";
const allowed = usePageAccess();
import { personalStorage } from "../../services/personalStorage.js";
import { isMember, recordActivity, startGuide } from "../../services/account.js";
import { scopedKey } from "../../data/catalogSnapshot.js";

import { useInteraction } from "../../services/interaction.js";
const { motionStyle } = useInteraction();
import { computed, getCurrentInstance, ref, watch } from "vue";
import { syncPassages } from "../../services/passages.js";
import { onHide, onLoad, onReady, onShow } from "@dcloudio/uni-app";
import GuideIcon from "../../components/GuideIcon.vue";
import AppIcon from "../../components/AppIcon.vue";
import BottomNav from "../../components/BottomNav.vue";
import FavoriteRoomButton from "../../components/FavoriteRoomButton.vue";
import SearchAssistant from "../../components/SearchAssistant.vue";
import { nearbyToilets } from "../../services/nearby.js";
import { readSession } from "../../services/session.js";
import { catalogNotice, liveCatalog } from "../../services/catalogSync.js";
import { searchRooms } from "../../services/routing.js";
import { isDestination } from "../../data/navigationRestrictions.js";
import { getFloor, floorOptions, buildingLabel, zones } from "../../data/building.js";
const assistant = ref(null),
  searchSession = ref({});
function openSaved() {
  if (!isMember.value) return;
  uni.navigateTo({ url: "/pages/profile/profile?panel=favorites" });
}
function goBack() {
  uni.navigateBack({ fail: () => uni.reLaunch({ url: "/pages/index/index" }) });
}
const searchIssue = ref("");
let savedSearch = {};
try {
  savedSearch = personalStorage.getStorageSync(scopedKey("indoorpath-search-v1")) || {};
} catch {
  searchIssue.value = "上次的搜索条件读取失败，请重新选择。";
}
const floor = ref(
  floorOptions.some((o) => o.floor === savedSearch.floor) ? savedSearch.floor : 0,
);
const searchMode = ref(savedSearch.mode === "directory" ? "directory" : "assistant");
const query = ref(typeof savedSearch.query === "string" ? savedSearch.query : ""),
  zone = ref(zones.some((z) => z.id === savedSearch.zone) ? savedSearch.zone : "all");
const emptyHint = computed(() => {
  if (floor.value || zone.value !== "all") return "换个楼层或区域试试。";
  return /^\d+$/.test(query.value.trim())
    ? "请核对房间号，或搜房间名。"
    : "试试只输入数字。";
});
const page = getCurrentInstance().proxy;
const ready = ref(false);
const visible = ref(false);
const modeReady = ref(false);
const assistantMounted = ref(false);
const directoryMounted = ref(false);
const roomBatch = 12;
const roomLimit = ref(roomBatch);
const answerMatches = ref(null);
let openedFromFavorites = false;

onLoad((options) => {
  if (options?.entry === "assistant") searchMode.value = "assistant";
  if (options?.entry === "directory") {
    openedFromFavorites = true;
    resetFilters();
    const n = Number(options.floor);
    if (floorOptions.some((o) => o.floor === n)) floor.value = n;
    try {
      query.value = decodeURIComponent(options.q || "");
    } catch {
      searchIssue.value = "链接中的搜索词无效，请重新输入。";
    }
    searchMode.value = "directory";
  }
  if (options?.entry === "favorites") {
    openedFromFavorites = true;
    resetFilters();
    searchMode.value = "directory";
  }
  modeReady.value = true;
});
onReady(() => {
  ready.value = true;
});
onShow(() => {
  void syncPassages();
  searchSession.value = readSession();
  visible.value = true;
});
onHide(() => {
  visible.value = false;
});
watch([modeReady, searchMode], ([loaded, mode]) => {
  if (!loaded) return;
  if (mode === "assistant") assistantMounted.value = true;
  else directoryMounted.value = true;
});
// A complete door plate is more specific than the floor the visitor opened.
watch(query, (value) => {
  const code = value.trim().replace(/\s+/g, "");
  if (!/^[东西]?\d{4}$/.test(code)) return;
  const matches = floorOptions.flatMap(({ floor: n }) =>
    directoryFloor(n).rooms.filter(
      (r) =>
        isDestination(r) && (r.code === code || r.code.replace(/^[东西]/, "") === code),
    ),
  );
  if (!matches.length) return;
  if (floor.value && !matches.some((r) => r.floor === floor.value))
    floor.value = matches.every((r) => r.floor === matches[0].floor)
      ? matches[0].floor
      : 0;
  if (zone.value !== "all" && !matches.some((r) => r.zone === zone.value))
    zone.value = "all";
});
watch([floor, query, zone], () => {
  if (answerMatches.value && answerMatches.value.question !== query.value)
    answerMatches.value = null;
  roomLimit.value = roomBatch;
});
watch([floor, query, zone, searchMode], () => {
  if (
    openedFromFavorites ||
    !modeReady.value ||
    answerMatches.value?.question === query.value
  )
    return;
  try {
    personalStorage.setStorageSync(scopedKey("indoorpath-search-v1"), {
      floor: floor.value,
      query: query.value,
      zone: zone.value,
      mode: searchMode.value,
    });
    searchIssue.value = "";
  } catch {
    searchIssue.value = "搜索条件未能保存，仍可继续查找。";
  }
});
const filters = [{ id: "all", text: "全部分区" }, ...zones];
function chooseOrigin() {
  uni.navigateTo({ url: "/pages/location/location?returnTo=directory" });
}
const nearby = computed(() =>
  /卫生间|厕所|洗手间|盥洗室|^wc$/i.test(query.value)
    ? nearbyToilets(query.value, searchSession.value)
    : null,
);
function directoryFloor(n) {
  return liveCatalog.value?.floors.find((f) => f.building.floor === n) ?? getFloor(n);
}
const results = computed(() =>
  answerMatches.value?.question === query.value && !nearby.value
    ? answerMatches.value.rooms.filter(
        (r) =>
          (!floor.value || floor.value === r.floor) &&
          (zone.value === "all" || zone.value === r.zone),
      )
    : nearby.value
      ? nearby.value.rooms.filter(
          (r) =>
            (!floor.value || floor.value === r.floor) &&
            (zone.value === "all" || r.zone === zone.value),
        )
      : floor.value === 0
        ? floorOptions.flatMap((f) =>
            searchRooms(query.value, zone.value, directoryFloor(f.floor)),
          )
        : searchRooms(query.value, zone.value, directoryFloor(floor.value)),
);
const visibleRooms = computed(() =>
  directoryMounted.value ? results.value.slice(0, roomLimit.value) : [],
);
const moreRooms = computed(() => roomLimit.value < results.value.length);
function showMoreRooms() {
  if (moreRooms.value) roomLimit.value += roomBatch;
}
function roomKey(room) {
  return `${room.floor}:${room.id}`;
}
watch(
  [visibleRooms, ready, visible, directoryMounted, searchMode],
  async ([_rooms, isReady, isVisible, mounted, mode], _previous, onCleanup) => {
    if (!isReady || !isVisible || !mounted || mode !== "directory" || !moreRooms.value)
      return;
    let observer;
    let cancelled = false;
    onCleanup(() => {
      cancelled = true;
      observer?.disconnect();
    });
    // #ifdef MP-WEIXIN
    if (typeof wx !== "undefined") await new Promise((resolve) => wx.nextTick(resolve));
    // #endif
    if (cancelled) return;
    observer = uni.createIntersectionObserver?.(page, { thresholds: [0.01] });
    observer?.relativeToViewport({ bottom: 150 }).observe(".directory-more", (entry) => {
      if (!cancelled && entry.intersectionRatio > 0) showMoreRooms();
    });
  },
  { flush: "post" },
);
function resetFilters() {
  answerMatches.value = null;
  query.value = "";
  zone.value = "all";
  floor.value = 0;
}
// Apply the new overview once. Keep any subsequent manual filter changes.
let lastInventoryKey = "";
function openDirectory() {
  const inventory = assistant.value?.latestInventory?.();
  if (inventory && inventory.key !== lastInventoryKey) {
    lastInventoryKey = inventory.key;
    if (inventory.selection) return showAllRooms(inventory.selection);
    resetFilters();
    floor.value = inventory.floor || 0;
    zone.value = inventory.zone;
    query.value = inventory.purpose;
  }
  searchMode.value = "directory";
}
function showAllRooms(answer) {
  resetFilters();
  roomLimit.value = roomBatch;
  if (answer?.rooms?.length) {
    query.value = answer.question;
    answerMatches.value = answer;
  }
  searchMode.value = "directory";
}
function choose(room, directoryStart) {
  const hint = room.guideStart ?? directoryStart;
  const extra = hint?.id
    ? "&from=assistant&originFloor=" +
      hint.floor +
      "&origin=" +
      encodeURIComponent(hint.id) +
      "&method=" +
      hint.travelMode
    : "";
  uni.navigateTo({
    url: `/pages/room/room?floor=${room.floor}&id=${encodeURIComponent(room.id)}` + extra,
  });
}
</script>
<style scoped>
.directory-entry {
  display: flex;
  align-items: center;
  border-bottom: 1px solid var(--line);
}
.directory-entry .room-result {
  flex: 1;
  min-width: 0;
  border-bottom: 0;
}
.results-head .reset-search,
.search-input button {
  display: flex;
  align-items: center;
  justify-content: center;
}
.results-head .reset-search {
  min-height: 36px;
  font-size: 13px;
  font-weight: 530;
  color: var(--accent);
}
.nearby-origin {
  background: #edf4ef;
  color: #296052;
  display: flex;
  align-items: center;
  gap: 8px;
  text-align: left;
  width: 100%;
  border-radius: 12px;
  min-height: 46px;
  margin: 12px 0;
  padding: 10px 12px;
  font-size: 13px;
}
.nearby-origin > text {
  flex: 1;
}
.search-page {
  padding: 12px 16px calc(80px + env(safe-area-inset-bottom));
}
.assistant-layout {
  display: flex;
  flex-direction: column;
  max-width: var(--content-width);
  height: 100vh;
  height: 100dvh;
  /* #ifdef H5 */
  height: calc(100vh - var(--window-top, 0px));
  height: calc(100dvh - var(--window-top, 0px));
  /* #endif */
  margin: 0 auto;
  overflow: hidden;
  background: var(--canvas);
}
.assistant-host {
  display: flex;
  flex-direction: column;
  flex: 1 1 0;
  min-height: 0;
}
.assistant-host.assistant-hidden {
  display: none;
}
.assistant-page {
  /* A transformed page clips fixed photo and effort overlays above the tab bar. */
  animation: none;
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  width: 100%;
  min-height: 0;
  padding-bottom: 8px;
}
.search-bottom {
  flex-shrink: 0;
}
.search-modes {
  position: relative;
  display: flex;
  flex-shrink: 0;
  padding: 3px;
  margin-bottom: 16px;
  border-radius: 12px;
  background: var(--surface-raised);
}
.search-modes::before {
  content: "";
  position: absolute;
  top: 3px;
  bottom: 3px;
  left: 3px;
  width: calc(50% - 3px);
  border-radius: 9px;
  background: var(--surface);
  box-shadow: 0 1px 4px rgba(56, 38, 23, 0.12);
  transition: transform var(--motion-enter, 240ms) var(--motion-ease);
  pointer-events: none;
}
.search-modes.directory-active::before {
  transform: translateX(100%);
}
.search-modes button {
  position: relative;
  flex: 1 1 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-height: 44px;
  padding: 5px;
  border-radius: 9px;
  color: var(--ink-muted);
  font-size: 14px;
  text-align: center;
}
.search-modes .active {
  color: var(--accent);
  font-weight: 680;
}
.directory-notice {
  color: #864520;
  background: var(--accent-soft);
  border-radius: var(--radius-control);
  font-size: 13px;
  line-height: 1.55;
  padding: 9px 12px;
  margin-top: 10px;
}
.search-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 12px 24px;
  padding: 4px 0 16px;
}
.search-heading {
  flex: 1 0 188px;
}
.search-heading text {
  color: var(--ink-muted);
  font-size: 14px;
}
.search-input {
  display: flex;
  flex: 2 1 280px;
  align-items: center;
  gap: 9px;
  min-width: 0;
  min-height: 51px;
  padding: 0 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: var(--surface);
  color: var(--accent);
  transition: border-color var(--motion-short, 120ms) ease;
}
.search-input:focus-within {
  border-color: var(--accent);
}
.search-input button {
  flex: none;
  min-height: 44px;
  color: var(--accent);
  font-size: 14px;
}
.directory-controls {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 18px;
  align-items: center;
  margin-bottom: 8px;
}
.filters {
  display: flex;
  align-items: center;
  gap: 4px;
}
.floor-filters {
  display: grid;
  grid-template-columns: 1.65fr repeat(4, minmax(0, 1fr));
  flex: 1 0 100%;
  box-sizing: border-box;
  width: 100%;
  padding: 3px;
  border-radius: 11px;
  background: var(--surface-raised);
}
.filters button {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0 8px;
  color: var(--ink-muted);
  font-size: 14px;
}
.floor-filters button:first-child {
  grid-row: span 2;
  align-self: stretch;
}
.floor-filters button {
  width: 100%;
  white-space: nowrap;
  padding: 0;
  border-radius: 8px;
}
.floor-filters .active {
  box-shadow: 0 1px 4px rgba(56, 38, 23, 0.12);
  background: var(--surface);
  color: var(--accent);
  font-weight: 680;
}
.zone-filters button {
  border-bottom: 2px solid transparent;
}
.zone-filters .active {
  border-color: var(--accent);
  color: var(--accent);
  font-weight: 680;
}
.results-head {
  margin: 0 0 8px;
  font-size: 16px;
  font-weight: 680;
}
.results-head text:last-child {
  color: var(--ink-muted);
  font-size: 13px;
  font-weight: 500;
}
.directory {
  overflow: hidden;
  border-radius: var(--radius-panel);
  background: var(--surface);
}
.room-result {
  display: flex;
  align-items: center;
  gap: 11px;
  width: 100%;
  min-height: 68px;
  padding: 11px 13px;
  color: var(--accent);
  text-align: left;
}
.room-result + .room-result {
  border-top: 1px solid var(--line);
}
.directory-more {
  width: 100%;
  margin-top: 8px;
}
.result-icon {
  display: flex;
  flex: none;
  justify-content: center;
  align-items: center;
  width: 42px;
  height: 42px;
  border-radius: 8px;
  background: var(--west);
  color: var(--west-ink);
  font-family: var(--font-mono);
  font-size: 15px;
  font-weight: 700;
}
.result-icon.east {
  background: var(--east);
  color: var(--east-ink);
}
.result-info {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
.result-info > view {
  color: var(--ink);
  font-size: 18px;
  font-weight: 680;
  line-height: 1.35;
}
.result-info > text {
  display: block;
  margin-top: 2px;
  color: var(--ink-muted);
  font-size: 13px;
  line-height: 1.5;
}
.search-empty {
  padding: 24px 18px;
  text-align: center;
}
.empty-search-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 54px;
  height: 54px;
  margin: 0 auto 12px;
  border-radius: 12px;
  background: var(--accent-soft);
  color: var(--accent);
}
.search-empty > view:nth-child(2) {
  font-size: 18px;
  font-weight: 680;
}
.search-empty > text {
  display: block;
  margin: 8px 0 16px;
  color: var(--ink-muted);
  font-size: 14px;
  line-height: 1.6;
}
/* #ifdef H5 */
@media (min-width: 700px) {
  .search-page {
    padding-right: 24px;
    padding-left: 24px;
  }
  .search-modes {
    align-self: center;
    width: 330px;
    margin-right: auto;
    margin-left: auto;
  }
}
@media (hover: hover) {
  .room-result:hover {
    background: var(--accent-soft);
  }
}
/* #endif */
.finder-top {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 0 -10px 15px;
}
.assistant-page .finder-top {
  margin-bottom: 12px;
}
.assistant-layout .assistant-page {
  padding-bottom: 1px;
}
.finder-top > button {
  width: 40px;
  height: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
}
.finder-top .search-modes {
  width: min(210px, 68vw);
  margin: 0;
  gap: 2px;
}
.finder-top .search-modes button {
  min-height: 39px;
  white-space: nowrap;
  gap: 4px;
  font-weight: 640;
}
.search-page {
  padding-right: 19px;
  padding-left: 19px;
}
.search-heading {
  display: none;
}
.search-input {
  background: #f5f4f1;
  border: 0;
  border-radius: 14px;
}
.room-result {
  min-height: 66px;
  border-radius: 0;
  background: #fff;
}
.directory {
  border: 0;
  border-radius: 0;
}
.result-icon.east {
  background: var(--east);
  color: var(--east-ink);
}
.result-icon.west {
  background: var(--west);
  color: var(--west-ink);
}
/* #ifdef MP-WEIXIN */
.search-page {
  padding-top: var(--menu-bottom);
}
/* #endif */
</style>
