<template>
  <text
    ><text
      v-for="(part, index) in parts"
      :key="index"
      :class="{ unit: index % 2 === 1 }"
      >{{ part }}</text
    ></text
  >
</template>
<script setup>
import { computed } from "vue";
defineOptions({ options: { virtualHost: true } });
const props = defineProps({ value: { type: String, required: true } });
const parts = computed(() =>
  props.value.split(
    /([东西]\d{4}(?:茶水间|接待室|报告厅)?|[男女]卫生间|[左右]手边|[左右]转)/,
  ),
);
</script>
<style scoped>
.unit {
  white-space: nowrap;
  overflow-wrap: normal;
}
</style>
