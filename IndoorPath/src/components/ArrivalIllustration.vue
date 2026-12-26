<template>
  <view class="arrival-illustration" aria-hidden="true">
    <image :src="guideSrc" @error="fallbackGuide" mode="aspectFit" />
    <text>{{ code }}</text>
  </view>
</template>
<script setup>
import { useGuideImage } from "../services/catalogSync.js";
const { guideSrc, fallbackGuide } = useGuideImage("arrival.svg");
defineProps({ code: String });
</script>
<style scoped>
.arrival-illustration {
  width: 232px;
  height: 142px;
  margin: 0 auto;
  position: relative;
}
.arrival-illustration image {
  width: 100%;
  height: 100%;
}
.arrival-illustration text {
  position: absolute;
  left: 80px;
  top: 60px;
  text-align: center;
  font-size: 11px;
  line-height: 19px;
  font-weight: 650;
  color: white;
  width: 51px;
  background: #372e29;
  border-radius: 4px;
}
</style>
