<template>
  <view class="inventory">
    <view v-for="group in sections" :key="group.key" class="room-section">
      <view class="section-title">
        <text class="wing" :class="group.zone"
          >{{ group.floor }}F · {{ group.zoneName }}</text
        >
        <text>{{ group.summary }}</text>
      </view>
      <view class="list-head">
        <text class="number">{{ group.hasRoomNumbers ? "房间号" : "地点" }}</text
        ><text class="purpose">用途</text>
        <text v-if="group.hasArea" class="area">面积 (m²)</text>
      </view>
      <button
        v-for="room in group.rows"
        :key="room.id"
        class="inventory-row"
        :aria-label="
          group.floor + '楼' + room.code + ' ' + purposeOf(room) + '，查看详情'
        "
        @click="emit('choose', room)"
      >
        <text class="number">{{ room.code }}</text>
        <text class="purpose">{{ purposeOf(room) }}</text>
        <text v-if="group.hasArea" class="area">{{
          room.area ? Number(room.area.toFixed(2)) : "—"
        }}</text>
        <AppIcon name="chevron" color="#88847d" :size="14" />
      </button>
    </view>
  </view>
</template>
<script setup>
import { roomLabel } from "../services/roomLabel.js";
import { computed } from "vue";
import { inventorySections } from "../services/assistantInventory.js";
import AppIcon from "./AppIcon.vue";
defineOptions({ options: { virtualHost: true } });
const props = defineProps({ rooms: { type: Array, required: true } });
const emit = defineEmits(["choose"]);
const sections = computed(() => inventorySections(props.rooms));
const purposeOf = (room) =>
  room.purposeUncertain ? "用途待确认" : room.purpose || roomLabel(room);
</script>
<style scoped>
.inventory {
  margin: 6px 0 12px;
}
.room-section {
  margin-top: 18px;
}
.room-section:first-child {
  margin-top: 0;
}
.section-title,
.list-head,
.inventory .inventory-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.section-title {
  justify-content: space-between;
  color: var(--ink-muted);
  font-size: 13px;
  padding: 0 0 10px;
}
.wing {
  font-size: 16px;
  font-weight: 670;
  color: var(--west-ink);
}
.wing.east {
  color: var(--east-ink);
}
.list-head {
  font-size: 12px;
  color: var(--ink-muted);
  background: var(--surface-subtle);
  border-radius: 8px;
  padding: 7px 30px 7px 8px;
}
.inventory .inventory-row {
  width: 100%;
  padding: 9px 8px;
  min-height: 46px;
  border-bottom: 1px solid var(--line);
  text-align: left;
  font-size: 14px;
  line-height: 1.5;
  border-radius: 0;
  color: var(--ink);
}
.inventory .inventory-row:active {
  background: var(--surface-subtle);
}
.number {
  width: 64px;
  flex: none;
  font-variant-numeric: tabular-nums;
}
.inventory-row .number {
  font-weight: 640;
}
.purpose {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
.area {
  text-align: right;
  font-variant-numeric: tabular-nums;
  color: var(--ink-muted);
}
</style>
