<template>
  <view class="route-timeline">
    <view class="timeline-endpoint origin">
      <view class="timeline-marker start-marker" />
      <view class="endpoint-info"
        ><text class="endpoint-caption">起点 · {{ startFloor }}F</text
        ><text class="endpoint-name">{{ startName }}</text></view
      >
      <button
        v-if="editable"
        class="endpoint-action"
        aria-label="更新位置"
        @click="emit('change-start')"
      >
        更换
      </button>
    </view>
    <button
      v-for="(step, index) in steps"
      :key="step.id"
      :class="['timeline-leg', { active: activeIndex === index }]"
      :aria-label="`在地图上看第${index + 1}步，${step.floor}楼，${step.title}。${step.copy}`"
      :aria-pressed="activeIndex === index"
      @click="emit('view-floor', step.floor, index, step.legIndex)"
    >
      <view class="timeline-marker">
        <view class="number-marker">{{ index + 1 }}</view>
      </view>
      <view class="leg-info">
        <view class="leg-heading">
          <text class="leg-title">{{ step.title }}</text>
          <text v-if="route.crossFloor" class="level">{{ step.floor }}F</text>
        </view>
        <view class="leg-copy"><RouteText :value="step.copy" /></view>
      </view>
      <AppIcon name="chevron" :size="14" />
    </button>
    <view class="timeline-endpoint destination">
      <view class="timeline-marker end-marker" />
      <view class="endpoint-info"
        ><text class="endpoint-caption"
          >终点 · {{ route.room.floor }}F · {{ route.room.zoneName }}</text
        ><text class="endpoint-name"
          >{{ route.room.code
          }}<text
            v-if="route.room.name !== route.room.code && !route.room.id.startsWith('wc-')"
            class="destination-name"
            >{{ roomLabel(route.room) }}</text
          ></text
        ></view
      >
      <button
        v-if="editable"
        class="endpoint-action"
        aria-label="更换目的地"
        @click="emit('change-destination')"
      >
        更换
      </button>
    </view>
  </view>
</template>
<script setup>
import { roomLabel } from "../services/roomLabel.js";
import { computed } from "vue";
import { manualSteps } from "../services/navigationJourney.js";
import RouteText from "./RouteText.vue";
import AppIcon from "./AppIcon.vue";

const props = defineProps({
  route: { type: Object, required: true },
  startFloor: Number,
  startName: String,
  activeIndex: { type: Number, default: -1 },
  editable: { type: Boolean, default: true },
});
const steps = computed(() => manualSteps(props.route));
const emit = defineEmits(["view-floor", "change-start", "change-destination"]);
</script>
<style scoped>
.route-timeline {
  position: relative;
  margin-top: 8px;
  line-height: 1.4;
}
.route-timeline::before {
  content: "";
  position: absolute;
  top: 22px;
  bottom: 22px;
  left: 15px;
  width: 2px;
  background: var(--line);
}
.timeline-endpoint,
.timeline-leg {
  position: relative;
  display: flex;
  align-items: center;
  gap: 8px;
  text-align: left;
}
.timeline-endpoint {
  min-height: 44px;
}
.timeline-marker {
  position: relative;
  z-index: 1;
  flex: 0 0 32px;
  width: 32px;
  display: flex;
  align-items: center;
  justify-content: center;
}
.start-marker::after,
.end-marker::after {
  content: "";
  display: block;
  width: 10px;
  height: 10px;
  border: 2px solid var(--surface-subtle);
  border-radius: 50%;
  background: var(--accent);
}
.end-marker::after {
  background: var(--destination);
}
.endpoint-info,
.leg-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3rpx;
  overflow-wrap: break-word;
  overflow-wrap: anywhere;
}
.endpoint-caption {
  font-size: 12px;
  color: var(--ink-muted);
}
.endpoint-name {
  font-size: 15px;
  color: var(--ink);
  font-weight: 600;
  line-height: 1.4;
}
.destination-name {
  margin-left: 12rpx;
  font-size: 13px;
  font-weight: 400;
}
.endpoint-action {
  flex-shrink: 0;
  min-height: 44px;
  padding: 4px 8px;
  font-size: 13px;
  color: var(--accent);
}
.timeline-leg {
  width: 100%;
  min-height: 56px;
  margin: 5px 0;
  padding: 9px 9px 9px 0;
  align-items: flex-start;
  border-radius: 12rpx;
  background: var(--surface);
  color: var(--ink-muted);
}
.number-marker {
  width: 23px;
  height: 23px;
  line-height: 23px;
  border-radius: 50%;
  text-align: center;
  font-size: 13px;
  font-weight: 650;
  background: var(--accent-soft);
  color: var(--accent);
}
.leg-heading {
  display: flex;
  align-items: center;
  gap: 7px;
}
.leg-title {
  font-size: 15px;
  line-height: 1.45;
  font-weight: 600;
  color: var(--ink);
}
.level {
  color: var(--ink-muted);
  font-size: 12px;
  white-space: nowrap;
}
.leg-copy {
  font-size: 14px;
  line-height: 1.55;
  color: var(--ink-secondary);
}
.timeline-leg.active {
  background: var(--accent-soft);
}
.timeline-leg.active .number-marker {
  background: var(--accent);
  color: var(--surface);
}
.timeline-leg.active .leg-title {
  color: var(--accent);
}
</style>
