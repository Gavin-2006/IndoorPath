<template>
  <image
    aria-hidden="true"
    class="guide-icon"
    :style="{ width: size + 'px', height: size + 'px' }"
    :src="src"
  />
</template>
<script setup>
import { computed } from "vue";
import { guideSymbols } from "./guideSymbols.js";
const props = defineProps({
  name: { type: String, required: true },
  size: { type: Number, default: 20 },
  color: { type: String, default: "#302e2b" },
  solid: Boolean,
});
const src = computed(() => {
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" stroke="' +
    props.color +
    '" fill="' +
    (props.solid ? props.color : "none") +
    '"><path d="' +
    guideSymbols[props.name] +
    '"/></svg>';
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
});
</script>
<style scoped>
.guide-icon {
  display: block;
  flex: none;
}
</style>
