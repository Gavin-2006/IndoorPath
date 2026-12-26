<script setup>
import { computed, ref, onBeforeUnmount, onMounted, nextTick, watch } from "vue";
import { request, user } from "./api.js";
import BatchBar from "./BatchBar.vue";
import RosterPicker from "./RosterPicker.vue";
import { parseRoster, pasteRoster, readRoster, resetLimit } from "./personnel.js";
import { lastPage } from "./workspace.js";
const emit = defineEmits(["notice"]);
const position = defineModel("position", { type: Object, default: () => ({}) });
const owner = user.value;
const root = "/admin/personnel";
const kinds = { STUDENT: "学生", STAFF: "教职工", UNKNOWN: "未分类" };
const sources = { IMPORT: "后台导入", FILE: "服务器名册", DEMO: "本机示例" };
const states = {
  NEW: "待首次登录",
  ACTIVE: "已设密码",
  RESET: "重置后待改密",
  LOCKED: "暂时锁定",
};
const result = ref(null),
  container = ref(null),
  receipt = ref(null),
  query = ref(position.value.query || ""),
  kind = ref(position.value.kind || ""),
  status = ref(position.value.status || ""),
  checked = ref(new Set()),
  selecting = ref(false),
  page = ref(position.value.page || 1);
const loading = ref(false),
  failure = ref(""),
  dialog = ref(null),
  opened = ref(false),
  target = ref(null);
const raw = ref(""),
  fallback = ref("STUDENT"),
  busy = ref(false),
  issue = ref("");
const parsed = computed(() => parseRoster(raw.value, fallback.value));
let timer,
  version = 0;
const picking = ref(false);
const params = computed(() => {
  const filter = new URLSearchParams({ q: query.value.trim() });
  if (kind.value) filter.set("kind", kind.value);
  if (status.value) filter.set("status", status.value);
  return filter.toString();
});
async function selectMatches() {
  if (selecting.value || loading.value) return;
  const ticket = version;
  selecting.value = true;
  try {
    const numbers = await request(root + "/numbers?" + params.value);
    if (ticket !== version) return;
    const next = new Set([...checked.value, ...numbers]);
    if (next.size > resetLimit)
      return emit("notice", "一次最多重置 5000 人，请缩小筛选范围。", true);
    checked.value = next;
  } catch (e) {
    if (ticket === version) emit("notice", e.message, true);
  } finally {
    selecting.value = false;
  }
}
async function load(n = 1) {
  clearTimeout(timer);
  const ticket = ++version;
  loading.value = true;
  failure.value = "";
  try {
    const data = await request(root + "?" + params.value + "&page=" + n);
    if (ticket !== version) return;
    const valid = lastPage(data, n);
    if (valid < n) return load(valid);
    result.value = data;
    if (page.value !== n) container.value?.scrollIntoView({ block: "start" });
    page.value = n;
  } catch (e) {
    if (ticket === version) failure.value = e.message;
  } finally {
    if (ticket === version) loading.value = false;
  }
}
watch([query, kind, status], () => {
  clearTimeout(timer);
  version++;
  page.value = 1;
  loading.value = true;
  timer = setTimeout(() => load(), 200);
});
watch([query, kind, status, page], ([query, kind, status, page]) => {
  position.value = { query, kind, status, page };
});
onMounted(() => load(page.value));
onBeforeUnmount(() => {
  version++;
  clearTimeout(timer);
});
async function open(row) {
  opened.value = true;
  target.value = row;
  fallback.value = kind.value || "STUDENT";
  raw.value = issue.value = "";
  await nextTick();
  dialog.value.showModal();
}
function openImport() {
  open(null);
}
defineExpose({ openImport });
function close() {
  if (busy.value) return;
  dialog.value.close();
  opened.value = false;
  target.value = null;
  raw.value = issue.value = "";
}
async function readFile(event) {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  busy.value = true;
  issue.value = "";
  try {
    raw.value = await readRoster(file);
  } catch (e) {
    raw.value = "";
    issue.value = e.name === "Error" ? e.message : "读取失败，请重新选择文件。";
  } finally {
    busy.value = false;
  }
}
const blocked = computed(
  () =>
    busy.value ||
    (!target.value && (!parsed.value.entries.length || !!parsed.value.error)),
);
async function submit() {
  if (blocked.value) return;
  busy.value = true;
  issue.value = "";
  const row = target.value;
  try {
    let message, existingNumbers;
    if (row?.numbers) {
      const count = await request(root + "/reset-batch", "POST", {
        numbers: row.numbers,
      });
      message = "已重置 " + count + " 人的密码，下次登录须改密";
      checked.value.clear();
    } else if (row) {
      await request(root + "/reset", "POST", { number: row.number });
      checked.value.delete(row.number);
      message = "已重置 " + row.number + " 的密码，下次登录须改密";
    } else {
      const { added, skipped, existing } = await request(root + "/import", "POST", {
        entries: parsed.value.entries,
      });
      existingNumbers = existing;
      message =
        "新增 " +
        added +
        " 人，跳过 " +
        (skipped + parsed.value.duplicates) +
        " 条重复记录";
    }
    if (user.value !== owner) return;
    dialog.value.close();
    opened.value = false;
    target.value = null;
    if (row) emit("notice", message);
    else {
      receipt.value = {
        message,
        existing: existingNumbers,
        repeated: parsed.value.repeated,
      };
      raw.value = "";
      checked.value.clear();
      query.value = kind.value = status.value = "";
      await nextTick();
      container.value?.scrollIntoView({ block: "start" });
    }
    await load(row ? page.value : 1);
  } catch (e) {
    issue.value =
      row?.numbers && e.code === "not_found"
        ? "名册中有编号已失效，本批未重置。请刷新名册后重新选择。"
        : e.message;
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <section class="body personnel">
    <div ref="container" class="tools">
      <label class="search"
        ><Icon name="search" /><input
          type="search"
          v-model="query"
          maxlength="32"
          aria-label="搜索学号或工号"
          placeholder="搜索学号或工号"
      /></label>
      <select v-model="kind" aria-label="筛选人员类型">
        <option value="">全部类型</option>
        <option value="STUDENT">学生</option>
        <option value="STAFF">教职工</option>
        <option value="UNKNOWN">未分类</option>
      </select>
      <select v-model="status" aria-label="筛选登录状态">
        <option value="">全部登录状态</option>
        <option v-for="(caption, key) in states" :key="key" :value="key">
          {{ caption }}
        </option>
      </select>
      <span class="grow"></span
      ><span class="total" v-if="result && !failure">共 {{ result.total }} 人</span>
      <button
        class="icon-button"
        aria-label="刷新人员列表"
        title="刷新人员列表"
        :disabled="loading || selecting"
        @click="load(page)"
      >
        <Icon name="reset" />
      </button>
    </div>
    <div v-if="receipt" class="banner receipt" role="status">
      <span>导入完成，{{ receipt.message }}</span>
      <button class="icon-button" aria-label="关闭导入结果" @click="receipt = ''">
        <Icon name="close" />
      </button>
      <details v-if="receipt.existing?.length || receipt.repeated.length" :key="receipt">
        <summary>查看重复编号</summary>
        <div v-if="receipt.existing?.length">
          <strong>名册已有</strong>　{{ receipt.existing.join("、") }}
        </div>
        <div v-if="receipt.repeated.length">
          <strong>本批重复</strong>　{{ receipt.repeated.join("、") }}
        </div>
      </details>
    </div>
    <RosterPicker
      v-if="picking"
      :selection="checked"
      @close="picking = false"
      @choose="
        checked = $event;
        picking = false;
      "
    />
    <BatchBar
      v-if="result && !failure"
      v-model="checked"
      :keys="result.items.map((row) => row.number)"
      :limit="resetLimit"
      unit="人"
      label="全选本页"
      :disabled="loading || busy || selecting"
    >
      <template #more>
        <button
          class="link"
          :disabled="loading || busy || selecting"
          @click="picking = true"
        >
          按名单勾选
        </button>
        <button
          v-if="result.total > result.size && result.total <= resetLimit"
          class="link"
          :disabled="loading || busy || selecting"
          @click="selectMatches"
        >
          {{ selecting ? "正在选择…" : "全选匹配的 " + result.total + " 人" }}
        </button>
        <small v-else-if="result.total > resetLimit">每批最多 5000 人，可先筛选</small>
      </template>
      <template #default="{ disabled }">
        <button
          class="danger"
          :disabled="disabled"
          @click="open({ numbers: [...checked] })"
        >
          <Icon name="lock" :size="15" />批量重置密码
        </button>
      </template>
    </BatchBar>
    <div v-if="failure" class="banner" role="alert">
      名册加载失败。{{ failure }}<button @click="load(page)">重新加载</button>
    </div>
    <div v-else-if="!result" class="empty">正在加载人员名册…</div>
    <div v-else-if="!result.total" class="empty">
      <Icon name="person" :size="32" /><strong>{{
        query || kind || status ? "没有匹配的校内人员" : "还没有校内人员"
      }}</strong>
      <button v-if="query || kind || status" @click="query = kind = status = ''">
        清除筛选
      </button>
      <button v-else @click="openImport">导入第一批人员</button>
    </div>
    <template v-else>
      <div class="table-wrap" :aria-busy="loading">
        <table>
          <thead>
            <tr>
              <th>学号 / 工号</th>
              <th>人员类型</th>
              <th>来源</th>
              <th>登录状态</th>
              <th class="actions">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="row in result.items"
              :key="row.number"
              :class="{ 'batch-checked': checked.has(row.number) }"
            >
              <td data-label="学号 / 工号">
                <label class="batch-item">
                  <input
                    type="checkbox"
                    v-model="checked"
                    :value="row.number"
                    :aria-label="'选择 ' + row.number"
                    :disabled="loading || selecting"
                  />
                  <strong>{{ row.number }}</strong>
                </label>
              </td>
              <td data-label="人员类型">{{ kinds[row.kind] }}</td>
              <td data-label="来源">{{ sources[row.origin] }}</td>
              <td data-label="登录状态">
                <span
                  :class="
                    {
                      NEW: 'status past',
                      ACTIVE: 'status',
                      RESET: 'status draft',
                      LOCKED: 'blocked',
                    }[row.status]
                  "
                  >{{ states[row.status] }}</span
                >
              </td>
              <td data-label="操作">
                <button @click="open(row)" :disabled="loading || selecting">
                  <Icon name="lock" :size="15" />重置密码
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <footer v-if="result.total > result.size">
        <span>第 {{ page }} / {{ Math.ceil(result.total / result.size) }} 页</span
        ><span class="grow"></span
        ><button :disabled="loading || selecting || page <= 1" @click="load(page - 1)">
          上一页</button
        ><button
          :disabled="loading || selecting || page * result.size >= result.total"
          @click="load(page + 1)"
        >
          下一页
        </button>
      </footer>
    </template>
    <dialog
      v-if="opened"
      ref="dialog"
      aria-labelledby="personnel-title"
      @cancel.prevent="close"
    >
      <form @submit.prevent="submit">
        <div class="modal-title">
          <h2 id="personnel-title">
            {{
              target?.numbers ? "批量重置密码" : target ? "重置密码" : "批量导入校内人员"
            }}
          </h2>
          <button type="button" aria-label="关闭" :disabled="busy" @click="close">
            <Icon name="close" />
          </button>
        </div>
        <SessionWarning />
        <div class="fields">
          <template v-if="target">
            <template v-if="target.numbers">
              <strong>将重置以下 {{ target.numbers.length }} 人的校内登录密码</strong>
              <p class="batch-review" tabindex="0">{{ target.numbers.join("、") }}</p>
            </template>
            <div v-else class="identity">
              <Icon name="person" :size="22" /><strong>{{ target.number }}</strong
              >{{ kinds[target.kind] }}
            </div>
            <p>
              {{
                target.numbers
                  ? "请核对全部编号，确认每个人都需要重置。"
                  : "确认已核实本人身份后再重置。"
              }}原密码将失效，用户下次需用编号后 6
              位登录并设置新密码。本机收藏和历史记录会保留。
            </p>
          </template>
          <template v-else>
            <div class="row">
              <label v-if="parsed.header"
                >已按表头识别<input readonly :value="parsed.header"
              /></label>
              <label v-else
                >无表头时导入为<select v-model="fallback" :disabled="busy">
                  <option value="STUDENT">学生学号</option>
                  <option value="STAFF">教职工工号</option>
                </select></label
              >
              <input
                type="file"
                ref="file"
                hidden
                accept=".csv,.txt"
                @change="readFile"
              />
              <button type="button" :disabled="busy" @click="$refs.file.click()">
                选择 CSV / TXT 文件
              </button>
            </div>
            <label
              >粘贴或编辑编号<textarea
                rows="6"
                v-model="raw"
                spellcheck="false"
                :disabled="busy"
                placeholder="每行一个编号，也可以粘贴 Excel 中的两列数据"
                @paste="pasteRoster"
                @input="issue = ''"
              ></textarea>
            </label>
            <div class="instructions">
              单列每行填一个编号。混合导入时，首行写<span>「学号,工号」</span>，两列用逗号或制表符分隔。每次最多
              5000 人。<a
                download="校内人员导入模板.csv"
                href="data:text/csv;charset=utf-8,%EF%BB%BF%E5%AD%A6%E5%8F%B7%2C%E5%B7%A5%E5%8F%B7%0D%0A"
                >下载模板</a
              >
            </div>
            <div v-if="!parsed.error" class="summary">
              <strong
                >已识别学生 {{ parsed.students }} 人　教职工
                {{ parsed.entries.length - parsed.students }} 人</strong
              >
              <small v-if="parsed.duplicates"
                >已合并 {{ parsed.duplicates }} 条重复记录</small
              >
              <p>已有编号会跳过。新用户首次用编号后 6 位登录，随后须改密。</p>
            </div>
          </template>
          <div v-if="issue || (!target && parsed.error)" class="error" role="alert">
            {{ issue || parsed.error }}
          </div>
        </div>
        <footer>
          <button type="button" @click="close" :disabled="busy">取消</button
          ><button class="primary" :class="{ red: !!target }" :disabled="blocked">
            {{ busy ? "处理中…" : target ? "确认重置" : "确认导入" }}
          </button>
        </footer>
      </form>
    </dialog>
  </section>
</template>
<style scoped>
.tools select {
  width: 148px;
}
@media (max-width: 540px) {
  .tools select {
    flex: 1 1 120px;
    width: 0;
    padding-left: 8px;
    padding-right: 24px;
  }
}
.identity,
.row {
  display: flex;
  gap: 9px;
  align-items: center;
}
.receipt {
  justify-content: space-between;
  border-radius: 10px;
  margin-bottom: 16px;
  padding: 6px 12px;
  background: #e8f2ed;
  color: var(--green);
}
.receipt span {
  flex: 1;
}
.receipt details {
  flex-basis: 100%;
  max-height: 160px;
  overflow: auto;
  padding-bottom: 6px;
  line-height: 1.7;
}
.receipt summary {
  cursor: pointer;
}
textarea {
  font-family: ui-monospace, monospace;
  tab-size: 14;
}
.total,
.instructions {
  color: #66665f;
  font-size: 13px;
}
.identity,
.summary {
  background: var(--shade);
  padding: 14px;
  border-radius: 10px;
}
.identity strong {
  font-size: 17px;
}
.row {
  align-items: end;
  flex-wrap: wrap;
}
.row label {
  flex: 1 1 160px;
}
.instructions {
  line-height: 1.8;
}
.instructions a {
  color: var(--green);
}
.instructions a,
.instructions span {
  white-space: nowrap;
}
.summary p {
  margin-top: 4px;
  font-size: 13px;
}
textarea,
td strong {
  font-variant-numeric: tabular-nums;
}
@media (max-width: 540px) {
  td[data-label="操作"]::before {
    display: none;
  }
  .tools .search,
  .row button {
    flex-basis: 100%;
  }
  .total {
    margin-left: auto;
  }
  .row label {
    flex-basis: 100%;
  }
  .personnel .tools {
    gap: 8px;
  }
}
</style>
