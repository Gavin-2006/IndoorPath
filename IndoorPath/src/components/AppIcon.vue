<template>
  <view
    :class="['app-icon', 'icon-' + name]"
    :style="{ width: size + 'px', height: size + 'px', color }"
    aria-hidden="true"
    ><view class="icon-shapes"
      ><view class="icon-stroke a" /><view class="icon-stroke b" /><view
        class="icon-stroke c" /></view
  ></view>
</template>
<script setup>
defineProps({
  name: { type: String, default: "search" },
  size: { type: Number, default: 22 },
  color: { type: String, default: "currentColor" },
});
</script>
<style scoped>
.app-icon {
  position: relative;
  flex-shrink: 0;
  display: block;
  line-height: 0;
}
.icon-shapes {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
}
.icon-layers .icon-shapes {
  top: 14%;
  right: 14%;
  bottom: 8%;
  left: 14%;
}
.icon-search .c,
.icon-person .c,
.icon-pin .c,
.icon-arrow .c,
.icon-close .c,
.icon-send .c,
.icon-plus .c,
.icon-stop .b,
.icon-stop .c,
.icon-edit .c,
.icon-copy .c,
.icon-chevron .b,
.icon-chevron .c {
  display: none;
}
.icon-stroke {
  position: absolute;
  border: 1.8px solid currentColor;
}
.icon-person .a {
  width: 37%;
  height: 37%;
  top: 7%;
  left: 31.5%;
  border-radius: 50%;
}
.icon-person .b {
  width: 75%;
  height: 44%;
  top: 52%;
  left: 12.5%;
  border-radius: 60% 60% 20% 20%;
}
.icon-search .a {
  width: 58%;
  height: 58%;
  border-radius: 50%;
  left: 14%;
  top: 14%;
}
.icon-search .b {
  width: 31%;
  height: 1.8px;
  border: 0;
  background: currentColor;
  transform: rotate(45deg);
  transform-origin: left center;
  left: 63%;
  top: calc(63% - 0.9px);
}
.icon-close .a,
.icon-close .b {
  left: 50%;
  top: 50%;
  width: 100%;
  height: 2px;
  border: 0;
  border-radius: 1px;
  background: currentColor;
}
.icon-close .a {
  transform: translate(-50%, -50%) rotate(45deg);
}
.icon-close .b {
  transform: translate(-50%, -50%) rotate(-45deg);
}
.icon-chevron .a {
  width: 44%;
  height: 44%;
  left: 35%;
  top: 50%;
  border-width: 1.8px 1.8px 0 0;
  transform: translate(-50%, -50%) rotate(45deg);
}
.icon-pin .a {
  width: 65%;
  height: 65%;
  border-radius: 50% 50% 50% 0;
  left: 17%;
  top: 5%;
  transform: rotate(-45deg);
}
.icon-pin .b {
  width: 20%;
  height: 20%;
  border-radius: 50%;
  top: 27%;
  left: 40%;
}
.icon-building .a {
  left: 12%;
  top: 8%;
  width: 75%;
  height: 84%;
  border-radius: 3px;
}
.icon-building .b {
  left: 33%;
  top: 28%;
  width: 34%;
  height: 22%;
  border-width: 2px 0;
}
.icon-building .c {
  left: 41%;
  top: 69%;
  width: 20%;
  height: 22%;
  border-bottom: 0;
}
.icon-arrow .a {
  left: 12%;
  top: 50%;
  width: 75%;
  height: 1.8px;
  border: 0;
  background: currentColor;
  transform: translateY(-50%);
}
.icon-arrow .b {
  left: 62%;
  top: 50%;
  width: 36%;
  height: 36%;
  border-width: 2px 2px 0 0;
  transform: translate(-50%, -50%) rotate(45deg);
}
.icon-target .a {
  box-sizing: border-box;
  left: 50%;
  top: 50%;
  width: 66%;
  height: 66%;
  border-radius: 50%;
  transform: translate(-50%, -50%);
}
.icon-target .b {
  left: 50%;
  top: 0;
  width: 1px;
  height: 100%;
  border: 0;
  background: currentColor;
  transform: translateX(-50%);
}
.icon-target .c {
  left: 0;
  top: 50%;
  width: 100%;
  height: 1px;
  border: 0;
  background: currentColor;
  transform: translateY(-50%);
}
.icon-wifi .a {
  width: 90%;
  height: 90%;
  left: 5%;
  top: 8%;
  border-width: 2px 0 0;
  border-radius: 50%;
}
.icon-wifi .b {
  width: 56%;
  height: 56%;
  left: 22%;
  top: 35%;
  border-width: 2px 0 0;
  border-radius: 50%;
}
.icon-wifi .c {
  width: 5px;
  height: 5px;
  left: 50%;
  top: 70%;
  transform: translateX(-50%);
  background: currentColor;
  border: 0;
  border-radius: 50%;
}
.icon-camera .a {
  width: 88%;
  height: 67%;
  left: 6%;
  top: 23%;
  border-radius: 4px;
}
.icon-camera .b {
  width: 33%;
  height: 33%;
  left: 33%;
  top: 39%;
  border-radius: 50%;
}
.icon-camera .c {
  width: 35%;
  height: 17%;
  left: 30%;
  top: 8%;
  border-bottom: 0;
  border-radius: 3px 3px 0 0;
}
.icon-layers .a,
.icon-layers .b,
.icon-layers .c {
  width: 65%;
  height: 45%;
  transform: rotate(-30deg) skewX(25deg);
  left: 16%;
  top: 10%;
  border-radius: 2px;
}
.icon-layers .b {
  top: 28%;
  border-top: 0;
}
.icon-layers .c {
  top: 46%;
  border-top: 0;
}
.icon-guide .a {
  top: 13%;
  left: 31%;
  width: 53%;
  height: 60%;
  border-bottom: 0;
  border-radius: 4px 4px 0 0;
}
.icon-guide .b {
  left: 16%;
  top: 46%;
  width: 42%;
  height: 37%;
  border-width: 0 1.8px 1.8px 0;
  border-bottom-right-radius: 4px;
}
.icon-guide .b::after {
  content: "";
  position: absolute;
  left: 0;
  bottom: -2.5px;
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: currentColor;
}
.icon-guide .c {
  top: 44%;
  left: 44%;
  width: 23%;
  height: 23%;
  border-width: 1.8px 0 0 1.8px;
  transform: rotate(45deg);
}
.icon-send .a,
.icon-plus .a,
.icon-plus .b {
  left: 50%;
  top: 50%;
  width: 1.8px;
  height: 66%;
  border: 0;
  border-radius: 1px;
  background: currentColor;
  transform: translate(-50%, -50%);
}
.icon-send .b {
  top: 34%;
  left: 50%;
  width: 40%;
  height: 40%;
  border-width: 1.8px 0 0 1.8px;
  transform: translate(-50%, -50%) rotate(45deg);
}
.icon-plus .b {
  transform: translate(-50%, -50%) rotate(90deg);
}
.icon-stop .a {
  left: 24%;
  top: 24%;
  width: 52%;
  height: 52%;
  border: 0;
  border-radius: 2px;
  background: currentColor;
}
.icon-edit .a {
  left: 38%;
  top: 12%;
  width: 23%;
  height: 66%;
  border-radius: 2px 2px 1px 1px;
  transform: rotate(42deg);
}
.icon-edit .b {
  left: 12%;
  bottom: 12%;
  width: 72%;
  height: 1.8px;
  border: 0;
  border-radius: 1px;
  background: currentColor;
}
.icon-copy .a,
.icon-copy .b {
  width: 54%;
  height: 56%;
  border-radius: 3px;
}
.icon-copy .a {
  left: 12%;
  top: 33%;
}
.icon-copy .b {
  left: 34%;
  top: 10%;
  border-width: 1.8px 1.8px 0 0;
  border-bottom-right-radius: 0;
}
.icon-history .a {
  top: 8%;
  left: 8%;
  width: 84%;
  height: 84%;
  border-radius: 50%;
}
.icon-history .b,
.icon-history .c {
  left: calc(50% - 0.8px);
  border: 0;
  border-radius: 1px;
  background: currentColor;
}
.icon-history .b {
  top: 26%;
  width: 1.6px;
  height: 28%;
}
.icon-history .c {
  top: calc(50% - 0.8px);
  width: 22%;
  height: 1.6px;
}
</style>
