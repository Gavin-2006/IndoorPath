<template>
  <view :class="['room-details', { 'information-only': informationOnly }]">
    <view class="detail-header">
      <view class="detail-title">
        <text class="room-zone">{{ room.floor }}F · {{ room.zoneName }}</text>
        <text class="room-code">{{ room.code }}</text>
      </view>
    </view>
    <view v-if="room.plateCode" class="detail-row">
      <text>现场门牌</text><text>{{ room.plateCode }}</text>
    </view>
    <view
      v-if="room.purpose && room.name !== room.purpose && room.name !== room.code"
      class="detail-row"
    >
      <text>名称</text><text>{{ roomLabel(room) }}</text>
    </view>
    <view class="detail-row"
      ><text>用途</text
      ><text>{{
        room.purposeUncertain ? "待确认" : room.purpose || roomLabel(room)
      }}</text></view
    >
    <view class="detail-row"
      ><text>面积</text
      ><text>{{
        room.area ? Number(room.area.toFixed(2)) + " m²" : "未标注"
      }}</text></view
    >
    <text v-if="room.purposeUncertain" class="detail-note">请到门口核对房间名称</text>
    <view v-if="!informationOnly || dismissible" class="detail-tools">
      <FavoriteRoomButton v-if="!informationOnly" :room="room" />
      <button class="detail-close" aria-label="关闭房间详情" @click.stop="emit('close')">
        <AppIcon name="close" :size="15" />
        <text>关闭</text>
      </button>
    </view>
    <view v-if="!informationOnly" class="detail-actions"
      ><button class="start-room-button" @click.stop="emit('start', room)">
        我在这里</button
      ><button class="navigate-button" @click.stop="emit('navigate', room)">
        去这里
      </button></view
    >
  </view>
</template>
<script setup>
import { roomLabel } from "../services/roomLabel.js";
import AppIcon from "./AppIcon.vue";
import FavoriteRoomButton from "./FavoriteRoomButton.vue";

defineOptions({ options: { virtualHost: true } });
defineProps({
  room: { type: Object, required: true },
  informationOnly: Boolean,
  dismissible: Boolean,
});
const emit = defineEmits(["close", "navigate", "start"]);
</script>
<style scoped>
.room-details {
  position: relative;
  width: 100%;
  margin: 0 auto;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius-panel);
  background: var(--surface);
  color: var(--ink-secondary);
  box-shadow: 0 10rpx 35rpx var(--shadow-float);
}
.detail-header {
  margin-bottom: 6px;
}
.detail-title {
  display: flex;
  flex-direction: column;
  gap: 2px;
  overflow-wrap: break-word;
  overflow-wrap: anywhere;
}
.detail-tools {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
  margin-top: 8px;
}
.room-zone,
.detail-note {
  font-size: 13px;
  color: var(--ink-muted);
}
.room-code {
  color: var(--ink);
  font-size: 22px;
  font-weight: 700;
}
.detail-tools .detail-close {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  width: auto;
  min-height: 44px;
  margin: 0;
  padding: 6px 10px;
  font-size: 13px;
  line-height: 1.3;
  border-radius: 10px;
  background: var(--surface-subtle);
  flex-shrink: 0;
}
.detail-row {
  display: flex;
  justify-content: space-between;
  gap: 20rpx;
  padding: 5px 0;
  border-bottom: 1px solid var(--line);
  font-size: 14px;
}
.detail-row > text:last-child {
  min-width: 0;
  overflow-wrap: break-word;
  overflow-wrap: anywhere;
  text-align: right;
}
.detail-row > text:first-child {
  flex-shrink: 0;
}
.detail-note {
  display: block;
  margin-top: 10rpx;
}
.detail-actions {
  display: flex;
  justify-content: center;
  gap: 14rpx;
  margin-top: 8px;
}
.start-room-button {
  flex: 1 1 0;
  min-width: 0;
  min-height: 44px;
  padding: 8px 6px;
  background: var(--accent-soft);
  color: var(--accent);
  border-radius: var(--radius-control);
  font-size: 14px;
  font-weight: 650;
}
.navigate-button {
  flex: 1.4 1 0;
  min-width: 0;
  min-height: 44px;
  padding: 8px 6px;
  background: var(--accent);
  color: var(--surface);
  border-radius: var(--radius-control);
  font-size: 14px;
  font-weight: 650;
}
.information-only {
  pointer-events: none;
  padding: 18rpx 22rpx;
  box-shadow: none;
}
.information-only .detail-close {
  pointer-events: auto;
}
</style>
