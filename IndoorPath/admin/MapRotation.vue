<script setup>
defineProps({ angle: Number });
const emit = defineEmits(["turn"]);
</script>
<template>
  <button
    aria-label="向左旋转地图"
    :title="'左转 45° · 右键拖动可自由旋转（当前 ' + Math.round(angle) + '°）'"
    @click="emit('turn', -45)"
  >
    <Icon name="rotate" :size="16" style="transform: scaleX(-1)" />
  </button>
  <button
    aria-label="向右旋转地图"
    :title="'右转 45° · 右键拖动可自由旋转（当前 ' + Math.round(angle) + '°）'"
    @click="emit('turn', 45)"
  >
    <Icon name="rotate" :size="16" />
  </button>
</template>
