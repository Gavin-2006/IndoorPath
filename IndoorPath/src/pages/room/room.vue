<template>
  <view
    v-if="allowed"
    @touchstart="recordActivity"
    @tap="recordActivity"
    :style="motionStyle"
    class="room-page"
  >
    <template v-if="room">
      <view class="detail-stage" :class="{ full }">
        <view class="room-model"
          ><BuildingAtlas
            ref="model"
            :mode="full ? 'floor' : 'detail'"
            :frozen="guiding"
            :floor="floor"
            :selected="room"
            :numbers="full"
            @zoom="zoomed = $event"
            :reduced-motion="interactionPreferences.reducedMotion"
            @choose="showNearby"
        /></view>
        <button class="detail-toggle" @click="full = !full">
          <GuideIcon :name="full ? 'locate' : 'layers'" :size="16" />{{
            full ? "回到这里" : "看整层房间号"
          }}
        </button>
        <view v-if="!full" class="detail-tools">
          <button aria-label="放大" @click="model?.zoomBy(1.22)">
            <GuideIcon name="plus" />
          </button>
          <button aria-label="缩小" @click="model?.zoomBy(1 / 1.22)">
            <GuideIcon name="minus" />
          </button>
          <button aria-label="重置视角" @click="model?.reset()">
            <GuideIcon name="reset" />
          </button>
        </view>
      </view>
      <view class="detail-hint">{{
        full
          ? "点房间号看详情"
          : zoomed
            ? "拖动查看 · 点房间切换"
            : "点房间切换 · 双指缩放"
      }}</view>
      <view class="room-sheet" :class="{ compact: full }">
        <view class="room-heading">
          <view
            ><text class="room-floor"
              >{{ room.floor }}F · {{ room.zoneName
              }}{{ room.plateCode ? " · 现场门牌 " + room.plateCode : "" }}</text
            >
            <view class="room-code"
              >{{ room.code
              }}<text v-if="room.name !== room.code && !room.id.startsWith('wc-')">{{
                roomLabel(room)
              }}</text></view
            >
          </view>
          <FavoriteRoomButton
            v-if="isMember && !room.isEntrance"
            :room="room"
            icon-only
          />
        </view>
        <view v-if="room.purpose && room.purpose !== room.name" class="room-purpose">{{
          room.purpose
        }}</view>
        <view class="room-facts"
          ><GuideIcon name="class" :size="16" color="#69665f" />{{
            room.tags?.[0] || room.zoneName
          }}<GuideIcon name="plan" :size="16" color="#69665f" />{{
            room.area ? "面积 " + Number(room.area.toFixed(2)) + " m²" : "面积未标注"
          }}</view
        >
        <view v-if="outdated" class="room-note">地图已更新，请重新打开后再导航。</view>
        <view v-else class="room-note">{{ roomNote }}</view>
        <view v-if="!outdated" class="detail-actions">
          <button class="primary-button navigate-button" @click="navigateToRoom">
            去这里 <GuideIcon name="go" color="#fff" :size="18" />
          </button>
          <button class="start-room-button" @click="setOrigin">我在这里</button>
        </view>
      </view>
      <MapGuide
        v-if="guiding"
        :step="guideSteps.length - 1"
        :placement="placement"
        @measure="measureGuide"
        @move="previousGuide"
        @finish="finishGuide"
        @activate="chooseGuideRoom"
      />
    </template>
    <view v-else class="empty"
      >没找到这间房<button class="secondary-button" @click="search">
        {{ fromProfile ? "返回「我的」" : "返回房间目录" }}
      </button></view
    >
  </view>
</template>
<script setup>
import { roomLabel } from "../../services/roomLabel.js";
import { usePageAccess } from "../../services/pageAccess.js";
import { isMember, guideVisible, recordActivity } from "../../services/account.js";
import { guideSteps } from "../../services/newcomerGuide.js";
import { useGuidePlacement } from "../../services/useGuidePlacement.js";
import MapGuide from "../../components/MapGuide.vue";
const allowed = usePageAccess();
import { destinationFor } from "../../data/building.js";

import { ref, computed } from "vue";
import { onLoad, onShow, onReady, onUnload } from "@dcloudio/uni-app";
import { useInteraction } from "../../services/interaction.js";
import { apiRoot } from "../../services/catalogSync.js";
import {
  canStartNavigation,
  mapOutdated,
  syncPassages,
} from "../../services/passages.js";
import { routeBetweenFloors } from "../../services/routing.js";
import { getOrigin } from "../../services/navigationOrigin.js";
import { readSession, saveSession } from "../../services/session.js";
import { getFloor, floorOptions } from "../../data/building.js";
import { confirmDestination } from "../../services/navigationConfirmation.js";
import GuideIcon from "../../components/GuideIcon.vue";
import BuildingAtlas from "../../components/BuildingAtlas.vue";
import FavoriteRoomButton from "../../components/FavoriteRoomButton.vue";
const { interactionPreferences, motionStyle } = useInteraction();
const outdated = computed(mapOutdated);
const guideStart = ref(null);
const originName = ref("");
onShow(() => {
  const { position } = readSession();
  originName.value = position
    ? getOrigin(getFloor(position.floor), position.id)?.name
    : "";
});
const fromProfile = ref(false),
  guidePage = ref(false),
  model = ref(null),
  full = ref(false),
  zoomed = ref(false),
  floor = ref(0),
  roomId = ref("");
const guiding = computed(() => guidePage.value && guideVisible.value);
const { placement, measureGuide, clearGuide } = useGuidePlacement(".room-page", model);
// #ifdef MP-WEIXIN
// The native navigation bar can take its final height after the first paint
// without sending a window resize. Refit both layers after the page transition.
let layoutTimer;
onReady(() => {
  layoutTimer = setTimeout(() => {
    model.value?.resize();
    if (guiding.value) measureGuide(guideSteps.length - 1);
  }, 400);
});
onUnload(() => clearTimeout(layoutTimer));
// #endif
function previousGuide() {
  uni.navigateBack();
}
function finishGuide() {
  guideVisible.value = false;
  clearGuide();
}
function chooseGuideRoom() {
  const action = placement.value?.action;
  if (!action?.room) return;
  finishGuide();
  showNearby(action);
}
const room = computed(() =>
  floorOptions.some((o) => o.floor === floor.value)
    ? (destinationFor(getFloor(floor.value), roomId.value) ?? null)
    : null,
);
const roomNote = computed(() => {
  const r = room.value;
  const origin = guideStart.value;
  if (origin) {
    const path = routeBetweenFloors(
      origin.floor,
      origin.id,
      r.floor,
      r.id,
      origin.travelMode || "stairs",
    );
    return path?.steps?.[0] || "这条路线暂时走不通。";
  }
  if (r.purposeUncertain) return "请到门口核对房间名称。";
  return originName.value ? "从" + originName.value + "出发。" : "确认起点后查看路线。";
});
onLoad((options) => {
  fromProfile.value = isMember.value && options?.from === "profile";
  guidePage.value = options?.guide === "1";
  floor.value = Number(options?.floor);
  try {
    roomId.value = decodeURIComponent(options?.id || "");
    if (options.from === "assistant") {
      const originFloor = Number(options.originFloor);
      const point =
        floorOptions.some((o) => o.floor === originFloor) &&
        getOrigin(getFloor(originFloor), decodeURIComponent(options.origin || ""));
      if (point)
        guideStart.value = {
          floor: originFloor,
          id: point.id,
          name: point.name,
          travelMode: ["stairs", "lift"].includes(options.method) ? options.method : "",
        };
    }
  } catch {
    roomId.value = "";
  }
});
function showNearby(item) {
  if (item.room) {
    roomId.value = item.room;
    full.value = false;
  } else if (item.blocked) uni.showToast({ title: item.blocked, icon: "none" });
  else if (item.point)
    uni.navigateTo({
      url:
        "/pages/location/location?pointFloor=" +
        floor.value +
        "&pointId=" +
        encodeURIComponent(item.point),
    });
  else if (item.search)
    uni.navigateTo({
      url:
        "/pages/search/search?entry=directory&floor=" +
        floor.value +
        "&q=" +
        encodeURIComponent(item.search),
    });
}
function setOrigin() {
  uni.navigateTo({
    url:
      "/pages/location/location?pointFloor=" +
      floor.value +
      "&pointId=" +
      encodeURIComponent(room.value?.isEntrance ? "main-entry" : "room:" + roomId.value),
  });
}
function search() {
  uni.redirectTo({
    url: fromProfile.value
      ? "/pages/profile/profile"
      : "/pages/search/search?entry=directory",
  });
}
async function navigateToRoom() {
  if (apiRoot()) await syncPassages();
  const r = room.value;
  if (!r || !canStartNavigation()) return;
  confirmDestination(r, async () => {
    if (apiRoot()) await syncPassages();
    if (!canStartNavigation()) return;
    const s = guideStart.value;
    if (s) {
      const saved = saveSession({
        floor: r.floor,
        roomId: r.id,
        destinationConfirmed: true,
        pendingDestination: null,
        startFloor: s.floor,
        startId: s.id,
        ...(s.travelMode ? { travelMode: s.travelMode } : {}),
      });
      if (!saved) return;
      return uni.navigateTo({ url: "/pages/navigation/navigation" });
    }
    if (!saveSession({ pendingDestination: { floor: r.floor, roomId: r.id } })) return;
    uni.reLaunch({ url: "/pages/index/index" });
  });
}
</script>
<style scoped>
.room-page {
  position: relative;
  display: flex;
  flex-direction: column;
  max-width: var(--content-width);
  margin: auto;
  background: var(--map-bg);
  height: calc(100vh - var(--window-top, 0px));
  height: calc(100dvh - var(--window-top, 0px));
  min-height: 515px;
}
.detail-stage {
  position: relative;
  flex: 1;
  min-height: 270px;
  overflow: hidden;
  background: radial-gradient(#e3e0da 0.65px, transparent 0.8px) 0 0/17px 17px;
}
.room-model {
  position: absolute;
  inset: 0;
  top: 53px;
}
.detail-toggle,
.detail-tools {
  position: absolute;
  box-shadow: var(--shadow-float);
  background: var(--surface);
  border-radius: 13px;
  z-index: 4;
}
.detail-toggle {
  display: flex;
  align-items: center;
  gap: 6px;
  top: 12px;
  left: 15px;
  padding: 0 12px;
  height: 38px;
  font-weight: 600;
  font-size: 14px;
}
.detail-tools {
  right: 14px;
  top: 10px;
  display: flex;
}
.detail-tools button {
  width: 42px;
  height: 42px;
  display: flex;
  align-items: center;
  justify-content: center;
}
.detail-tools button + button {
  border-left: 1px solid var(--line);
}
.detail-hint,
.room-facts,
.detail-actions,
.room-heading,
.room-code {
  display: flex;
  align-items: center;
  gap: 8px;
}
.detail-hint {
  height: 36px;
  color: var(--ink-muted);
  font-size: 12px;
  justify-content: center;
}
.room-sheet {
  background: white;
  border-radius: 24px 24px 0 0;
  padding: 19px 19px calc(16px + env(safe-area-inset-bottom));
  box-shadow: 0 -6px 24px #43332409;
}
.room-heading {
  justify-content: space-between;
}
.room-purpose {
  margin-top: 6px;
  font-size: 14px;
  overflow-wrap: anywhere;
}
.room-floor {
  color: var(--accent);
  font-size: 14px;
  font-weight: 650;
}
.room-code {
  font-size: 25px;
  font-weight: 700;
  gap: 10px;
  margin-top: 3px;
  flex-wrap: wrap;
}
.room-code > text {
  font-size: 17px;
  font-weight: 600;
}
.room-facts {
  color: var(--ink-muted);
  font-size: 14px;
  margin: 7px 0;
  flex-wrap: wrap;
}
.room-note {
  font-size: 14px;
  line-height: 1.65;
  color: var(--ink-secondary);
}
.detail-actions {
  gap: 10px;
  margin-top: 15px;
}
.detail-actions button {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 52px;
  font-size: 16px;
  font-weight: 650;
  gap: 7px;
}
.navigate-button {
  flex: 1;
}
.start-room-button {
  width: 35%;
  border-radius: var(--radius-control);
  background: var(--surface-raised);
}
@media (max-height: 680px) {
  .room-sheet {
    padding: 10px 14px calc(10px + env(safe-area-inset-bottom));
  }
  .room-facts {
    margin: 4px 0;
  }
  .detail-hint {
    height: 27px;
  }
  .detail-actions {
    margin-top: 8px;
  }
  .detail-actions button {
    height: 46px;
  }
  .room-note {
    font-size: 13px;
  }
}
@media (max-height: 760px) {
  .compact .room-facts,
  .compact .room-purpose,
  .compact .room-note,
  .compact .room-code > text,
  .compact .detail-actions {
    display: none;
  }
  .room-sheet.compact {
    padding: 8px 16px calc(8px + env(safe-area-inset-bottom));
  }
  .compact .room-heading > view:first-child {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .compact .room-code {
    font-size: 18px;
    margin: 0;
  }
}
@media (max-width: 350px) {
  .detail-toggle {
    left: 8px;
    padding: 0 8px;
    font-size: 13px;
  }
  .detail-tools {
    right: 8px;
  }
}
</style>
