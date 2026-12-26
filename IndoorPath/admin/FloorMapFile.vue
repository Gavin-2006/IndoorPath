<script setup>
import { computed, ref } from "vue";
import { readFloorFile } from "./mapForms.js";
defineProps({ level: Object });
const map = defineModel();
const error = ref("");
const reading = ref(false);
const names = computed(() =>
  map.value.nodes.filter((a) => a.start && !a.disabled).map((a) => a.name),
);
async function load(event) {
  const file = event.target.files[0];
  map.value = null;
  error.value = "";
  if (!file) return;
  reading.value = true;
  try {
    if (file.size > 2000000)
      throw Error("文件太大，请让制图人员提供不超过 2 MB 的地图。");
    map.value = readFloorFile(await file.text());
  } catch (e) {
    event.target.value = "";
    error.value = e.name === "Error" ? e.message : "文件读取失败，请重新选择。";
  } finally {
    reading.value = false;
  }
}
</script>

<template>
  <label
    >{{ level.label }} 楼层地图
    <input
      type="file"
      accept=".json,application/json"
      required
      :disabled="reading"
      @change="load"
    />
  </label>
  <p v-if="reading">正在读取地图…</p>
  <p v-else-if="error" role="alert" class="error">{{ error }}</p>
  <template v-else-if="map">
    <div class="file-summary" role="status">
      <strong>{{ map.zones.length }} 个区域 · {{ map.edges.length }} 段通道</strong>
      <p>{{ map.zones.map((z) => z.name).join("、") }}</p>
      <p>可从{{ names.join("、") }}出发。</p>
    </div>
    <p>请确认这是 {{ level.label }} 的地图。导入后无法直接替换。</p>
  </template>
  <p v-else>请选择制图人员提供的楼层地图文件。照片和普通平面图不能直接导入。</p>
</template>

<style scoped>
input[type="file"] {
  padding: 0;
  height: auto;
  border: 0;
}
input::file-selector-button {
  font: inherit;
  cursor: pointer;
  background: var(--shade);
  color: var(--green);
  border: 1px solid var(--line);
  border-radius: 8px;
  padding: 8px 12px;
  margin-right: 10px;
}
.file-summary {
  background: var(--shade);
  padding: 14px;
  border-radius: 8px;
}
.file-summary p {
  margin-top: 5px;
}
</style>
