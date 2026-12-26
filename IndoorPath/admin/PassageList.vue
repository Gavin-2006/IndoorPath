<script setup>
import { computed, nextTick, onUnmounted, ref, shallowRef, watch } from "vue";
import BatchBar from "./BatchBar.vue";
import BatchDialog from "./BatchDialog.vue";
import PassagePreview from "./PassagePreview.vue";
import { localTime, operatorName } from "./records.js";
import { request, segment, publications } from "./api.js";
import { passageRows, passageTypes } from "./passageMap.js";

const props = defineProps({
  building: String,
  preview: Object,
  targets: Map,
  live: Boolean,
  editable: Boolean,
  maintain: Boolean,
  working: Boolean,
});
const filters = defineModel("filters", { type: Object, required: true });
const emit = defineEmits(["locate", "edit", "notice", "status", "refresh"]);
const root = "/admin/publications/" + segment(props.building);
const state = ref(null);
const table = ref(null);
const loading = ref(false),
  busy = ref(false),
  error = ref("");
const dialog = ref(null),
  selected = ref(null),
  reason = ref(""),
  saveError = ref("");
const records = ref(null),
  showRecords = ref(false);
async function historyDialog() {
  showRecords.value = true;
  await nextTick();
  records.value.showModal();
}
const snapshot = computed(() => props.preview.map.manifest.building.snapshotId);
const status = computed(() => state.value?.status);
const rows = computed(() =>
  passageRows(props.targets, status.value, state.value?.history),
);
const floors = computed(() =>
  [...new Set(rows.value.flatMap((r) => r.floors))].sort((a, b) => a - b),
);
const actions = computed(
  () => props.editable || (props.live && props.maintain && !!status.value),
);
const filtered = computed(() => {
  const { term, group, floor, condition } = filters.value;
  const query = term.trim().toLowerCase();
  if (condition && props.live && !status.value) return [];
  return rows.value.filter((row) => {
    if (group && row.kind !== group) return false;
    if (floor && !row.floors.includes(floor)) return false;
    if (condition === "emergency" && !row.emergency) return false;
    if (condition === "closed" && !row.blocked) return false;
    if (condition === "open" && row.blocked) return false;
    return row.search.includes(query);
  });
});
const checked = ref(new Set());
const pending = shallowRef(null);
const eligible = (row) => (props.editable ? !!row.item && !row.fixed : row.canToggle);
const availableKeys = computed(() => filtered.value.filter(eligible).map((r) => r.key));
const chosen = computed(() =>
  rows.value.filter((r) => checked.value.has(r.key) && eligible(r)),
);
const toClose = computed(() => chosen.value.filter((r) => !r.blocked));
const toOpen = computed(() => chosen.value.filter((r) => r.blocked));
const needsReason = computed(() => !props.editable || pending.value?.closed);
function review(closed) {
  const items = closed ? toClose.value : toOpen.value;
  if (!actions.value || !items.length || loading.value || props.working || busy.value)
    return;
  hideMap();
  reason.value = "";
  pending.value = {
    closed,
    items,
    skipped: checked.value.size - items.length,
    floors: items.filter((r) => r.kind === "floor").map((r) => r.name),
    title: props.editable
      ? closed
        ? "批量封闭"
        : "批量开放"
      : closed
        ? "批量紧急封闭"
        : "批量解除紧急封闭",
    draft: props.editable ? props.preview.draft : null,
    snapshotId: snapshot.value,
    passageRevision: status.value?.passageRevision,
  };
}
async function applyBatch() {
  const { items, closed, draft, snapshotId, passageRevision } = pending.value;
  const change = { closed, reason: needsReason.value ? reason.value.trim() : null };
  if (draft) {
    return publications(props.building).passages(draft, {
      change,
      connectors: items.filter((r) => r.kind !== "edge").map((r) => r.item.id),
      edges: items
        .filter((r) => r.kind === "edge")
        .map(({ item }) => ({ floor: item.floor, edge: item.edge })),
    });
  }
  return request(root + "/passages/batch", "PUT", {
    ...change,
    snapshotId,
    passageRevision,
    targets: items.map((r) => r.key),
  });
}
function completed(update) {
  const { items, draft, closed } = pending.value;
  pending.value = null;
  checked.value.clear();
  if (draft) {
    emit("notice", items.length + " 处通道修改已保存到草稿");
    emit("refresh");
  } else {
    state.value.status = update;
    emit("status", update);
    emit("notice", (closed ? "已紧急封闭 " : "已解除紧急封闭 ") + items.length + " 处");
    void load();
  }
}
const peek = shallowRef(null);
let hoverTimer;
function cancelTimer() {
  clearTimeout(hoverTimer);
}
function hideMap() {
  cancelTimer();
  peek.value = null;
}
function showMap(event, row) {
  const keyboard = event.type === "focus";
  if (
    row.removed ||
    (keyboard
      ? !event.currentTarget.matches(":focus-visible")
      : event.pointerType !== "mouse")
  )
    return;
  const anchor = event.currentTarget.closest("td");
  cancelTimer();
  if (peek.value?.anchor === anchor) return;
  if (keyboard) {
    peek.value = { row, anchor };
    return;
  }
  // Wait for the pointer to settle, including when scrolling moves a new row under it.
  peek.value = null;
  hoverTimer = setTimeout(() => {
    if (anchor.isConnected && anchor.matches(":hover")) peek.value = { row, anchor };
  }, 100);
}
function leaveMap() {
  cancelTimer();
  if (peek.value) hoverTimer = setTimeout(hideMap, 130);
}
watch(filtered, hideMap);
onUnmounted(hideMap);
function actionLabel(row) {
  if (props.editable) return row.blocked ? "发布后开放" : "发布后封闭";
  if (!row.emergency) return "紧急封闭";
  return row.otherBlock ? "解除封闭" : "恢复通行";
}
let sequence = 0;
async function load() {
  const ticket = ++sequence;
  if (!props.live) {
    loading.value = false;
    error.value = "";
    return;
  }
  loading.value = true;
  error.value = "";
  try {
    const result = await request(root + "/operations");
    if (sequence !== ticket) return;
    if (result.status.snapshotId !== snapshot.value)
      throw Error("地图已有新版本，请刷新数据。");
    state.value = result;
    emit("status", result.status);
  } catch (e) {
    if (sequence !== ticket) return;
    state.value = null;
    emit("status", null);
    error.value = e.message;
  } finally {
    if (sequence === ticket) loading.value = false;
  }
}
watch(
  [() => props.preview, () => props.live],
  async () => {
    state.value = null;
    checked.value.clear();
    pending.value = null;
    const key = filters.value.returnKey;
    delete filters.value.returnKey;
    await load();
    if (!key) return;
    await nextTick();
    const link = table.value?.querySelector(
      '[data-passage="' + CSS.escape(key) + '"] .locate-link',
    );
    link?.focus({ preventScroll: true });
    hideMap();
    link?.scrollIntoView({ block: "nearest" });
  },
  { immediate: true },
);
onUnmounted(() => sequence++);
function locate(row) {
  hideMap();
  if (!row.removed) emit("locate", row.key, row.detail);
}
async function change(row) {
  if (props.editable) {
    const edge = row.kind === "edge";
    emit("edit", edge ? "passage" : "connector", {
      ...row.item,
      title: [row.name, row.level].filter(Boolean).join(" · "),
    });
    return;
  }
  if (!props.maintain || !props.live || !row.canToggle || !status.value) return;
  selected.value = row;
  reason.value = saveError.value = "";
  await nextTick();
  dialog.value.showModal();
}
async function save() {
  if (busy.value || !reason.value.trim() || !status.value) return;
  busy.value = true;
  const row = selected.value;
  const closed = !row.emergency;
  try {
    const update = await request(root + "/passages", "PUT", {
      snapshotId: snapshot.value,
      passageRevision: status.value.passageRevision,
      target: row.key,
      closed,
      reason: reason.value.trim(),
    });
    checked.value.clear();
    state.value.status = update;
    emit("status", update);
    emit("notice", closed ? "已紧急封闭" : "已解除紧急封闭");
    dialog.value.close();
    selected.value = null;
    await load();
  } catch (e) {
    if (e.code === "conflict") {
      dialog.value.close();
      selected.value = null;
      emit("notice", "通行状态已变更，请核对后重试", true);
      emit("refresh");
    } else saveError.value = e.message;
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <div class="tools passage-tools">
    <label class="search"
      ><Icon name="search" /><input
        v-model="filters.term"
        type="search"
        aria-label="搜索通道"
        placeholder="搜索通道或原因"
    /></label>
    <div class="passage-filters">
      <select v-model="filters.group" aria-label="通道类型">
        <option value="">全部类型</option>
        <template v-for="(label, key) in passageTypes" :key="key">
          <option v-if="live || key !== 'floor'" :value="key">{{ label }}</option>
        </template>
      </select>
      <select v-model="filters.floor" aria-label="通道楼层">
        <option value="">全部楼层</option>
        <option v-for="n in floors" :key="n" :value="n">{{ n }}F</option>
      </select>
      <select v-model="filters.condition" aria-label="通行状态">
        <option value="">全部状态</option>
        <option value="open">开放</option>
        <option value="closed">所有封闭</option>
        <option v-if="live" value="emergency">紧急封闭</option>
      </select>
    </div>
    <button v-if="live" @click="historyDialog" :disabled="!state || loading">
      <Icon name="clock" :size="16" />封闭记录
    </button>
    <button
      v-else-if="editable"
      @click="emit('edit', 'newConnector')"
      :disabled="working"
    >
      <Icon name="plus" :size="16" />添加楼梯或电梯
    </button>
  </div>
  <p v-if="editable || (live && maintain)" class="passage-hint">
    {{
      editable
        ? "草稿中的改动在发布后生效。临时封路请切换到发布版。"
        : "紧急封闭和恢复通行会立即影响访客导航。"
    }}
  </p>
  <div v-if="error" class="banner" role="alert">
    <span>暂时查不到最新通行状态。{{ error }}</span
    ><button @click="emit('refresh')" :disabled="working">重新加载</button>
  </div>
  <BatchBar
    v-if="actions"
    v-model="checked"
    label="全选可操作项"
    :keys="availableKeys"
    :disabled="working || busy || loading"
    v-slot="{ disabled }"
  >
    <button class="danger" :disabled="disabled || !toClose.length" @click="review(true)">
      批量封闭{{ toClose.length ? " (" + toClose.length + ")" : "" }}
    </button>
    <button :disabled="disabled || !toOpen.length" @click="review(false)">
      {{ editable ? "批量开放" : "批量解除"
      }}{{ toOpen.length ? " (" + toOpen.length + ")" : "" }}
    </button>
  </BatchBar>
  <div class="table-wrap passage-table" ref="table">
    <table>
      <thead>
        <tr>
          <th>名称</th>
          <th>类型</th>
          <th>楼层</th>
          <th>状态与原因</th>
          <th v-if="actions" class="actions">{{ editable ? "草稿操作" : "即时操作" }}</th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="row in filtered"
          :key="row.key"
          :data-passage="row.key"
          :class="{ locatable: !row.removed, 'batch-checked': checked.has(row.key) }"
          @click="!$event.target.closest('button,input') && locate(row)"
        >
          <td data-label="名称">
            <div class="batch-item">
              <input
                type="checkbox"
                v-if="actions && eligible(row)"
                v-model="checked"
                :value="row.key"
                :aria-label="'选择 ' + row.name + ' ' + row.level"
                :disabled="working || busy || loading"
                @focus="hideMap"
              />
              <span v-else-if="actions" class="check-gap"></span>
              <span v-if="row.removed">{{ row.name }}（已移除）</span>
              <button
                v-else
                class="locate-link"
                :aria-describedby="
                  peek?.row.key === row.key ? 'passage-preview' : undefined
                "
                @pointerenter="showMap($event, row)"
                @pointerleave="leaveMap"
                @focus="showMap($event, row)"
                @blur="hideMap"
                @click="locate(row)"
              >
                <Icon name="pin" :size="16" /><span>{{ row.name }}</span>
              </button>
            </div>
          </td>
          <td data-label="类型">{{ row.type }}</td>
          <td data-label="楼层">{{ row.level || "—" }}</td>
          <td data-label="状态与原因">
            <div>
              <span v-if="live && !status && !row.blocked" class="status past">{{
                loading ? "查询中" : "状态未知"
              }}</span>
              <span v-else :class="row.blocked ? 'blocked' : 'open-state'">{{
                row.label
              }}</span>
              <small v-if="row.detail">{{ row.detail }}</small>
            </div>
          </td>
          <td
            v-if="actions"
            class="row-action"
            :data-label="editable ? '草稿操作' : '即时操作'"
          >
            <button
              v-if="eligible(row)"
              :disabled="working || busy || loading"
              :class="{ restore: row.blocked }"
              @click="change(row)"
            >
              {{ actionLabel(row) }}
            </button>
            <span v-else class="unavailable">—</span>
          </td>
        </tr>
      </tbody>
    </table>
    <div class="empty" v-if="!filtered.length">
      {{ loading ? "正在查询通行状态…" : "暂无符合条件的通道" }}
      <button
        v-if="!loading && Object.values(filters).some(Boolean)"
        @click="filters = { term: '', group: '', floor: '', condition: '' }"
      >
        清空筛选
      </button>
    </div>
  </div>
  <PassagePreview
    v-if="peek"
    :key="peek.row.key"
    :row="peek.row"
    :anchor="peek.anchor"
    :floors="preview.map.floors"
    :connections="preview.map.connections"
    :closed="status?.closed"
    @enter="cancelTimer"
    @leave="leaveMap"
    @dismiss="hideMap"
  />
  <BatchDialog
    v-if="pending"
    :title="pending.title + ' · ' + pending.items.length + ' 处'"
    :items="
      pending.items.map((r) =>
        [r.name, r.kind === 'floor' ? '' : r.level, r.detail].filter(Boolean).join(' · '),
      )
    "
    :danger="pending.closed"
    :disabled="needsReason && !reason.trim()"
    :confirm="editable ? '保存到草稿' : pending.closed ? '确认封闭' : '确认解除'"
    :submit="applyBatch"
    @close="pending = null"
    @saved="completed"
    @refresh="
      pending = null;
      emit('refresh');
    "
  >
    <p v-if="editable">
      发布后{{ pending.closed ? "封闭" : "开放" }}以下通道。已有的紧急封闭仍然有效。
    </p>
    <p v-else-if="pending.closed">
      确认后立即生效，访客导航将避开以下区域。跨层通道的所有停靠层都会受影响。
    </p>
    <p v-else>确认后立即解除以下紧急封闭。地图和其他封闭措施仍然有效。</p>
    <strong v-if="pending.floors.length"
      >涉及整层导航 · {{ pending.floors.join("、") }}</strong
    >
    <p v-if="pending.skipped">另外 {{ pending.skipped }} 项无需更改，本次跳过。</p>
    <template #fields="{ busy: submitting }">
      <template v-if="needsReason">
        <label
          >{{ editable ? "封闭原因" : "操作原因"
          }}<input
            v-model.trim="reason"
            required
            maxlength="160"
            :disabled="submitting"
            placeholder="为本批通道填写同一原因"
        /></label>
        <div class="shortcuts">
          <button
            type="button"
            v-for="s in pending.closed
              ? ['设备检修', '施工封路', '地面积水']
              : ['检修完成', '施工结束', '现场已清理']"
            :key="s"
            :disabled="submitting"
            :aria-pressed="reason === s"
            @click="reason = s"
          >
            {{ s }}
          </button>
        </div>
      </template>
    </template>
  </BatchDialog>
  <dialog v-if="showRecords" ref="records" @close="showRecords = false">
    <form method="dialog">
      <div class="modal-title">
        <h2>封闭记录</h2>
        <button aria-label="关闭"><Icon name="close" /></button>
      </div>
      <SessionWarning />
      <div class="fields">
        <p v-if="!state?.history.length">暂无紧急封闭记录</p>
        <div v-for="h in state?.history" :key="h.revision" class="event">
          <strong
            >{{ h.closed ? "紧急封闭" : "解除紧急封闭" }} ·
            {{
              h.name === h.target ? targets.get(h.target)?.name || "原通道" : h.name
            }}</strong
          >
          <p>{{ h.reason }}</p>
          <small>{{ localTime(h.time) }} · {{ operatorName(h.actor) }}</small>
        </div>
      </div>
    </form>
  </dialog>
  <dialog
    v-if="selected"
    ref="dialog"
    @cancel="busy ? $event.preventDefault() : (selected = null)"
  >
    <form @submit.prevent="save">
      <div class="modal-title">
        <h2>{{ actionLabel(selected) }}</h2>
        <button type="button" aria-label="关闭" :disabled="busy" @click="selected = null">
          <Icon name="close" />
        </button>
      </div>
      <SessionWarning />
      <div class="fields">
        <strong
          >{{ selected.name }}
          {{ selected.kind === "floor" ? "" : selected.level }}</strong
        >
        <p v-if="selected.emergency">
          {{
            selected.otherBlock
              ? "这次只解除紧急封闭。此处仍不可通行，请检查楼层和地图的开放情况。"
              : selected.kind === "floor"
                ? "确认后，访客可以再次使用本层导航。单独封闭的通道仍然关闭。"
                : "确认后，访客导航会立即恢复使用这条通道。"
          }}
        </p>
        <p v-else>
          确认后立即生效，导航将避开{{
            selected.kind === "floor" ? "整个楼层" : "此处"
          }}。
        </p>
        <label
          >操作原因<input
            v-model.trim="reason"
            required
            maxlength="160"
            placeholder="可直接选择下方原因，也可自行填写"
        /></label>
        <div class="shortcuts">
          <button
            v-for="s in selected.emergency
              ? ['检修完成', '施工结束', '现场已清理']
              : ['设备检修', '施工封路', '地面积水']"
            :key="s"
            type="button"
            :aria-pressed="reason === s"
            @click="reason = s"
          >
            {{ s }}
          </button>
        </div>
        <p v-if="saveError" role="alert" class="error">{{ saveError }}</p>
      </div>
      <footer>
        <button type="button" :disabled="busy" @click="selected = null">取消</button>
        <button
          class="primary"
          :class="{ red: !selected.emergency }"
          :disabled="busy || !reason"
        >
          {{
            selected.emergency
              ? selected.otherBlock
                ? "确认解除"
                : "确认恢复"
              : "确认封闭"
          }}
        </button>
      </footer>
    </form>
  </dialog>
</template>
<style scoped>
.check-gap {
  flex: 0 0 17px;
}
.batch-bar {
  flex: none;
  position: static;
}
.passage-hint {
  font-size: 13px;
  margin: 0 0 12px;
  flex: none;
}

.passage-table .open-state {
  color: #535850;
}
.passage-table .locate-link {
  scroll-margin-block: 62px 16px;
}
.passage-table tr:not(.batch-checked):focus-within td {
  background: #f4f8f5;
}
@media (min-width: 851px) {
  .passage-tools,
  .banner {
    flex: none;
  }
  .passage-table {
    min-height: 0;
  }
  .passage-table th {
    position: sticky;
    top: 0;
    z-index: 1;
  }
}
@media (max-width: 850px) {
  .passage-tools {
    background: var(--shade);
    position: sticky;
    top: 0;
    z-index: 2;
    padding-block: 10px;
    margin-top: -10px;
    margin-bottom: 4px;
  }
  .passage-tools:has(~ .batch-bar.populated) {
    position: static;
  }
  .batch-bar.populated {
    position: sticky;
    top: 0;
    z-index: 2;
  }
  .passage-table .locate-link {
    scroll-margin-top: 120px;
  }
}
.passage-tools .search {
  flex: 1 1 180px;
  max-width: 330px;
}
.passage-tools > button {
  margin-left: auto;
}
.passage-filters {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  width: 370px;
}
.passage-filters select {
  width: 100%;
}
.passage-table table {
  table-layout: fixed;
}
.passage-table th:first-child {
  width: 31%;
}
.passage-table th:nth-child(2) {
  width: 10%;
}
.passage-table th:nth-child(3) {
  width: 14%;
}
.passage-table th.actions {
  width: 124px;
}
.passage-table .row-action {
  text-align: right;
}
.passage-table .row-action button {
  margin: 0;
  min-height: 32px;
  padding: 4px 10px;
  border: 1px solid var(--line);
  color: var(--ink);
}
.passage-table .row-action button.restore {
  background: #e8f2ed;
  color: var(--green);
  border-color: transparent;
}
.passage-table .row-action button:hover {
  background: #fbece4;
  color: #ac4527;
}
.passage-table .row-action button.restore:hover {
  background: #d8eae1;
  color: var(--green);
}
.passage-table small {
  margin-top: 5px;
  color: #635e57;
  font-size: 13px;
}
.unavailable {
  color: var(--muted);
  margin-right: 30px;
}
.event + .event {
  border-top: 1px solid var(--line);
  padding-top: 14px;
}
@media (max-width: 1100px) {
  .passage-tools {
    gap: 8px;
  }
  .passage-tools .search {
    flex: 1 1 180px;
    max-width: none;
  }
  .passage-filters {
    width: 328px;
  }
  .passage-filters select {
    font-size: 14px;
    padding-left: 9px;
    padding-right: 26px;
  }
  .passage-table th.actions {
    width: 114px;
  }
  .passage-table th:first-child {
    width: 29%;
  }
}
@media (max-width: 920px) {
  .passage-filters {
    width: 100%;
    order: 3;
  }
}
@media (max-width: 680px) {
  .passage-tools .search {
    flex: 1 1 138px;
  }
  .passage-filters {
    gap: 6px;
  }
  .passage-filters select,
  .passage-tools .search input {
    font-size: 16px;
  }
  .passage-tools .search input {
    padding-right: 6px;
  }
  .passage-tools input::placeholder {
    font-size: 14px;
  }
  .passage-filters select {
    padding-left: 7px;
    padding-right: 21px;
    background-position: right 6px center;
  }
  .passage-tools > button {
    padding-inline: 9px;
    gap: 4px;
  }
  .passage-table tr {
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 6px 10px;
  }
  .passage-table td {
    display: block;
    min-width: 0;
  }
  .passage-table td::before {
    content: none;
  }
  .passage-table td:first-child {
    grid-column: 1;
    grid-row: 1;
  }
  .passage-table td:nth-child(2) {
    grid-column: 1;
    grid-row: 2;
    font-size: 13px;
    color: var(--muted);
  }
  .passage-table td:nth-child(3) {
    grid-column: 2;
    grid-row: 2;
    font-size: 13px;
    text-align: right;
    color: var(--muted);
  }
  .passage-table td:nth-child(4) {
    grid-column: 1 / -1;
    grid-row: 3;
  }
  .passage-table td.row-action {
    grid-column: 2;
    grid-row: 1;
  }
  .passage-table .unavailable {
    display: none;
  }
  .passage-table td button.locate-link {
    min-height: 32px;
  }
}
</style>
