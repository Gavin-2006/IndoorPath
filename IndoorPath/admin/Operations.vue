<script setup>
import { ref, computed, onMounted, nextTick } from "vue";
import BatchBar from "./BatchBar.vue";
import BatchDialog from "./BatchDialog.vue";
import { request, segment } from "./api.js";
const props = defineProps({
  building: String,
  write: Boolean,
});
const emit = defineEmits(["notice"]);
const root = "/admin/publications/" + segment(props.building);
const term = defineModel("term", { type: String, default: "" });
const state = ref(null),
  busy = ref(false),
  refreshing = ref(false),
  error = ref(""),
  form = ref(null),
  dialog = ref(null);
const kinds = { alias: "房间别名", facility: "设施位置", entrance: "入口说明" };
const examples = {
  alias: "例如大讲堂",
  facility: "例如饮水机在门口左侧",
  entrance: "例如从南门进，右手边是电梯",
};
const query = ref("");
const placeName = (key) => state.value.places[key] || "原地点已停用";
const matches = computed(() =>
  Object.entries(state.value.places).filter(
    ([key, name]) =>
      (form.value.kind !== "alias" || !key.includes(":@") || key === form.value.place) &&
      name.toLowerCase().includes(query.value.trim().toLowerCase()),
  ),
);
function selectPlace(key) {
  form.value.place = key;
  query.value = "";
}
const entries = computed(() =>
  state.value.knowledge.filter((k) =>
    (k.detail + kinds[k.kind] + placeName(k.place)).includes(term.value.trim()),
  ),
);
const checked = ref(new Set());
const removal = ref(null);
function reviewRemoval() {
  if (!props.write || refreshing.value || !checked.value.size) return;
  removal.value = state.value.knowledge.filter((k) => checked.value.has(k.id));
}
function deleteBatch() {
  return request(root + "/knowledge/batch-delete", "POST", {
    entries: removal.value.map(({ id, edit }) => ({ id, edit })),
  });
}
async function load() {
  if (refreshing.value) return;
  refreshing.value = true;
  removal.value = null;
  checked.value.clear();
  try {
    state.value = await request(root + "/operations");
    error.value = "";
  } catch (e) {
    state.value = null;
    error.value = "地点资料加载失败。" + e.message;
  } finally {
    refreshing.value = false;
  }
}
onMounted(load);
async function edit(mode, item = {}) {
  error.value = "";
  query.value = "";
  form.value = { mode, place: "", kind: "alias", detail: "", ...item };
  await nextTick();
  dialog.value.showModal();
}
function cancel() {
  dialog.value.close();
  form.value = null;
  error.value = "";
}
async function save() {
  if (!props.write || busy.value) return;
  busy.value = true;
  error.value = "";
  const f = form.value;
  try {
    if (f.mode !== "delete" && !state.value.places[f.place])
      throw Error("请从列表里选一个地点。");
    if (f.mode === "delete") {
      await request(root + "/knowledge/" + f.id + "?edit=" + f.edit, "DELETE");
      emit("notice", "资料已删除");
    } else {
      await request(
        root + "/knowledge" + (f.id ? "/" + f.id : ""),
        f.id ? "PUT" : "POST",
        { place: f.place, detail: f.detail.trim(), kind: f.kind, edit: f.edit || 0 },
      );
      emit("notice", "资料已保存");
    }
    dialog.value.close();
    form.value = null;
    await load();
  } catch (e) {
    error.value =
      e.code === "not_found" ? "地点或资料已变更，请关闭窗口并刷新列表。" : e.message;
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <section class="operations">
    <div class="tools">
      <label class="search"
        ><Icon name="search" /><input
          type="search"
          aria-label="搜索地点资料"
          v-model="term"
          placeholder="搜索地点或内容"
      /></label>
      <span class="grow"></span
      ><button
        @click="load"
        :disabled="busy || refreshing"
        aria-label="刷新数据"
        title="刷新数据"
        class="icon-button"
      >
        <Icon name="reset" />
      </button>
      <button
        class="primary"
        v-if="write && state"
        :disabled="refreshing"
        @click="edit('save')"
      >
        <Icon name="plus" />新增资料
      </button>
    </div>
    <div v-if="error && !form" class="banner" role="alert">
      <span>{{ error }}</span>
      <button :disabled="refreshing" @click="load">重新加载</button>
    </div>
    <p v-if="refreshing && !state">正在读取地点资料…</p>
    <template v-if="state">
      <BatchBar
        v-if="write && state.knowledge.length"
        v-model="checked"
        :keys="entries.map((k) => k.id)"
        :disabled="refreshing"
        v-slot="{ disabled }"
      >
        <button class="danger" :disabled="disabled" @click="reviewRemoval">
          批量删除
        </button>
      </BatchBar>
      <BatchDialog
        v-if="removal"
        :title="'批量删除 · ' + removal.length + ' 条资料'"
        :items="
          removal.map((k) => [kinds[k.kind], placeName(k.place), k.detail].join(' · '))
        "
        danger
        confirm="确认删除"
        :submit="deleteBatch"
        @close="removal = null"
        @saved="
          emit('notice', '已删除 ' + $event + ' 条资料');
          load();
        "
        @refresh="load"
      >
        <p>以下资料将立即从访客端移除，删除后无法恢复。对应的房间和设施会保留。</p>
      </BatchDialog>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>类型</th>
              <th>地点</th>
              <th>内容</th>
              <th class="actions" v-if="write">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="k in entries"
              :key="k.id"
              :class="{ 'batch-checked': checked.has(k.id) }"
            >
              <td data-label="类型">
                <label v-if="write" class="batch-item">
                  <input
                    type="checkbox"
                    v-model="checked"
                    :value="k.id"
                    :disabled="refreshing"
                    :aria-label="'选择 ' + placeName(k.place) + ' ' + k.detail"
                  />
                  {{ kinds[k.kind] }}
                </label>
                <template v-else>{{ kinds[k.kind] }}</template>
              </td>
              <td data-label="地点">
                {{ placeName(k.place) }}
              </td>
              <td data-label="内容" class="detail">{{ k.detail }}</td>
              <td data-label="操作" v-if="write">
                <button :disabled="refreshing" @click="edit('save', k)">编辑</button
                ><button :disabled="refreshing" class="danger" @click="edit('delete', k)">
                  删除
                </button>
              </td>
            </tr>
          </tbody>
        </table>
        <p class="empty" v-if="!entries.length">
          {{ term ? "没有匹配的记录" : "暂无地点资料" }}
        </p>
      </div>
    </template>
    <dialog v-if="form" ref="dialog" @cancel.prevent="!busy && cancel()">
      <form @submit.prevent="save">
        <div class="modal-title">
          <h2>
            {{ form.mode === "delete" ? "删除资料" : form.id ? "编辑资料" : "新增资料" }}
          </h2>
          <button type="button" aria-label="关闭" :disabled="busy" @click="cancel">
            <Icon name="close" />
          </button>
        </div>
        <SessionWarning />
        <div class="fields">
          <p v-if="form.mode === 'delete'">
            确定删除“{{ placeName(form.place) }}”的{{ kinds[form.kind] }}「{{
              form.detail
            }}」吗？
          </p>
          <template v-else>
            <label
              >要补充什么？<select
                v-model="form.kind"
                @change="
                  form.kind === 'alias' && form.place.includes(':@') && selectPlace('')
                "
              >
                <option v-for="(v, k) in kinds" :key="k" :value="k">{{ v }}</option>
              </select></label
            >
            <div v-if="state.places[form.place]" class="selected-place">
              <strong>{{ placeName(form.place) }}</strong>
              <button type="button" class="link" @click="selectPlace('')">换地点</button>
            </div>
            <div v-else>
              <p v-if="form.place">原地点已停用，请重新选择。</p>
              <label
                >选择{{ form.kind === "alias" ? "房间" : "地点" }}
                <input
                  type="search"
                  v-model="query"
                  placeholder="输入房间号或名称查找"
                  @keydown.enter.prevent="
                    matches.length === 1 && selectPlace(matches[0][0])
                  "
                />
              </label>
              <div class="place-options">
                <button
                  type="button"
                  v-for="[key, name] in matches"
                  :key="key"
                  @click="selectPlace(key)"
                >
                  {{ name }}
                </button>
                <p v-if="!matches.length">没有找到，请核对名称和楼层是否已发布。</p>
              </div>
            </div>
            <label
              >{{ kinds[form.kind]
              }}<textarea
                required
                :placeholder="examples[form.kind]"
                maxlength="240"
                v-model="form.detail"
                rows="3"
              ></textarea>
            </label>
          </template>
          <p>{{ form.mode === "delete" ? "删除" : "保存" }}后立即生效，无需发布地图。</p>
          <div v-if="error" class="error" role="alert">{{ error }}</div>
        </div>
        <footer>
          <button type="button" :disabled="busy" @click="cancel">取消</button
          ><button
            class="primary"
            :class="{ red: form.mode === 'delete' }"
            :disabled="
              busy ||
              (form.mode !== 'delete' &&
                (!state.places[form.place] || !form.detail.trim()))
            "
          >
            {{ form.mode === "delete" ? "确认删除" : "保存并生效" }}
          </button>
        </footer>
      </form>
    </dialog>
  </section>
</template>
<style scoped>
.selected-place {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  color: var(--green);
}
.place-options {
  max-height: 169px;
  overflow: auto;
  margin-top: 6px;
  border-bottom: 1px solid var(--line);
}
.place-options button {
  width: 100%;
  justify-content: flex-start;
  white-space: normal;
  text-align: left;
  padding: 10px 8px;
  border: none;
  min-height: 42px;
  font-weight: 400;
}
.place-options p {
  padding: 10px 0;
}
</style>
