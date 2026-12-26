<script setup>
import { ref, onMounted } from "vue";

const props = defineProps({
  title: String,
  confirm: String,
  items: Array,
  submit: Function,
  danger: Boolean,
  disabled: Boolean,
});
const emit = defineEmits(["close", "saved", "refresh"]);
const modal = ref(),
  busy = ref(false),
  error = ref(""),
  stale = ref(false);
onMounted(() => modal.value.showModal());
async function save() {
  if (busy.value || stale.value || props.disabled || !props.items.length) return;
  busy.value = true;
  error.value = "";
  try {
    const result = await props.submit();
    emit("saved", result);
  } catch (e) {
    stale.value = e.code === "conflict" || e.code === "not_found";
    error.value = stale.value ? "数据已变更，本批未提交。请刷新后重新选择。" : e.message;
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <dialog
    ref="modal"
    aria-labelledby="batch-title"
    @cancel.prevent="!busy && emit('close')"
  >
    <form @submit.prevent="save">
      <div class="modal-title">
        <h2 id="batch-title">{{ title }}</h2>
        <button type="button" aria-label="关闭" :disabled="busy" @click="emit('close')">
          <Icon name="close" />
        </button>
      </div>
      <SessionWarning />
      <div class="fields">
        <slot />
        <ul class="batch-review" tabindex="0">
          <li v-for="(item, i) in items" :key="i">{{ item }}</li>
        </ul>
        <slot name="fields" :busy="busy || stale" />
        <div v-if="error" role="alert" class="error">{{ error }}</div>
      </div>
      <footer>
        <button type="button" :disabled="busy" @click="emit('close')">取消</button>
        <button type="button" v-if="stale" class="primary" @click="emit('refresh')">
          刷新数据
        </button>
        <button
          v-else
          class="primary"
          :class="{ red: danger }"
          :disabled="busy || disabled || !items.length"
        >
          {{ busy ? "正在提交…" : confirm }}
        </button>
      </footer>
    </form>
  </dialog>
</template>
