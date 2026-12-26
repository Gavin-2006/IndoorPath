<template>
  <view
    class="progress"
    :class="{
      'progress-live': phase === 'thinking',
      'progress-complete': !waiting && !reasoning?.interrupted,
      'progress-still': reducedMotion,
    }"
  >
    <view class="progress-icon" aria-hidden="true">
      <view class="progress-marker" />
    </view>
    <button
      v-if="hasText"
      class="progress-toggle"
      :aria-expanded="expanded"
      :aria-label="expanded ? '收起说明' : '展开说明'"
      @click="expanded = !expanded"
    >
      <text class="progress-title" role="status">{{ title }}</text>
      <text v-if="elapsed" class="progress-time" aria-hidden="true">{{ elapsed }}</text>
      <view class="progress-chevron" :class="{ open: expanded }">
        <AppIcon name="chevron" :size="13" />
      </view>
    </button>
    <view v-else class="progress-waiting">
      <text class="progress-title" role="status">{{ title }}</text>
      <text v-if="elapsed" class="progress-time" aria-hidden="true">{{ elapsed }}</text>
    </view>
    <view v-if="hasText && expanded" class="progress-details">
      <text class="progress-copy" user-select>{{ reasoning.text }}</text>
    </view>
  </view>
</template>

<script setup>
import { computed, ref, watch } from "vue";
import AppIcon from "./AppIcon.vue";

defineOptions({ options: { virtualHost: true } });
const props = defineProps({
  phase: { type: String, required: true },
  startedAt: { type: Number, default: null },
  reasoning: { type: Object, default: null },
  reducedMotion: Boolean,
});

const now = ref(Date.now());
const expanded = ref(false);
const hasText = computed(() => Boolean(props.reasoning?.text.trim()));
const waiting = computed(() => ["photo", "connecting", "thinking"].includes(props.phase));
const title = computed(() => {
  switch (props.phase) {
    case "photo":
      return "正在识别房间号";
    case "connecting":
      return "正在发送问题";
    case "thinking":
      return "正在准备回答";
    default:
      return props.reasoning?.interrupted ? "回答中断" : "补充说明";
  }
});
const elapsed = computed(() => {
  const start = props.reasoning?.startedAt ?? props.startedAt;
  if (start === null) return "";
  const end = props.reasoning?.endedAt ?? now.value;
  const seconds = Math.floor(Math.max(0, end - start) / 1000);
  return seconds ? seconds + " 秒" : waiting.value ? "" : "不到 1 秒";
});

watch(
  () => props.startedAt,
  () => {
    expanded.value = false;
    now.value = Date.now();
  },
);
watch(
  waiting,
  (active, _previous, onCleanup) => {
    if (!active) return;
    now.value = Date.now();
    const timer = setInterval(() => {
      now.value = Date.now();
    }, 1000);
    onCleanup(() => clearInterval(timer));
  },
  { immediate: true },
);
</script>

<style scoped>
.progress {
  position: relative;
  width: 100%;
  max-width: 100%;
  margin: 0 0 10px;
  overflow: hidden;
  border-left: 2px solid var(--accent-line);
  border-radius: 3px var(--radius-control) var(--radius-control) 3px;
  background: var(--surface-subtle);
  color: var(--ink-secondary);
}
.progress .progress-toggle,
.progress-waiting {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 8px;
  width: 100%;
  min-height: 44px;
  padding: 6px 10px 6px 38px;
  color: inherit;
  font-size: 13px;
  line-height: 1.45;
}
.progress .progress-toggle {
  border-radius: 5px;
}
.progress-title {
  font-weight: 600;
}
.progress-time {
  margin-left: auto;
  color: var(--ink-muted);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.progress-chevron {
  flex: none;
  display: flex;
  align-items: center;
  transform: rotate(90deg);
  transition: transform var(--motion-short, 120ms) var(--motion-ease);
}
.progress-chevron.open {
  transform: rotate(270deg);
}
.progress-icon {
  position: absolute;
  z-index: 1;
  top: 12px;
  left: 10px;
  width: 20px;
  height: 20px;
  pointer-events: none;
  color: var(--accent);
  background: radial-gradient(
    circle at 4px 15px,
    var(--accent-line) 1.5px,
    transparent 1.7px
  );
}
.progress-icon::before,
.progress-icon::after {
  content: "";
  position: absolute;
  box-sizing: border-box;
}
.progress-icon::before {
  top: 4px;
  left: 4px;
  width: 12px;
  height: 12px;
  border-right: 2px solid var(--accent-line);
  border-bottom: 2px solid var(--accent-line);
  border-bottom-right-radius: 4px;
}
.progress-icon::after {
  top: 1.5px;
  left: 12.5px;
  width: 5px;
  height: 5px;
  border: 1px solid currentColor;
  border-radius: 50%;
  background: var(--surface-subtle);
}
.progress-marker {
  position: absolute;
  z-index: 1;
  top: 13px;
  left: 2px;
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: currentColor;
}
.progress-live .progress-marker {
  animation: guide-trace 2.8s linear infinite;
}
/* Fade at both ends so the loop never runs the route backwards. */
@keyframes guide-trace {
  0% {
    opacity: 0;
    transform: translate(0, 0);
  }
  12% {
    opacity: 1;
    transform: translate(0, 0);
  }
  42% {
    transform: translate(8px, 0);
  }
  49% {
    transform: translate(10px, -1px);
  }
  56% {
    transform: translate(11px, -3px);
  }
  82%,
  90% {
    opacity: 1;
    transform: translate(11px, -11px);
  }
  100% {
    opacity: 0;
    transform: translate(11px, -11px);
  }
}
.progress-complete .progress-marker {
  transform: translate(11px, -11px);
}
.progress-details {
  margin: 0 10px;
  padding: 8px 0 10px;
  border-top: 1px solid var(--line);
  animation: guide-details-in 160ms var(--motion-ease) both;
}
@keyframes guide-details-in {
  from {
    opacity: 0.45;
  }
}
.progress-copy {
  display: block;
  font-size: 13px;
  line-height: 1.7;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.progress-still .progress-marker {
  animation: none;
}
.progress-still .progress-chevron {
  transition: none;
}
@media (prefers-reduced-motion: reduce) {
  .progress .progress-marker {
    animation: none;
  }
  .progress .progress-chevron {
    transition: none;
  }
}
</style>
