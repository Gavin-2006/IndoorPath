<script setup>
import { computed, watch } from "vue";
import { entrances, canConnect } from "./mapForms.js";
const props = defineProps({ map: Object });
const form = defineModel();
const kind = computed(() => form.value.kind);
const stops = computed(() => entrances(props.map, kind.value));
const higher = (start) =>
  stops.value.filter((end) => canConnect(props.map, kind.value, start, end));
const lower = computed(() =>
  stops.value.filter((start) =>
    stops.value.some((end) => canConnect(props.map, kind.value, start, end)),
  ),
);
const upper = computed(() => (form.value.from ? higher(form.value.from) : []));
watch(lower, (choices) => (form.value.from = choices.length === 1 ? choices[0] : null), {
  immediate: true,
});
watch(upper, (choices) => (form.value.to = choices.length === 1 ? choices[0] : null), {
  immediate: true,
});
const name = computed(() => (kind.value === "lift" ? "电梯" : "楼梯"));
</script>
<template>
  <label
    >要登记什么？<select v-model="form.kind" aria-label="通道类型">
      <option value="stairs">楼梯</option>
      <option value="lift">电梯</option>
    </select></label
  >
  <template v-if="lower.length">
    <label
      >从哪里上楼？<select aria-label="从哪里上楼？" v-model="form.from" required>
        <option :value="null" disabled>选择下层的{{ name }}口</option>
        <option v-for="a in lower" :key="a.label + a.nodeId" :value="a">
          {{ a.label }}
        </option>
      </select></label
    >
    <label
      >上楼后到哪里？<select
        aria-label="上楼后到哪里？"
        v-model="form.to"
        required
        :disabled="!form.from"
      >
        <option :value="null" disabled>选择上层的{{ name }}口</option>
        <option v-for="a in upper" :key="a.label + a.nodeId" :value="a">
          {{ a.label }}
        </option>
      </select></label
    >
    <label
      >通道名称<input
        v-model.trim="form.name"
        required
        maxlength="128"
        :placeholder="kind === 'lift' ? '例如大厅电梯' : '例如西侧楼梯'"
    /></label>
    <p>
      请核对两处出入口是否属于同一{{
        kind === "lift" ? "部电梯" : "座楼梯"
      }}。登记一次，上下楼都能用。
    </p>
  </template>
  <p v-else role="status">
    没有可新增的{{ name }}。{{
      kind === "lift" ? "至少两层" : "相邻两层"
    }}的地图都要有可用的{{ name }}口，已登记的组合不会重复显示。
  </p>
</template>
