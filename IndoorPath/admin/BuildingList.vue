<script setup>
import { computed, nextTick, ref } from "vue";
import { newId } from "./mapForms.js";
import { request, segment } from "./api.js";

const props = defineProps({
  list: Array,
  current: String,
  write: Boolean,
  working: Boolean,
});
const emit = defineEmits(["refresh", "select", "notice"]);
const term = defineModel("term", { type: String, default: "" });
const filtered = computed(() =>
  props.list.filter((b) =>
    [b.id, b.name, b.draftName].some((s) =>
      s?.toLowerCase().includes(term.value.trim().toLowerCase()),
    ),
  ),
);
const dialog = ref(null),
  form = ref(null),
  busy = ref(false),
  error = ref("");
async function open(mode, b) {
  error.value = "";
  form.value = {
    mode,
    b,
    id: b?.id || newId("building"),
    name: (mode === "修改名称" && b?.draftName) || b?.name || "",
    floors: 1,
  };
  await nextTick();
  dialog.value.showModal();
}
function cancel() {
  if (!busy.value) form.value = null;
}
async function submit() {
  if (busy.value) return;
  busy.value = true;
  const { mode, id, name, floors, b } = form.value;
  const root = "/admin/buildings";
  try {
    if (!name) throw Error("请输入楼栋名称。");
    if (mode === "新增楼栋") {
      await request(root, "POST", { id, name, floors });
      term.value = "";
      emit("notice", "已创建楼栋草稿");
      emit("select", id, "draft", 2);
    } else if (mode === "修改名称") {
      if (name === (b.draftName || b.name)) throw Error("名称未修改。");
      await request(root + "/" + segment(id) + "/name", "PATCH", {
        name,
        snapshotId: b.draftId || b.snapshotId,
        edit: b.edit,
      });
      emit("notice", "名称已保存到草稿");
      emit("select", id, "draft", 0);
    } else {
      await request(root + "/" + segment(id) + "/visibility", "PATCH", {
        listed: !b.listed,
        snapshotId: b.snapshotId,
      });
      emit("notice", b.listed ? "楼栋已停用" : "楼栋已启用");
      emit("refresh");
    }
    form.value = null;
  } catch (e) {
    error.value =
      e.code === "conflict" && !b ? "创建失败，请关闭后重新添加。" : e.message;
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <section class="body building-list">
    <div class="tools">
      <label class="search"
        ><Icon name="search" /><input
          type="search"
          aria-label="搜索楼栋"
          placeholder="搜索楼栋名称"
          v-model="term"
      /></label>
      <span class="grow"></span>
      <button
        class="icon-button"
        title="刷新楼栋"
        aria-label="刷新楼栋"
        :disabled="working"
        @click="emit('refresh')"
      >
        <Icon name="reset" />
      </button>
      <button v-if="write" class="primary" :disabled="working" @click="open('新增楼栋')">
        <Icon name="plus" />新增楼栋
      </button>
    </div>
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>楼栋</th>
            <th>楼层</th>
            <th>房间</th>
            <th>发布状态</th>
            <th class="actions">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="b in filtered" :key="b.id">
            <td data-label="楼栋">
              <div>
                <b>{{ b.snapshotId ? b.name : b.draftName || b.name }}</b
                ><small v-if="current === b.id">当前楼栋</small>
              </div>
            </td>
            <td data-label="楼层">{{ b.floors == null ? "—" : b.floors + " 层" }}</td>
            <td data-label="房间">{{ b.rooms == null ? "—" : b.rooms + " 间" }}</td>
            <td data-label="发布状态">
              <div>
                <span
                  :class="
                    !b.snapshotId ? 'status draft' : b.listed ? 'status' : 'blocked'
                  "
                  >{{
                    !b.snapshotId
                      ? "未发布"
                      : b.listed
                        ? "已发布 · 第 " + b.revision + " 版"
                        : "已停用"
                  }}</span
                >
                <small v-if="b.draftId && b.snapshotId">{{
                  b.draftName && b.draftName !== b.name
                    ? "待改名为 " + b.draftName
                    : "有草稿"
                }}</small>
              </div>
            </td>
            <td data-label="操作">
              <button
                v-if="b.snapshotId"
                :disabled="working"
                @click="emit('select', b.id, 'live', 0)"
              >
                查看地图
              </button>
              <button
                v-if="b.draftId"
                :disabled="working"
                @click="emit('select', b.id, 'draft', 2)"
              >
                查看草稿
              </button>
              <button v-if="write" :disabled="working" @click="open('修改名称', b)">
                改名
              </button>
              <button
                v-if="write && b.snapshotId"
                :disabled="working"
                :class="{ danger: b.listed }"
                @click="open(b.listed ? '停用楼栋' : '启用楼栋', b)"
              >
                {{ b.listed ? "停用" : "启用" }}
              </button>
            </td>
          </tr>
        </tbody>
      </table>
      <div v-if="!filtered.length" class="empty">
        {{ term ? "没有匹配的楼栋" : "暂无楼栋" }}
      </div>
    </div>
    <p v-if="filtered.some((b) => b.draftId && b.snapshotId)" class="hint">
      有草稿时，楼层和房间数量按草稿统计。
    </p>
    <dialog v-if="form" ref="dialog" @cancel.prevent="cancel">
      <form @submit.prevent="submit">
        <div class="modal-title">
          <h2>{{ form.mode }}</h2>
          <button type="button" :disabled="busy" aria-label="关闭" @click="cancel">
            <Icon name="close" />
          </button>
        </div>
        <SessionWarning />
        <div class="fields">
          <template v-if="!form.b || form.mode === '修改名称'">
            <label
              >楼栋名称<input
                v-model.trim="form.name"
                maxlength="128"
                required
                placeholder="例如 图书馆"
            /></label>
            <template v-if="!form.b">
              <label
                >楼层数<input
                  v-model.number="form.floors"
                  required
                  type="number"
                  min="1"
                  max="200"
              /></label>
              <p>创建后，先导入一楼地图并添加房间。发布后访客才能看到这栋楼。</p>
            </template>
            <p v-else>名称随地图发布生效，历史版本保留原名。</p>
          </template>
          <p v-else>
            {{
              form.b.listed
                ? "停用「" +
                  form.name +
                  "」后，访客将无法在线获取该楼栋的地图。已下载的离线地图仍可能可用。"
                : "确认向访客开放「" + form.name + "」的已发布地图？"
            }}
          </p>
          <div v-if="error" role="alert" class="error">{{ error }}</div>
        </div>
        <footer>
          <button type="button" :disabled="busy" @click="cancel">取消</button
          ><button
            type="submit"
            class="primary"
            :class="{ red: form.mode === '停用楼栋' }"
            :disabled="busy"
          >
            {{
              !form.b
                ? "创建草稿"
                : form.mode === "修改名称"
                  ? "保存到草稿"
                  : form.b.listed
                    ? "确认停用"
                    : "确认启用"
            }}
          </button>
        </footer>
      </form>
    </dialog>
  </section>
</template>
<style scoped>
.hint {
  font-size: 13px;
  margin-top: 12px;
}
small {
  margin-top: 4px;
}
@media (max-width: 1080px) and (min-width: 681px) {
  td[data-label="操作"] {
    white-space: normal;
    max-width: 185px;
  }
}
@media (max-width: 400px) {
  .tools .search {
    flex-basis: 100%;
  }
  .icon-button {
    margin-left: auto;
  }
}
</style>
