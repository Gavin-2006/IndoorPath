<script setup>
import { computed } from "vue";

const props = defineProps({
  keys: { type: Array, required: true },
  label: { type: String, default: "全选筛选结果" },
  limit: { type: Number, default: 500 },
  unit: { type: String, default: "项" },
  disabled: Boolean,
});
const selection = defineModel({ type: Set, required: true });
const visible = computed(
  () => props.keys.filter((key) => selection.value.has(key)).length,
);
function toggle(checked) {
  const next = new Set(selection.value);
  for (const key of props.keys) {
    if (checked) next.add(key);
    else next.delete(key);
  }
  selection.value = next;
}
</script>
<template>
  <div
    class="batch-bar"
    role="group"
    aria-label="批量操作"
    :class="{ populated: selection.size }"
  >
    <label class="check">
      <input
        type="checkbox"
        :checked="!!keys.length && visible === keys.length"
        :indeterminate="visible > 0 && visible < keys.length"
        :disabled="disabled || !keys.length"
        @change="toggle($event.target.checked)"
      />
      {{ label }}
    </label>
    <slot name="more" />
    <span role="status" v-if="selection.size">
      已选 {{ selection.size }} {{ unit
      }}<template v-if="selection.size > visible"
        >，含未显示的 {{ selection.size - visible }} {{ unit }}</template
      >
    </span>
    <button
      v-if="selection.size"
      class="link"
      :disabled="disabled"
      @click="selection = new Set()"
    >
      清空选择
    </button>
    <div class="actions">
      <slot :disabled="disabled || !selection.size || selection.size > limit" />
    </div>
    <span v-if="selection.size > limit" class="error" role="alert"
      >一次最多处理 {{ limit }} {{ unit }}，请减少选择。</span
    >
  </div>
</template>
<style scoped>
.batch-bar {
  position: sticky;
  top: 0;
  z-index: 1;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 12px;
  padding: 7px 12px 7px 18px;
  margin-bottom: 10px;
  border-radius: 10px;
  background: #efefea;
  font-size: 13px;
  color: #575951;
}
.populated {
  background: #e4f0e9;
  color: var(--green);
}
label {
  cursor: pointer;
  font-size: 13px;
}
.actions {
  margin-left: auto;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.batch-bar :deep(button) {
  font-size: 13px;
  min-height: 32px;
  padding: 4px 10px;
}
.batch-bar :deep(.link) {
  padding-inline: 2px;
}
.actions :deep(.danger) {
  color: #a73825;
}
@media (max-width: 680px) {
  .batch-bar {
    padding: 8px 10px;
    gap: 6px 10px;
  }
  .actions :deep(button) {
    padding-inline: 8px;
  }
}
</style>
