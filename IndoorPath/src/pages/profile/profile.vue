<template>
  <view
    v-if="allowed"
    @touchstart="recordActivity"
    @tap="recordActivity"
    class="profile-shell"
  >
    <view class="page profile" :style="motionStyle">
      <view class="profile-title">
        <button aria-label="返回" v-if="panel" @click="returnHome">
          <GuideIcon name="back" />
        </button>
        <text>{{ titles[panel] || "我的" }}</text>
        <button v-if="!panel" aria-label="设置" @click="showPanel('settings')">
          <GuideIcon name="settings" />
        </button>
      </view>
      <view v-if="!panel" class="wayfinding-sign travel-card">
        <view class="destination-art"
          ><image mode="aspectFit" :src="guideSrc" @error="fallbackGuide" /><text>{{
            route?.room.code || "知楼"
          }}</text></view
        >
        <view class="travel-copy">
          <text class="travel-caption">{{ route ? "目的地" : siteBuilding.name }}</text>
          <view class="travel-title">{{
            session.recovery
              ? "上次的路线有更新"
              : route
                ? route.room.code
                : session.destinationConfirmed
                  ? "当前路线暂不可用"
                  : "想去哪儿？"
          }}</view>
          <text v-if="route" class="travel-caption">
            {{ route.room.floor }}F · {{ route.room.zoneName }}
            <text v-if="route.room.name !== route.room.code">
              · {{ roomLabel(route.room) }}</text
            >
          </text>
        </view>
        <view class="position-copy">
          <view class="position-label">
            <AppIcon name="pin" :size="15" />
            <text>{{ position ? "当前位置" : "还没确认位置" }}</text>
          </view>
          <text v-if="position">{{ session.position.floor }}F · {{ position.name }}</text>
        </view>
        <view class="travel-actions">
          <button class="travel-action" @click="openTravel">
            <text>{{
              session.recovery ? "查看详情" : route ? "继续导航" : "找房间"
            }}</text>
            <AppIcon name="arrow" :size="15" />
          </button>
          <button class="position-action" @click="openLocation">
            {{ position ? "更新位置" : "确认位置" }}
          </button>
        </view>
      </view>

      <view v-if="!panel || panel === 'favorites'" class="profile-section">
        <view v-if="!panel" class="section-heading"
          >我的收藏<button v-if="favoriteRooms.length" @click="allSaved">
            共 {{ favoriteRooms.length }} 个
            <GuideIcon name="forward" :size="15" /></button
        ></view>
        <view v-if="panel && favoriteRooms.length" class="saved-filters">
          <view class="saved-query"
            ><GuideIcon name="search" :size="18" /><input
              class="visitor-field"
              v-model="savedQuery"
              @input="recordActivity"
              placeholder="搜索我的收藏"
              aria-label="搜索我的收藏"
            /><button v-if="savedQuery" @click="savedQuery = ''">清除</button></view
          >
          <view class="saved-tabs">
            <button
              v-for="n in savedLevels"
              :key="n"
              :class="{ on: savedLevel === n }"
              @click="savedLevel = n"
            >
              {{ n ? n + "F" : "全部楼层" }}
            </button>
            <picker
              :range="zoneNames"
              :value="savedZone"
              @change="savedZone = Number($event.detail.value)"
              ><view>{{ zoneNames[savedZone] }} <GuideIcon name="down" :size="14" /></view
            ></picker>
          </view>
        </view>
        <view v-if="favoritesError" class="card favorites-empty" role="alert">
          <text>暂时无法读取收藏</text>
          <button class="quiet-action" @click="loadRecords">重新加载</button>
        </view>
        <view v-else-if="visibleFavorites.length" class="favorite-grid">
          <view
            v-for="room in visibleFavorites"
            :key="room.floor + ':' + room.id"
            class="saved-place"
          >
            <button class="favorite-card" :class="room.zone" @click="openFavorite(room)">
              <view class="favorite-line" :class="{ 'with-toggle': panel }"
                >{{ room.code
                }}<GuideIcon
                  v-if="!panel"
                  name="star"
                  solid
                  :color="room.zone === 'east' ? '#315d84' : '#985326'"
                  :size="15"
              /></view>
              <text
                >{{ room.floor }}F ·
                {{ room.name !== room.code ? roomLabel(room) : room.zoneName }}</text
              >
            </button>
            <FavoriteRoomButton v-if="panel" class="unsave" :room="room" icon-only />
          </view>
        </view>
        <view v-else-if="favoriteRooms.length" class="card favorites-empty"
          ><text>收藏里没找到这间房</text
          ><button class="quiet-action" @click="resetSavedFilters">清除筛选</button></view
        >
        <view v-else class="card favorites-empty">
          <view class="empty-star" aria-hidden="true">☆</view>
          <view class="empty-copy">
            <text>暂无收藏</text>
            <text class="muted">在房间详情里点星星就能收藏。</text>
          </view>
          <button class="quiet-action" @click="findRooms">找房间</button>
        </view>
        <view v-if="favoriteRooms.length && panel" class="section-actions">
          <button class="quiet-action" @click="findRooms">找房间</button>
        </view>
      </view>

      <view v-if="!panel || panel === 'history'" class="profile-section">
        <view class="section-heading" v-if="!panel"
          >最近导航<button v-if="history.length" @click="showPanel('history')">
            共 {{ history.length }} 条 <GuideIcon name="forward" :size="15" /></button
        ></view>
        <view v-else class="history-hint">最多保留最近 30 条路线，点开就能看。</view>
        <view v-if="historyError" class="card favorites-empty" role="alert">
          <text>暂时无法读取导航记录</text>
          <button class="quiet-action" @click="loadRecords">重新加载</button>
        </view>
        <view v-else-if="history.length" class="card history">
          <button
            v-for="item in visibleHistory"
            :key="item.timestamp"
            class="history-item"
            @click="openRecord(item.timestamp)"
          >
            <view class="history-title">
              <text class="room-floor">{{ item.floor }}F</text>
              <text class="history-code">{{ item.code }}</text>
              <AppIcon name="chevron" :size="15" />
            </view>
            <view class="history-copy">
              <text class="muted">{{ item.time }}</text>
              <text v-if="historyExpanded" class="muted">{{ item.origin }}</text>
            </view>
          </button>
          <view class="section-actions history-footer">
            <button v-if="!panel" class="quiet-action" @click="showPanel('history')">
              查看全部
            </button>
            <button
              v-if="historyExpanded"
              class="quiet-action clear-action"
              @click="clearHistory"
            >
              清空记录
            </button>
          </view>
        </view>
        <view v-else class="card empty-history muted"
          >到地方后点「确认到达」，就能在这里回看路线。</view
        >
      </view>

      <view v-if="panel === 'settings'" class="profile-section preferences-section">
        <view class="card preferences">
          <label
            v-for="option in preferenceRows"
            :key="option.key"
            class="preference-row"
          >
            <view class="preference-copy">
              <text>{{ option.title }}</text>
              <text class="muted">{{ option.description }}</text>
            </view>
            <switch
              :key="option.key + preferenceReset"
              role="switch"
              :aria-label="option.title"
              :aria-checked="interactionPreferences[option.key]"
              :checked="interactionPreferences[option.key]"
              tabindex="0"
              color="#963f2c"
              @keydown.space.prevent="togglePreference(option.key)"
              @keydown.enter.prevent="togglePreference(option.key)"
              @change="togglePreference(option.key, $event.detail.value)"
            />
          </label>
        </view>
      </view>

      <view v-if="panel === 'settings'" class="profile-section">
        <view class="section-heading">更多设置</view>
        <button class="data-link" @click="startGuide">
          <GuideIcon name="locate" color="#99502a" /><text>新手指引</text>
          <GuideIcon name="forward" :size="16" />
        </button>
        <button
          v-for="row in settingLinks"
          :key="row.id"
          class="data-link"
          @click="showPanel(row.id)"
        >
          <GuideIcon :name="row.icon" color="#99502a" /><text>{{ titles[row.id] }}</text
          ><GuideIcon name="forward" :size="16" />
        </button>
      </view>
      <view v-if="panel === 'privacy'" class="profile-section">
        <view class="privacy-copy" v-for="item in privacyCopy" :key="item.title">
          <view>{{ item.title }}</view
          ><text>{{ item.copy }}</text>
        </view>
        <button class="data-link" @click="showPanel('history')">
          <GuideIcon name="clock" /><text>管理导航记录</text
          ><GuideIcon name="forward" :size="16" />
        </button>
        <button class="data-link" @click="clearAssistant">
          <GuideIcon name="search" /><text>清空问路记录</text
          ><GuideIcon name="forward" :size="16" />
        </button>
        <button class="data-link" @click="openSamples">
          <GuideIcon name="wifi" /><text>查看 Wi-Fi 记录</text
          ><GuideIcon name="forward" :size="16" />
        </button>
      </view>
      <button
        v-if="!panel || panel === 'settings'"
        class="building-entry card"
        @click="openBuilding"
      >
        <AppIcon name="building" :size="20" />
        <text>楼层介绍</text>
        <AppIcon name="chevron" :size="16" />
      </button>
      <button
        v-if="!panel || panel === 'settings'"
        class="data-link sign-out"
        @click="confirmSignOut = true"
      >
        <GuideIcon name="person" color="#69665f" />
        <text>校内账号 {{ maskedNumber }}</text>
        <text>退出登录</text>
      </button>
    </view>
    <BottomNav active="profile" fixed />
    <AccountPrompt v-if="confirmSignOut" @cancel="confirmSignOut = false" />
  </view>
</template>

<script setup>
import { roomLabel } from "../../services/roomLabel.js";
import { usePageAccess } from "../../services/pageAccess.js";
import { maskedNumber, recordActivity, startGuide } from "../../services/account.js";
import { personalStorage } from "../../services/personalStorage.js";
const allowed = usePageAccess(true);
import { destinationFor, building as siteBuilding } from "../../data/building.js";

import { useGuideImage } from "../../services/catalogSync.js";
const { guideSrc, fallbackGuide } = useGuideImage("door.svg");
import { computed, ref } from "vue";
import { createAssistantHistory } from "../../services/assistantHistory.js";
import FavoriteRoomButton from "../../components/FavoriteRoomButton.vue";
import GuideIcon from "../../components/GuideIcon.vue";
import AccountPrompt from "../../components/AccountPrompt.vue";
import { onShow, onLoad } from "@dcloudio/uni-app";
import BottomNav from "../../components/BottomNav.vue";
import AppIcon from "../../components/AppIcon.vue";
import { getFloor, floorOptions } from "../../data/building.js";
import { getOrigin } from "../../services/navigationOrigin.js";
import {
  clearJourneyHistory,
  journeyRoute,
  readJourneyHistory,
} from "../../services/navigationJourney.js";
import { confirmHistoryClear } from "../../services/navigationConfirmation.js";
import { favoriteRooms, refreshFavoriteRooms } from "../../services/favoriteRooms.js";

import { readSession } from "../../services/session.js";
import {
  saveInteractionPreferences,
  useInteraction,
} from "../../services/interaction.js";

const { interactionPreferences, motionStyle } = useInteraction();
const session = ref(readSession());
const history = ref([]);
const historyError = ref(false),
  favoritesError = ref(false),
  preferenceReset = ref(0);
const savedQuery = ref(""),
  savedLevel = ref(0),
  savedZone = ref(0);
const savedLevels = [0, ...floorOptions.map((l) => l.floor)],
  zoneNames = ["不限区域", "西区", "东区"];
function resetSavedFilters() {
  savedQuery.value = "";
  savedLevel.value = 0;
  savedZone.value = 0;
}
const favoritesExpanded = ref(false);
const historyExpanded = ref(false),
  panel = ref("");
let fromMap = false;
const titles = {
  settings: "设置",
  favorites: "我的收藏",
  history: "导航记录",
  privacy: "隐私与权限",
};
const settingLinks = [
  { id: "favorites", icon: "star" },
  { id: "history", icon: "clock" },
  { id: "privacy", icon: "info" },
];
const privacyCopy = [
  {
    title: "AI 问路和相机",
    copy: "新手指引和明确的找厕所请求在本机处理。使用 DeepSeek 问路时，会发送问题、最近几轮对话和相关地点。用示例时只发送文字。自己选的照片点「发送」才会上传，本机对话不保存原图。用相机定位需要你允许访问相机。",
  },
  {
    title: "Wi-Fi 和位置",
    copy: "点「Wi-Fi 定位」后，知楼在本机用网络名称、热点编号和信号强度估算位置。确认后才会更改导航起点。本机最多保留 300 条记录，包括你主动标记的热点。",
  },
  {
    title: "本机数据",
    copy: "收藏、搜索、问路、设置、位置、导航进度、最近 30 条导航记录和 Wi-Fi 记录按账号加密保存在本机。8 小时内打开向导可以接着聊，之前的消息在「历史对话」里。退出后需重新登录才能查看。",
  },
];
const previousPanels = [];
function showPanel(name) {
  if (panel.value === name) return;
  if (name === "favorites") resetSavedFilters();
  previousPanels.push(panel.value);
  panel.value = name;
  favoritesExpanded.value = name === "favorites";
  historyExpanded.value = name === "history";
  uni.pageScrollTo?.({ scrollTop: 0, duration: 0 });
}
function allSaved() {
  showPanel("favorites");
}
onLoad((options) => {
  if (options?.panel === "favorites") {
    fromMap = true;
    allSaved();
  }
});
function returnHome() {
  if (fromMap && panel.value === "favorites")
    return uni.navigateBack({ fail: () => (panel.value = "") });
  panel.value = previousPanels.pop() || "";
  favoritesExpanded.value = panel.value === "favorites";
  historyExpanded.value = panel.value === "history";
  uni.pageScrollTo?.({ scrollTop: 0, duration: 0 });
}
function openSamples() {
  uni.navigateTo({ url: "/pages/location/location?panel=samples" });
}
const confirmSignOut = ref(false);
function clearAssistant() {
  uni.showModal({
    title: "清空问路记录？",
    content: "将删除当前账号在这台设备上的问路记录。收藏和导航记录会保留。",
    confirmText: "清空",
    confirmColor: "#ac4328",
    success({ confirm }) {
      if (!confirm) return;
      const ok = createAssistantHistory(personalStorage).clear();
      uni.showToast({ title: ok ? "问路记录已清空" : "清空失败，请重试", icon: "none" });
    },
  });
}

const route = computed(() => journeyRoute(session.value));
const position = computed(() => {
  const point = session.value.position;
  return point ? getOrigin(getFloor(point.floor), point.id) : null;
});
const visibleFavorites = computed(() =>
  panel.value === "favorites"
    ? favoriteRooms.value.filter(
        (r) =>
          (!savedLevel.value || savedLevel.value === r.floor) &&
          (!savedZone.value || r.zone === ["", "west", "east"][savedZone.value]) &&
          (r.code + r.name + r.zoneName).includes(
            savedQuery.value.trim().replace(/\s/g, ""),
          ),
      )
    : favoritesExpanded.value
      ? favoriteRooms.value
      : favoriteRooms.value.slice(0, 4),
);
const visibleHistory = computed(() => {
  const records = historyExpanded.value ? history.value : history.value.slice(0, 3);
  return records.map((record) => {
    const room = destinationFor(getFloor(record.floor), record.roomId);
    const origin = getOrigin(getFloor(record.startFloor), record.startId);
    const date = new Date(record.completedAt);
    const minute = String(date.getMinutes()).padStart(2, "0");
    return {
      code: room.code,
      floor: room.floor,
      origin: `从 ${record.startFloor}F ${origin.name}出发`,
      timestamp: date.getTime(),
      time: `${date.getMonth() + 1}月${date.getDate()}日 ${date.getHours()}:${minute}`,
    };
  });
});
const preferenceRows = [
  {
    key: "reducedMotion",
    title: "减少动画",
    description: "切换地图时跳过动画，自动漫游改为拖动查看",
  },
  {
    key: "haptics",
    title: "振动提醒",
    description: "确认位置、切换步骤或到达时，手机会振动",
  },
];

function loadRecords() {
  session.value = readSession();
  historyError.value = false;
  history.value = readJourneyHistory(() => (historyError.value = true));
  favoritesError.value = !refreshFavoriteRooms();
  if (favoriteRooms.value.length <= 4) favoritesExpanded.value = false;
  if (!history.value.length) historyExpanded.value = false;
}
onShow(loadRecords);

function openTravel() {
  if (route.value || session.value.recovery)
    uni.navigateTo({ url: "/pages/navigation/navigation?view=steps" });
  else uni.navigateTo({ url: "/pages/search/search" });
}
function openLocation() {
  uni.navigateTo({ url: "/pages/location/location" });
}
function findRooms() {
  uni.navigateTo({ url: "/pages/search/search?entry=favorites" });
}
function openFavorite(room) {
  uni.navigateTo({
    url: `/pages/room/room?floor=${room.floor}&id=${encodeURIComponent(room.id)}&from=profile`,
  });
}
function openRecord(timestamp) {
  uni.navigateTo({ url: `/pages/navigation/navigation?review=1&history=${timestamp}` });
}
function clearHistory() {
  if (!history.value.length) return;
  confirmHistoryClear(() => {
    try {
      clearJourneyHistory();
      history.value = [];
      historyExpanded.value = false;
      uni.showToast({ title: "导航记录已清空", icon: "none" });
    } catch {
      uni.showToast({ title: "清空失败，请重试", icon: "none" });
    }
  });
}
function togglePreference(key, value = !interactionPreferences[key]) {
  if (!saveInteractionPreferences({ [key]: value })) preferenceReset.value++;
}
function openBuilding() {
  uni.navigateTo({ url: "/pages/building/building" });
}
</script>

<style scoped>
.saved-filters {
  margin-bottom: 14px;
}
.saved-query,
.saved-tabs,
.saved-tabs picker view {
  display: flex;
  align-items: center;
  gap: 8px;
}
.saved-query {
  background: var(--surface-raised);
  border-radius: 14px;
  padding: 0 13px;
  min-height: 48px;
}
.saved-query button {
  color: var(--accent);
  min-height: 40px;
  font-size: 14px;
}
.saved-tabs {
  flex-wrap: wrap;
  margin-top: 10px;
  font-size: 14px;
}
.saved-tabs button,
.saved-tabs picker view,
.saved-query button {
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 12px;
  padding: 0 12px;
  min-height: 40px;
  font-weight: 600;
}
.saved-tabs button {
  flex: none;
  white-space: nowrap;
}
.saved-tabs picker {
  max-width: 100%;
  margin-left: auto;
}
@media (max-width: 360px) {
  .saved-tabs {
    gap: 4px;
    font-size: 13px;
  }
  .saved-tabs button,
  .saved-tabs picker view {
    padding: 0 8px;
  }
}
.saved-tabs .on {
  color: var(--accent);
  background: var(--accent-soft);
}
.saved-place {
  position: relative;
  min-width: 0;
}
.saved-place .favorite-card {
  width: 100%;
  height: 100%;
}
.saved-place .unsave {
  position: absolute;
  top: 5px;
  right: 6px;
}
.history-hint,
.privacy-copy > text {
  color: var(--ink-muted);
  font-size: 14px;
  line-height: 1.8;
}
.history-hint,
.privacy-copy {
  margin-bottom: 18px;
}
.privacy-copy > view {
  font-size: 17px;
  font-weight: 660;
  margin: 8px 0;
}
.data-link {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 0 4px;
  min-height: 58px;
  border-bottom: 1px solid var(--line);
  font-size: 16px;
  width: 100%;
}
.data-link > text {
  flex: 1;
  text-align: left;
}
.profile .sign-out {
  font-size: 14px;
  border-bottom: none;
  color: var(--ink-muted);
}
.profile .sign-out > text:last-child {
  flex: none;
  color: var(--accent);
  font-weight: 600;
}
.profile-shell {
  background: var(--canvas);
}
.profile {
  padding: 12px 16px calc(88px + env(safe-area-inset-bottom));
  color: var(--ink);
}
.travel-actions,
.section-actions,
.history-title {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-start;
  align-items: center;
  gap: 10px;
}
.travel-copy,
.position-copy {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 3px;
}
.travel-copy > text,
.travel-title,
.position-copy > text {
  max-width: 100%;
}
.travel-caption {
  color: var(--sign-text);
  font-size: 13px;
  line-height: 1.5;
}
.travel-title {
  font-family: var(--font-display);
  font-size: 28px;
  font-weight: 700;
  line-height: 1.2;
}
.travel-actions {
  margin-top: 14px;
}
.travel-actions > button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  width: auto;
  max-width: 100%;
  min-height: 44px;
  margin: 0;
  padding: 8px 14px;
  border-radius: 10px;
  font-weight: 600;
  font-size: 14px;
  line-height: 1.4;
}
.travel-card .travel-action {
  color: var(--ink);
  background: var(--destination);
}
.position-copy {
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px solid rgba(255, 255, 255, 0.24);
  font-size: 14px;
  line-height: 1.4;
}
.position-label {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  color: var(--sign-text);
  font-size: 13px;
}
.travel-card .position-action {
  background: rgba(255, 255, 255, 0.12);
  color: var(--surface);
}
.profile-section {
  margin-top: 16px;
}
.section-heading {
  padding: 4px 0 10px;
  font-size: 17px;
  font-weight: 650;
}
.profile .quiet-action {
  display: flex;
  align-items: center;
  justify-content: center;
  width: auto;
  min-height: 44px;
  margin: 0;
  padding: 8px 10px;
  border-radius: 8px;
  color: var(--accent);
  font-size: 13px;
  font-weight: 550;
}
.favorite-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.profile .favorite-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: center;
  gap: 4px;
  width: 100%;
  min-width: 0;
  min-height: 94px;
  margin: 0;
  padding: 10px 12px;
  border-radius: var(--radius-panel);
  background: var(--surface);
  text-align: left;
}
.favorite-card > text,
.history-title > text {
  max-width: 100%;
}
.room-floor {
  padding: 4px 7px;
  border-radius: 8px;
  background: var(--accent-soft);
  color: var(--accent);
  font-size: 12px;
  font-weight: 650;
  line-height: 1.3;
  overflow-wrap: break-word;
}
.favorite-code,
.history-code {
  font-weight: 650;
  font-size: 16px;
  line-height: 1.3;
  overflow-wrap: anywhere;
  word-break: break-all;
}
.muted {
  font-size: 13px;
  color: var(--ink-muted);
  line-height: 1.45;
  overflow-wrap: anywhere;
  word-break: break-word;
}
.favorites-empty {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  padding: 6px 0;
  background: none;
}
.empty-star {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 38px;
  height: 38px;
  border-radius: 11px;
  background: var(--accent-soft);
  color: var(--accent);
  font-size: 23px;
}
.empty-copy,
.history-copy,
.preference-copy {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.empty-copy {
  flex: 1 1 130px;
  font-weight: 600;
}
.empty-copy .muted {
  font-weight: 400;
}
.history,
.preferences {
  padding: 0 12px;
}
.history-item,
.preference-row,
.profile .building-entry {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 10px;
  min-height: 58px;
  padding: 10px 0;
}
.profile .history-item {
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  text-align: left;
  margin: 0;
}
.history-copy {
  width: 100%;
}
.history-item + .history-item,
.history-footer,
.preference-row + .preference-row {
  border-top: 1px solid var(--line);
}
.history-footer {
  padding: 2px 0;
}
.profile .clear-action {
  color: var(--danger-ink);
}
.empty-history {
  padding: 6px 0;
  background: none;
}
.preference-copy {
  flex: 1;
}
.preference-copy > text:first-child {
  font-size: 15px;
  font-weight: 600;
}
.preference-row switch {
  flex-shrink: 0;
}
.profile .building-entry {
  min-height: 48px;
  margin-top: 14px;
  padding: 10px 0;
  border-top: 1px solid var(--line);
  border-radius: 0;
  font-size: 14px;
}
.profile .building-entry > text {
  flex: 1;
  text-align: left;
}

.profile-shell {
  max-width: var(--content-width);
  margin: 0 auto;
}
.profile {
  padding: 0 19px calc(75px + env(safe-area-inset-bottom));
}
.profile-title,
.profile-title button,
.section-heading,
.section-heading button,
.favorite-line {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.profile-title {
  height: 70px;
  font-size: 24px;
  font-weight: 700;
}
.profile-title button {
  height: 44px;
  min-width: 34px;
  justify-content: center;
}
.profile-title button + text {
  margin-right: auto;
  font-size: 19px;
  margin-left: 9px;
}
.travel-card {
  border-radius: 19px;
  padding: 19px;
  box-shadow: none;
  overflow: hidden;
}
.destination-art {
  position: absolute;
  right: 12px;
  top: 16px;
  width: 110px;
  height: 82px;
}
.destination-art image {
  width: 100%;
  height: 100%;
}
.destination-art text {
  position: absolute;
  left: 46%;
  top: 33%;
  width: 46%;
  font-size: 10px;
  line-height: 20px;
  background: #38332d;
  color: white;
  text-align: center;
  border-radius: 3px;
}
.travel-copy,
.position-copy {
  max-width: calc(100% - 104px);
}
.travel-title {
  font-size: 24px;
  margin-top: 4px;
}
.position-copy {
  margin-top: 7px;
  border: 0;
  padding-top: 0;
}
.position-copy > text {
  font-size: 13px;
}
.travel-card .travel-action {
  background: white;
}
.travel-actions {
  margin-top: 20px;
  flex-wrap: nowrap;
}
.travel-actions > button {
  flex: 1;
  min-height: 45px;
  font-size: 15px;
  padding: 7px;
}
.section-heading {
  font-size: 18px;
  margin-bottom: 2px;
}
.section-heading button {
  color: var(--ink-muted);
  font-weight: 530;
  font-size: 14px;
  gap: 4px;
  min-height: 36px;
}
.profile .favorite-card {
  min-height: 66px;
  border-radius: 14px;
  gap: 3px;
  font-size: 13px;
  background: var(--west);
  color: var(--west-ink);
  padding: 9px 12px;
}
.favorite-line.with-toggle {
  padding-right: 28px;
  overflow-wrap: anywhere;
}
.profile .favorite-card.east {
  background: var(--east);
  color: var(--east-ink);
}
.favorite-line {
  width: 100%;
  font-size: 17px;
  font-weight: 650;
}
.history,
.preferences {
  padding: 0;
}
.profile .favorites-empty,
.profile .empty-history {
  padding: 12px;
  border-radius: 15px;
}
.empty-history,
.favorites-empty {
  background: var(--surface-subtle);
}
.profile .building-entry {
  border-top: 1px solid var(--line);
  border-radius: 0;
}
/* #ifdef MP-WEIXIN */
.profile {
  padding-top: var(--menu-bottom);
}
/* #endif */
</style>
