<script setup>
import { computed, onMounted, ref, watch } from "vue";
import { request } from "./api.js";
import { parseNumbers, pasteRoster, readRoster, resetLimit } from "./personnel.js";
const props = defineProps({ selection: Set });
const emit = defineEmits(["close", "choose"]);
const modal = ref(),
  raw = ref(""),
  busy = ref(false),
  retain = ref(false),
  found = ref(null),
  issue = ref("");
const parsed = computed(() => parseNumbers(raw.value));
const matched = computed(() => parsed.value.numbers.filter((n) => found.value?.has(n)));
const missing = computed(() => parsed.value.numbers.filter((n) => !found.value?.has(n)));
const next = computed(
  () => new Set([...(retain.value ? props.selection : []), ...matched.value]),
);
const tooMany = computed(
  () => (found.value ? next.value.size : parsed.value.numbers.length) > resetLimit,
);
const blocked = computed(
  () =>
    busy.value ||
    tooMany.value ||
    (found.value ? !matched.value.length : !parsed.value.numbers.length),
);
onMounted(() => modal.value.showModal());
watch(
  raw,
  () => {
    found.value = null;
    issue.value = "";
  },
  { flush: "sync" },
);
async function load(event) {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  busy.value = true;
  issue.value = "";
  try {
    raw.value = await readRoster(file);
  } catch (e) {
    raw.value = "";
    found.value = null;
    issue.value = e.name === "Error" ? e.message : "读取失败，请重新选择文件。";
  } finally {
    busy.value = false;
  }
}
async function submit() {
  if (blocked.value) return;
  if (found.value) return emit("choose", next.value);
  busy.value = true;
  issue.value = "";
  try {
    const numbers = await request("/admin/personnel/match", "POST", {
      numbers: parsed.value.numbers,
    });
    found.value = new Set(numbers);
  } catch (e) {
    issue.value = e.message;
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <dialog
    ref="modal"
    aria-labelledby="picker-title"
    @cancel.prevent="!busy && emit('close')"
  >
    <form @submit.prevent="submit">
      <div class="modal-title">
        <h2 id="picker-title">按名单勾选</h2>
        <button type="button" aria-label="关闭" :disabled="busy" @click="emit('close')">
          <Icon name="close" />
        </button>
      </div>
      <SessionWarning />
      <div class="fields">
        <p>
          在全部校内人员中按完整编号查找，每次最多
          {{ resetLimit }} 人。这里只勾选人员，不会导入账号或重置密码。
        </p>
        <label
          >学号或工号<textarea
            v-model="raw"
            rows="4"
            autofocus
            :disabled="busy"
            spellcheck="false"
            placeholder="可粘贴 Excel 中的编号列，用换行或逗号分隔"
            @paste="pasteRoster"
          />
        </label>
        <input ref="file" type="file" accept=".txt,.csv" hidden @change="load" />
        <button type="button" class="link" :disabled="busy" @click="$refs.file.click()">
          选择 CSV / TXT 文件
        </button>
        <template v-if="found">
          <strong role="status"
            >已匹配 {{ matched.length }} 人，未找到 {{ missing.length }} 个编号</strong
          >
          <p v-if="missing.length" class="batch-review">
            未找到　{{ missing.join("、") }}
          </p>
          <details v-if="matched.length">
            <summary>查看匹配的编号</summary>
            <p class="batch-review">{{ matched.join("、") }}</p>
          </details>
          <label v-if="selection.size" class="check"
            ><input v-model="retain" type="checkbox" />保留之前勾选的
            {{ selection.size }} 人</label
          >
        </template>
        <p v-if="parsed.repeated.length" class="batch-review">
          已合并重复编号　{{ parsed.repeated.join("、") }}
        </p>
        <p v-if="parsed.invalid.length" class="batch-review">
          已排除格式无效的编号　{{ parsed.invalid.join("、") }}
        </p>
        <p v-if="tooMany || issue" class="error" role="alert">
          {{ tooMany ? "已超过 5000 人，请分批勾选。" : issue }}
        </p>
      </div>
      <footer>
        <button type="button" :disabled="busy" @click="emit('close')">取消</button>
        <button class="primary" :disabled="blocked">
          {{ busy ? "处理中…" : found ? "勾选 " + next.size + " 人" : "匹配编号" }}
        </button>
      </footer>
    </form>
  </dialog>
</template>
<style scoped>
.link {
  justify-self: start;
  padding: 0;
  margin-top: -8px;
}
summary {
  cursor: pointer;
  color: var(--green);
}
.batch-review {
  max-height: 16dvh;
}
</style>
