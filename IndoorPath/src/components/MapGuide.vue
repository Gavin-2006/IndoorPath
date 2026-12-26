<template>
  <view
    class="guide-mask"
    :class="{ waiting: placement?.step !== step }"
    role="dialog"
    aria-modal="true"
    aria-label="新手指引"
    tabindex="-1"
    @touchmove.stop.prevent
    @click.stop
  >
    <template v-if="placement?.step === step">
      <view class="highlight" :style="placement.highlight" />
      <button
        v-for="(item, index) in placement.controls"
        :key="item.title"
        class="guide-target"
        tabindex="0"
        :style="item.style"
        :aria-label="item.title"
        @click="emit('activate', step, index)"
      />
    </template>
    <view class="callout" :class="{ above: placement?.above }" :style="placement?.card">
      <view class="guide-body" @touchmove.stop>
        <view class="guide-meta">
          <text>新手指引　{{ step + 1 }} / {{ guideSteps.length }}</text>
          <button class="skip" tabindex="0" @click="finish">跳过</button>
        </view>
        <view aria-live="polite" :key="step" class="guide-copy">
          <view class="guide-title" role="heading" aria-level="2">{{
            current.title
          }}</view>
          <text>{{
            located && step === 0
              ? "点定位按钮回到起点。要换起点，点底部「当前位置」。"
              : instructions
          }}</text>
        </view>
        <view class="guide-actions">
          <view class="progress" aria-hidden="true">
            <view
              v-for="(item, index) in guideSteps"
              :key="index"
              :class="{ current: index === step }"
            />
          </view>
          <button v-if="step" class="previous" tabindex="0" @click="move(-1)">
            上一步
          </button>
          <button class="next" tabindex="0" @click="move(1)">
            {{ step === guideSteps.length - 1 ? "完成" : "下一步" }}
            <GuideIcon
              :name="step === guideSteps.length - 1 ? 'check' : 'arrow'"
              color="#ffffff"
              :size="16"
            />
          </button>
        </view>
      </view>
    </view>
  </view>
</template>
<script setup>
import {
  watch,
  computed,
  getCurrentInstance,
  onMounted,
  onBeforeUnmount,
  nextTick,
} from "vue";
import { guideSteps } from "../services/newcomerGuide.js";
import GuideIcon from "./GuideIcon.vue";
defineOptions({ options: { virtualHost: true } });

const props = defineProps({
  step: Number,
  placement: Object,
  located: Boolean,
  tourNotice: String,
});
const emit = defineEmits(["measure", "move", "finish", "activate"]);
const current = computed(() => guideSteps[props.step]);
const instructions = computed(() => {
  if (current.value.tour && props.tourNotice)
    return props.tourNotice + "。开放后可在这里试走。点「下一步」继续选房间。";
  const title =
    props.placement?.step === props.step && props.placement.controls[0]?.title;
  return current.value.copy.replace(/\{(.+?)\}/, (_, fallback) =>
    title ? "「" + title + "」" : fallback,
  );
});
function finish() {
  emit("finish");
}
function move(delta) {
  const next = props.step + delta;
  if (next >= guideSteps.length) return finish();
  if (next >= 0) emit("move", next);
}
function measure() {
  emit("measure", props.step);
}
watch(() => props.step, measure, { flush: "post" });
// #ifdef H5
const owner = getCurrentInstance().proxy;
let siblings = [];
function keydown(event) {
  if (event.key === "Escape") {
    event.preventDefault();
    finish();
  }
  if (event.key !== "Tab") return;
  const buttons = owner.$el.querySelectorAll('[tabindex="0"]');
  const first = buttons[0],
    last = buttons[buttons.length - 1];
  if (
    event.shiftKey &&
    (document.activeElement === first || document.activeElement === owner.$el)
  ) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}
// #endif
onMounted(async () => {
  uni.onWindowResize?.(measure);
  await nextTick();
  // #ifdef H5
  const mask = owner.$el;
  if (!mask?.parentElement) return;
  siblings = [...mask.parentElement.children].filter((el) => el !== mask && !el.inert);
  for (const item of siblings) item.inert = true;
  document.addEventListener("keydown", keydown);
  mask.focus({ preventScroll: true });
  // #endif
  measure();
});
onBeforeUnmount(() => {
  uni.offWindowResize?.(measure);
  // #ifdef H5
  document.removeEventListener("keydown", keydown);
  for (const item of siblings) item.inert = false;
  // #endif
});
</script>
<style scoped>
.guide-mask {
  position: absolute;
  inset: 0;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  z-index: 120;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  touch-action: pan-y;
  outline: none;
}
.guide-mask.waiting {
  background: rgba(29, 27, 24, 0.64);
}
.highlight {
  position: absolute;
  box-shadow: 0 0 0 200vmax rgba(29, 27, 24, 0.64);
  border: 2px solid #fff;
  pointer-events: none;
}
.guide-target {
  position: absolute;
  padding: 0;
  background: transparent;
  border-radius: 12px;
}
.callout {
  position: absolute;
  width: calc(100% - 32px);
  color: var(--ink);
  background: var(--surface);
  border-radius: var(--radius-panel);
  box-shadow: 0 8px 28px rgba(28, 23, 19, 0.14);
}
.callout::before {
  content: "";
  position: absolute;
  top: -7px;
  left: calc(var(--arrow-x) - 8px);
  height: 16px;
  width: 16px;
  border-radius: 3px;
  background: white;
  transform: rotate(45deg);
}
.above::before {
  top: auto;
  bottom: -7px;
}
.guide-body {
  position: relative;
  padding: 6px 19px 17px;
  max-height: calc(var(--available, 92vh) - env(safe-area-inset-bottom));
  overflow-y: auto;
}
.above .guide-body {
  max-height: calc(var(--available, 92vh) - var(--menu-bottom, env(safe-area-inset-top)));
}
.guide-meta,
.guide-actions,
.progress,
.guide-actions .next {
  display: flex;
  align-items: center;
}
.guide-meta {
  justify-content: space-between;
  color: var(--accent);
  font-size: 13px;
  font-weight: 650;
}
.guide-meta .skip,
.guide-actions .previous {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  min-width: 48px;
  color: var(--ink-muted);
  font-size: 14px;
  font-weight: 500;
}
.guide-meta .skip {
  margin-right: -10px;
}
.guide-copy {
  color: var(--ink-secondary);
  font-size: 15px;
  line-height: 1.65;
  animation: ip-content-enter var(--motion-short) var(--motion-ease) both;
}
.guide-title {
  color: var(--ink);
  font-size: 20px;
  font-weight: 700;
  line-height: 1.4;
  margin-bottom: 7px;
}
.guide-actions {
  margin-top: 17px;
  gap: 14px;
}
.guide-actions .next {
  justify-content: center;
  background: var(--accent);
  color: white;
  gap: 6px;
  font-size: 15px;
  font-weight: 650;
  min-height: 44px;
  min-width: 100px;
  border-radius: 12px;
}
.progress {
  margin-right: auto;
  gap: 5px;
}
.progress > view {
  background: #dfdcd6;
  width: 6px;
  height: 6px;
  border-radius: 3px;
}
.progress .current {
  width: 16px;
  background: var(--accent);
}
@media (max-width: 360px) {
  .guide-actions {
    gap: 8px;
  }
  .progress {
    gap: 3px;
  }
}
@media (max-height: 620px) {
  .guide-body {
    padding: 0 16px 12px;
  }
  .guide-actions {
    margin-top: 10px;
  }
  .guide-title {
    font-size: 18px;
    margin-bottom: 4px;
  }
  .guide-copy {
    font-size: 14px;
  }
}
</style>
