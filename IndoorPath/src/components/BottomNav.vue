<template>
  <view class="bottom-nav" :class="{ fixed }">
    <button
      v-for="item in items"
      :key="item.id"
      :class="['nav-item', { active: active === item.id }]"
      :aria-current="active === item.id ? 'page' : undefined"
      @click="go(item)"
    >
      <view class="nav-symbol"
        ><GuideIcon
          :name="item.icon"
          :size="22"
          :color="active === item.id ? '#ac4328' : '#69665f'" /></view
      ><text>{{ item.name }}</text>
    </button>
  </view>
</template>
<script setup>
import { computed } from "vue";
import { isMember } from "../services/account.js";
import GuideIcon from "./GuideIcon.vue";
import { MAP_PAGE, openMainPage } from "../services/mainPages.js";
const props = defineProps({ active: { type: String, default: "map" }, fixed: Boolean });
const tabs = [
  { id: "map", name: "地图", icon: "layers", path: MAP_PAGE },
  { id: "search", name: "找房间", icon: "search", path: "/pages/search/search" },
  { id: "location", name: "当前位置", icon: "locate", path: "/pages/location/location" },
  { id: "profile", name: "我的", icon: "person", path: "/pages/profile/profile" },
];
const items = computed(() =>
  tabs.filter((item) => item.id !== "profile" || isMember.value),
);
function go(item) {
  if (item.id === props.active) return;
  openMainPage(item.path, props.active === "map");
}
</script>
<style scoped>
.bottom-nav {
  display: flex;
  flex-shrink: 0;
  justify-content: center;
  padding: 5px 12px calc(5px + env(safe-area-inset-bottom));
  border-top: 1px solid var(--line);
  background: var(--surface);
}
.bottom-nav.fixed {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 35;
  max-width: var(--content-width);
  margin: 0 auto;
}
.nav-item {
  flex: 1 1 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  color: var(--ink-muted);
  font-size: 12px;
  position: relative;
  min-height: 50px;
  max-width: 132px;
  padding: 3px 2px;
  line-height: 1.25;
}
.nav-item.active {
  color: var(--accent);
  font-weight: 680;
}
.nav-symbol {
  width: 44px;
  height: 26px;
  display: flex;
  justify-content: center;
  align-items: center;
  border-radius: 8px;
  transition: background-color var(--motion-short, 120ms) ease;
}
.active .nav-symbol {
  transform: translateY(-1px);
}
</style>
