<template>
  <view class="account-veil" @click="emit('cancel')" @touchmove.stop.prevent>
    <view
      class="account-prompt"
      role="dialog"
      aria-modal="true"
      :aria-label="heading"
      @click.stop
    >
      <view class="prompt-heading">
        <GuideIcon :name="isMember ? 'person' : 'lock'" :size="21" color="#ac4328" />
        {{ heading }}
      </view>
      <view class="prompt-copy">{{
        isMember
          ? "本机记录会保留，重新登录后可查看。"
          : "退出访客模式会清空本次对话和路线，并返回校内登录页。"
      }}</view>
      <view class="prompt-actions">
        <button class="secondary-button" tabindex="0" @click="emit('cancel')">
          取消
        </button>
        <button class="primary-button" tabindex="0" @click="signOut()">
          {{ isMember ? "退出登录" : "退出访客" }}
        </button>
      </view>
    </view>
  </view>
</template>
<script setup>
import { computed, getCurrentInstance, onMounted, onBeforeUnmount } from "vue";
import { isMember, loginNotice, signOut } from "../services/account.js";
import GuideIcon from "./GuideIcon.vue";

defineOptions({ options: { virtualHost: true } });
const emit = defineEmits(["cancel"]);
const heading = computed(() =>
  isMember.value ? "退出登录？" : loginNotice.value || "退出访客模式？",
);

// #ifdef H5
const owner = getCurrentInstance().proxy;
let opener;
function key(event) {
  if (event.key === "Escape") {
    event.preventDefault();
    emit("cancel");
  } else if (event.key === "Tab") {
    event.preventDefault();
    const [cancel, confirm] = owner.$el.querySelectorAll('[tabindex="0"]');
    (document.activeElement === cancel ? confirm : cancel).focus();
  }
}
onMounted(() => {
  opener = document.activeElement;
  owner.$el.querySelector('[tabindex="0"]').focus({ preventScroll: true });
  document.addEventListener("keydown", key);
});
onBeforeUnmount(() => {
  document.removeEventListener("keydown", key);
  opener?.focus({ preventScroll: true });
});
// #endif
</script>
<style scoped>
.account-veil {
  position: fixed;
  inset: 0;
  z-index: 120;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(42, 38, 33, 0.46);
  padding: 20px;
}
.account-prompt {
  width: 100%;
  max-width: 352px;
  background: var(--surface);
  color: var(--ink);
  border-radius: var(--radius-panel);
  padding: 22px 20px 18px;
  box-shadow: var(--shadow-float);
}
.prompt-heading,
.prompt-actions {
  display: flex;
  align-items: center;
  gap: 10px;
}
.prompt-heading {
  font-size: 19px;
  font-weight: 650;
}
.prompt-copy {
  margin: 12px 0 21px;
  font-size: 15px;
  line-height: 1.65;
  color: var(--ink-muted);
}
.prompt-actions button {
  flex: 1;
  margin: 0;
  min-height: 46px;
  font-size: 15px;
}
</style>
