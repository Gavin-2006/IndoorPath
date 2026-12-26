<template>
  <view
    v-if="allowed"
    @touchstart="recordActivity"
    @tap="recordActivity"
    :style="motionStyle"
    class="completion-page"
  >
    <template v-if="record && room">
      <view class="arrival-content">
        <ArrivalIllustration :code="room.code" />
        <view class="completion-title">{{ room.code }}</view>
        <view class="completion-copy"
          >{{ room.floor }}F · {{ room.zoneName
          }}{{ room.name === room.code ? "" : " · " + roomLabel(room) }}</view
        >
        <button class="review-button" @click="reviewRoute">
          <GuideIcon name="route" color="#ac4328" :size="17" />回看这条路线<GuideIcon
            name="forward"
            color="#ac4328"
            :size="15"
          />
        </button>
      </view>
      <view class="completion-actions">
        <button class="primary-button" @click="findNext">
          再找一个地方<GuideIcon name="arrow" color="#fff" :size="18" />
        </button>
        <button class="secondary-button" @click="goHome">返回地图</button>
      </view>
    </template>
    <view v-else class="no-completion"
      ><view class="completion-title">暂无到达记录</view
      ><view class="completion-copy">{{
        isMember ? "点「确认到达」保存路线。" : "点「确认到达」后可回看路线。"
      }}</view
      ><button class="primary-button" @click="findNext">找房间</button
      ><button class="secondary-button" @click="goHome">返回地图</button></view
    >
  </view>
</template>
<script setup>
import { roomLabel } from "../../services/roomLabel.js";
import { usePageAccess } from "../../services/pageAccess.js";
import { isMember, recordActivity } from "../../services/account.js";
const allowed = usePageAccess();
import { destinationFor } from "../../data/building.js";

import GuideIcon from "../../components/GuideIcon.vue";
import { useInteraction } from "../../services/interaction.js";
const { motionStyle } = useInteraction();
import { ref, computed } from "vue";
import { onShow } from "@dcloudio/uni-app";
import ArrivalIllustration from "../../components/ArrivalIllustration.vue";
import { readCompletedJourney } from "../../services/navigationJourney.js";
import { getFloor } from "../../data/building.js";

const record = ref(readCompletedJourney());
const room = computed(() =>
  record.value ? destinationFor(getFloor(record.value.floor), record.value.roomId) : null,
);
onShow(() => {
  record.value = readCompletedJourney();
});
function findNext() {
  uni.reLaunch({ url: "/pages/search/search" });
}
function goHome() {
  uni.reLaunch({ url: "/pages/index/index" });
}
function reviewRoute() {
  uni.navigateTo({ url: "/pages/navigation/navigation?review=1" });
}
</script>
<style scoped>
.completion-page {
  max-width: var(--content-width);
  min-height: calc(100vh - var(--window-top, 0px));
  min-height: calc(100dvh - var(--window-top, 0px));
  margin: auto;
  padding: 20px 19px calc(19px + env(safe-area-inset-bottom));
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  background: #fff;
  text-align: center;
}
.arrival-content,
.no-completion {
  margin: auto 0;
}
.completion-title {
  font-family: "Songti SC", serif;
  font-weight: 700;
  font-size: 37px;
  line-height: 1.25;
  margin: 17px 0 12px;
}
.completion-copy {
  color: var(--ink-muted);
  font-size: 16px;
  line-height: 1.6;
}
.no-completion .completion-title {
  font-size: clamp(22px, 7vw, 28px);
}
.no-completion .completion-copy {
  margin-bottom: 20px;
}
.review-button {
  color: var(--accent);
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 48px;
  margin: 12px auto;
  font-size: 15px;
  font-weight: 570;
}
.completion-actions button {
  height: 52px;
  gap: 7px;
  font-size: 16px;
}
.secondary-button {
  background: var(--surface-raised);
  border: 0;
  color: var(--ink);
}
</style>
