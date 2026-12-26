<template>
  <button
    v-if="isMember"
    class="favorite-toggle"
    :class="{ saved, minimal: iconOnly }"
    :aria-label="saved ? '取消收藏' : '收藏地点'"
    :aria-pressed="saved"
    @click.stop="toggle"
  >
    <GuideIcon
      v-if="iconOnly"
      name="star"
      :solid="saved"
      :size="23"
      :color="saved ? '#ac4328' : '#69665f'"
    />
    <text v-else class="favorite-star" aria-hidden="true">{{ saved ? "★" : "☆" }}</text>
    <text v-if="!iconOnly">{{ saved ? "已收藏" : "收藏" }}</text>
  </button>
</template>

<script setup>
import GuideIcon from "./GuideIcon.vue";
import { isMember } from "../services/account.js";
import { computed } from "vue";
import { reportStorageIssue } from "../services/personalStorage.js";
import {
  isFavoriteRoom,
  refreshFavoriteRooms,
  toggleFavoriteRoom,
} from "../services/favoriteRooms.js";

const props = defineProps({ iconOnly: Boolean, room: { type: Object, required: true } });
if (isMember.value && !refreshFavoriteRooms())
  reportStorageIssue("收藏读取失败，请稍后重试");
const saved = computed(() => isFavoriteRoom(props.room));

function toggle() {
  if (!isMember.value) return;
  try {
    if (!toggleFavoriteRoom(props.room))
      return uni.showToast({ title: "地点已更新，请重新查找", icon: "none" });
    if (props.iconOnly)
      uni.showToast({ title: saved.value ? "已收藏" : "已取消收藏", icon: "none" });
  } catch {
    uni.showToast({ title: "没能保存更改，请重试", icon: "none" });
  }
}
</script>

<style scoped>
button.favorite-toggle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  flex-shrink: 0;
  max-width: 100%;
  min-height: 44px;
  margin: 0;
  padding: 6px 10px;
  border-radius: 10px;
  color: var(--accent);
  background: var(--accent-soft);
  font-size: 13px;
  font-weight: 600;
  line-height: 1.3;
}
button.favorite-toggle.saved {
  color: var(--destination-ink);
  background: var(--destination-soft);
}
.favorite-star {
  font-size: 17px;
}
button.favorite-toggle.minimal {
  width: 44px;
  min-height: 44px;
  padding: 0;
  background: none;
  border: 0;
}
</style>
