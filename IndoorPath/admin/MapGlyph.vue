<script setup>
import { carLetter } from "../src/data/liftCars.js";
import { computed } from "vue";
import { palette } from "./floorObjects.js";
import { icons } from "./icons.js";
import { bearings, facingOf } from "../src/services/mapObjects.js";
import { curvedStairSections } from "../src/services/floorGeometry.js";
const props = defineProps({ item: Object, px: Number, closed: Boolean });
const f = computed(() => props.item);
const direction = computed(() => bearings.indexOf(facingOf(f.value)));
const horizontal = computed(() => direction.value % 2);
const w = computed(() => (horizontal.value ? f.value.depth : f.value.width));
const h = computed(() => (horizontal.value ? f.value.width : f.value.depth));
const symbol = computed(() =>
  Math.min(24 * props.px, Math.min(f.value.width, f.value.depth) * 0.83),
);
const letter = computed(() => f.value.kind === "lift" && carLetter(f.value.objectId));
const spacious = computed(
  () => f.value.width / props.px >= 62 && f.value.depth / props.px >= 37,
);
const steps = computed(() => (f.value.curve ? curvedStairSections(f.value) : []));
</script>
<template>
  <g pointer-events="none" :data-kind="item.kind" :data-facing="item.facing">
    <g v-if="item.curve" stroke="currentColor" :stroke-width="px">
      <line
        v-for="({ left, right }, i) of steps"
        :key="i"
        :x1="left.x"
        :y1="left.z"
        :x2="right.x"
        :y2="right.z"
      />
    </g>
    <g
      :transform="
        'translate(' + item.x + ' ' + item.z + ') rotate(' + direction * 90 + ')'
      "
      stroke="currentColor"
      fill="none"
      :stroke-width="px"
      stroke-linejoin="round"
    >
      <g v-if="item.kind === 'stairs' || item.curve">
        <template v-if="!item.curve"
          ><line
            v-for="i in 7"
            :key="i"
            :x1="-w * 0.5"
            :x2="w * 0.5"
            :y1="h * (i / 8 - 0.5)"
            :y2="h * (i / 8 - 0.5)"
            opacity=".52"
        /></template>
        <path
          d="M0 8V-8M-4 -4L0 -8L4 -4"
          stroke="#fff"
          stroke-width="4.6"
          :transform="'scale(' + Math.min(w / 11, h / 22, px * 1.8) + ')'"
        />
        <path
          d="M0 8V-8M-4 -4L0 -8L4 -4"
          stroke-width="1.8"
          :transform="'scale(' + Math.min(w / 11, h / 22, px * 1.8) + ')'"
        />
      </g>
      <line
        v-if="['lift', 'exit', 'water-dispenser'].includes(item.kind)"
        :x1="-w * 0.32"
        :x2="w * 0.32"
        :y1="-h / 2"
        :y2="-h / 2"
        :stroke-width="px * 2.8"
      />
    </g>
    <g
      v-if="letter"
      :transform="'translate(' + [item.x, item.z] + ')'"
      fill="currentColor"
      text-anchor="middle"
    >
      <path
        v-if="spacious"
        :d="icons.elevator"
        :transform="
          'translate(' + [-symbol, -symbol / 2] + ') scale(' + symbol / 24 + ')'
        "
        fill="none"
        stroke="currentColor"
        stroke-width="1.75"
        stroke-linejoin="round"
      />
      <text
        :x="spacious ? symbol * 0.5 : 0"
        :font-size="symbol * 0.72"
        dy=".34em"
        font-weight="700"
        >{{ letter }}{{ closed && !spacious ? " ×" : "" }}</text
      >
      <text
        v-if="closed && spacious && item.depth / px > 63"
        :y="symbol * 1.12"
        :font-size="px * 12"
        >已封闭</text
      >
      <path
        v-else-if="closed && spacious"
        :d="'M' + [-symbol, -symbol * 0.42] + 'l' + [symbol * 0.97, symbol * 0.86]"
        stroke="currentColor"
        :stroke-width="px * 2.4"
      />
    </g>
    <g
      v-else-if="!item.curve && item.kind !== 'stairs' && item.kind !== 'corridor'"
      :transform="
        'translate(' +
        [item.x - symbol / 2, item.z - symbol / 2] +
        ') scale(' +
        symbol / 24 +
        ')'
      "
    >
      <path
        :d="icons[palette[item.kind]?.[1] || 'equipment']"
        fill="none"
        stroke="currentColor"
        stroke-width="1.75"
        stroke-linejoin="round"
        stroke-linecap="round"
      />
    </g>
  </g>
</template>
