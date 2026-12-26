<template>
  <view class="arrival-mask" @click.self="emit('close')">
    <view
      class="arrival-dialog"
      role="dialog"
      aria-modal="true"
      :aria-label="facility ? '确认到达卫生间' : '核对房间号后确认到达'"
    >
      <view class="dialog-grip" />
      <view class="dialog-title">{{ facility ? "到卫生间了吗？" : "房间号对吗？" }}</view>
      <view class="door-sign"
        ><text>{{ room.floor }}F · {{ room.zoneName }}</text
        ><text>{{ room.code }}</text
        ><text>{{ roomLabel(room) }}</text></view
      >
      <view class="dialog-copy">{{
        isMember
          ? "确认后结束导航，可在「我的」回看路线。"
          : "确认后结束导航。访客模式不保存导航记录。"
      }}</view>
      <button class="primary-button" :disabled="busy" @click="emit('confirm')">
        {{ busy ? "正在保存" : "确认到达" }}
      </button>
      <button class="continue-button" :disabled="busy" @click="emit('close')">
        还没到，继续导航
      </button>
    </view>
  </view>
</template>
<script setup>
import { roomLabel } from "../services/roomLabel.js";
import { computed } from "vue";
import { isMember } from "../services/account.js";
defineOptions({ options: { virtualHost: true } });
const props = defineProps({ room: { type: Object, required: true }, busy: Boolean });
const facility = computed(() => props.room.id.startsWith("wc-"));
const emit = defineEmits(["confirm", "close"]);
</script>
<style scoped>
.arrival-mask {
  position: fixed;
  inset: 0;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: 100;
  background: rgba(42, 38, 33, 0.55);
  display: flex;
  align-items: flex-end;
  justify-content: center;
}
.arrival-dialog {
  animation: ip-content-enter var(--motion-floor, 280ms) var(--motion-ease) both;
  width: 100%;
  max-width: 480px;
  max-height: 90vh;
  overflow-y: auto;
  padding: 12px 16px calc(14px + env(safe-area-inset-bottom));
  border-radius: 18px 18px 0 0;
  background: var(--surface);
  color: var(--ink);
  text-align: center;
  overflow-wrap: break-word;
  overflow-wrap: anywhere;
}
.dialog-grip {
  width: 32px;
  height: 4px;
  border-radius: 4px;
  background: var(--line);
  margin: 0 auto 12px;
}
.dialog-title {
  font-size: 25px;
  font-weight: 680;
  margin: 3px 0 12px;
}
.door-sign {
  padding: 12px 14px;
  border-radius: var(--radius-control);
  box-shadow: inset 4px 0 var(--destination);
  background: var(--sign);
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.door-sign text {
  font-size: 14px;
  color: var(--sign-text);
}
.door-sign text:nth-child(2) {
  font-size: 28px;
  font-weight: 700;
  line-height: 1.25;
  color: var(--surface);
}
.dialog-copy {
  font-size: 14px;
  line-height: 1.65;
  color: var(--ink-muted);
  margin: 12px 0;
}
.continue-button {
  width: 100%;
  min-height: 44px;
  font-size: 14px;
  color: var(--accent);
  display: flex;
  justify-content: center;
  align-items: center;
}
/* #ifdef H5 */
@media (min-width: 760px) {
  .arrival-mask {
    align-items: center;
  }
  .arrival-dialog {
    padding: 18px 24px;
    border-radius: var(--radius-panel);
  }
  .dialog-grip {
    display: none;
  }
}
/* #endif */
</style>
