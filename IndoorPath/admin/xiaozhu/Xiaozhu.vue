<script setup>
import { ref, watch, computed, onMounted, nextTick } from "vue";
import ZhuMark from "./ZhuMark.vue";
import { suggestions, caption, personal } from "./agent.js";
import { inventory } from "./inspect.js";
import { connectors } from "../../src/services/roamFloors.js";
import { exportReport } from "./files.js";
import { useXiaozhu } from "./useXiaozhu.js";
const props = defineProps({
  context: Object,
  overlay: Boolean,
  visit: Function,
  refresh: Function,
});
const emit = defineEmits(["close", "lock"]);
const {
  editable,
  turns,
  chats,
  query,
  file,
  phase,
  error,
  enabled,
  busy,
  writing,
  enabling,
  toggle,
  mode,
  log,
  records,
  active,
  newChat,
  chooseChat,
  removeChat,
  visit,
  chooseLanding,
  write,
  send,
  stop,
  dismiss,
  input,
  timeline,
  focus,
  bottom,
} = useXiaozhu(props, emit);
const upload = ref(),
  root = ref(),
  copied = ref(null);
const previewUrl = ref("");
watch(file, (next, _, cleanup) => {
  const url =
    next && /^image\/(jpeg|png|webp)$/.test(next.type) ? URL.createObjectURL(next) : "";
  previewUrl.value = url;
  if (url) cleanup(() => URL.revokeObjectURL(url));
});
const quick = computed(() => suggestions(props.context));
const selectedLabel = computed(() => {
  const c = props.context;
  if (c.activeStair) return connectors.find((s) => s.id === c.activeStair)?.name;
  if (!c.selected || personal(c)) return "";
  const rooms = inventory(c.tab === "go" ? c.live : c.current);
  const room = rooms.find(
    (r) =>
      r.floor === c.floor &&
      (r.id === c.selected || r.otherDoors?.some((d) => d.id === c.selected)),
  );
  return room?.code || room?.name || "";
});
const prompt = computed(() =>
  file.value
    ? "想从这份资料中查什么？"
    : enabled.value
      ? "告诉小筑要做什么"
      : "问问小筑…",
);
function key(e) {
  if (e.isComposing) return;
  if (e.key === "Escape") {
    e.preventDefault();
    if (busy.value) stop();
    else if (mode.value !== "chat") mode.value = "chat";
    else dismiss();
  }
  if (e.key === "Tab" && props.overlay) {
    const buttons = [...root.value.querySelectorAll("button:enabled,textarea:enabled")];
    const first = buttons[0],
      last = buttons.at(-1);
    if (e.shiftKey && e.target === first) {
      e.preventDefault();
      last.focus();
    }
    if (!e.shiftKey && e.target === last) {
      e.preventDefault();
      first.focus();
    }
  }
}
function pasteImage(event) {
  const data = event.clipboardData;
  if (!data) return;
  const image =
    [...data.files].find((f) => f.type.startsWith("image/")) ||
    [...data.items].find((i) => i.type.startsWith("image/"))?.getAsFile();
  if (!image) return;
  event.preventDefault();
  if (personal(props.context)) return (error.value = "当前页面不支持添加附件。");
  if (busy.value) return (error.value = "请等小筑回复后再粘贴图片。");
  if (file.value) return (error.value = "每次只能添加一个附件，请先移除已有附件。");
  if (!/^image\/(png|jpeg|webp)$/.test(image.type))
    return (error.value = "请粘贴 PNG、JPEG 或 WebP 图片。");
  if (image.size > 8 * 1024 * 1024) return (error.value = "请粘贴 8 MB 以内的图片。");
  error.value = "";
  file.value = image;
}
function attach(event) {
  file.value = event.target.files[0] || null;
  event.target.value = "";
  focus();
}
function draft(value) {
  query.value = value;
  focus();
}
function fit() {
  if (!input.value) return;
  input.value.style.height = "auto";
  input.value.style.height = Math.min(154, Math.max(52, input.value.scrollHeight)) + "px";
}
async function copy(turn) {
  try {
    await navigator.clipboard.writeText(
      [turn.text, ...(turn.items || []).map((i) => i.label)].join("\n"),
    );
    copied.value = turn;
  } catch {
    error.value = "暂时无法复制，请选中文字复制。";
  }
}
function changeMode() {
  mode.value = mode.value === "chat" ? "history" : "chat";
}
watch(mode, async (val) => {
  if (val === "chat") {
    await nextTick();
    fit();
    focus();
    bottom(true);
  }
});
watch(query, fit, { flush: "post" });
onMounted(() => {
  focus();
  bottom(true);
});
</script>

<template>
  <section
    ref="root"
    class="xz-panel"
    :role="overlay ? 'dialog' : 'complementary'"
    :aria-modal="overlay || undefined"
    aria-label="小筑助手"
    @keydown.stop="key"
  >
    <div class="xz-top">
      <ZhuMark :size="29" />
      <strong>{{
        mode === "history" ? "历史对话" : mode === "records" ? "操作记录" : "小筑"
      }}</strong>
      <button
        v-if="mode === 'chat'"
        title="历史对话"
        aria-label="历史对话"
        :disabled="busy"
        @click="changeMode"
      >
        <Icon name="xzHistory" :size="20" />
      </button>
      <button v-else class="xz-text" :disabled="busy" @click="mode = 'chat'">
        返回对话
      </button>
      <button title="新对话" aria-label="新对话" :disabled="busy" @click="newChat">
        <Icon name="edit" :size="19" />
      </button>
      <button title="关闭小筑" aria-label="关闭小筑" :disabled="writing" @click="dismiss">
        <Icon name="close" :size="21" />
      </button>
    </div>
    <div v-if="mode === 'chat'" class="xz-context">
      <Icon :name="context.tab" :size="15" /><span>{{ caption(context) }}</span>
      <span v-if="selectedLabel" class="xz-selection">{{ selectedLabel }}</span>
    </div>
    <div v-if="mode === 'history'" class="xz-log">
      <button v-if="editable && context.building" class="xz-option" @click="records">
        <Icon name="clock" />查看我的操作记录<Icon name="arrow" :size="16" />
      </button>
      <p>当前标签页的对话会在退出登录后清除。</p>
      <div
        v-for="chat in chats.filter((c) => c.turns.length)"
        :key="chat.id"
        class="xz-chat-row"
      >
        <button @click="chooseChat(chat.id)">
          <span>{{ chat.turns[0].question }}</span
          ><small>{{ chat.turns[0].context }}</small>
        </button>
        <button aria-label="删除这段对话" title="删除对话" @click="removeChat(chat.id)">
          <Icon name="bin" :size="16" />
        </button>
      </div>
    </div>
    <div v-else-if="mode === 'records'" class="xz-log">
      <p>{{ context.name }} · {{ log.length ? "最近的操作" : "暂无操作记录" }}</p>
      <article v-for="row in log" :key="row.receipt.id">
        <div>{{ row.receipt.summary }}</div>
        <small>{{ new Date(row.receipt.created).toLocaleString("zh-CN") }}</small>
        <span v-if="row.receipt.undone" class="xz-done">已撤销</span>
        <button
          v-else
          class="xz-text"
          :disabled="!enabled || busy"
          @click="write(row, true)"
        >
          <Icon name="undo" :size="15" />撤销
        </button>
      </article>
    </div>
    <div
      v-else
      ref="timeline"
      class="xz-thread"
      role="log"
      aria-label="与小筑的对话"
      :aria-busy="busy"
    >
      <div v-if="!turns.length" class="xz-start">
        <div class="xz-art"><ZhuMark :size="60" /></div>
        <h2>想先看哪里？</h2>
        <p v-if="personal(context)">可以问我这里的操作步骤。</p>
        <p v-else>
          {{ context.name || "知楼" }}{{ context.current ? " · " + context.status : "" }}
        </p>
        <button
          v-for="[icon, title] of quick"
          :key="title"
          class="xz-option"
          @click="send(title)"
          :disabled="busy"
        >
          <Icon :name="icon" :size="19" />{{ title }}<Icon name="arrow" :size="16" />
        </button>
      </div>
      <article v-for="(turn, index) of turns" :key="index" class="xz-turn">
        <div class="xz-question">
          <img v-if="turn.thumbnail" :src="turn.thumbnail" :alt="turn.attachment" />
          <small v-else-if="turn.attachment">{{ turn.attachment }}</small
          >{{ turn.question }}
        </div>
        <div class="xz-reply">
          <div class="xz-speaker">
            <ZhuMark :size="24" :thinking="active === turn" /><b>小筑</b>
            <span v-if="active === turn && !turn.text" class="xz-thinking" role="status"
              >{{ phase.replace(/^小筑/, "") }}<i /><i /><i
            /></span>
            <small v-else>{{ turn.context }}</small>
          </div>
          <div
            class="xz-answer"
            :class="{ typing: active === turn && !writing, failed: turn.failed }"
          >
            {{ turn.text }}
          </div>
          <template v-if="turn.items?.length">
            <div class="xz-items">
              <template
                v-for="(item, i) in turn.items.slice(0, turn.more ? undefined : 5)"
                :key="i"
              >
                <button
                  v-if="item.target"
                  :disabled="busy"
                  @click="visit(turn, item.target)"
                >
                  {{ item.label }} <Icon name="arrow" :size="15" />
                </button>
                <div v-else>{{ item.label }}</div>
              </template>
            </div>
            <button
              v-if="turn.items.length > 5"
              class="xz-text"
              @click="turn.more = !turn.more"
            >
              {{ turn.more ? "收起" : "查看全部 " + turn.items.length + " 条" }}
            </button>
          </template>
          <button
            v-for="choice in turn.choices"
            :key="choice.label"
            class="xz-option"
            :disabled="busy || turn.building !== context.building"
            @click="chooseLanding(turn, choice)"
          >
            <img v-if="choice.preview" :src="choice.preview" alt="" />
            {{ enabled && choice.command ? "调整 " : "" }}{{ choice.label }}
            <Icon name="arrow" :size="15" />
          </button>
          <button
            v-for="shortcut in turn.shortcuts"
            :key="shortcut.label"
            class="xz-option"
            :disabled="busy"
            @click="visit(turn, shortcut.target)"
          >
            {{ shortcut.label }}<Icon name="arrow" :size="15" />
          </button>
          <button
            v-if="turn.suggestion"
            class="xz-option"
            @click="draft(turn.suggestion)"
          >
            填入建议操作<Icon name="edit" :size="15" />
          </button>
          <div v-if="turn.receipt" class="xz-receipt" role="status">
            <Icon name="check" :size="17" /><span>{{
              turn.receipt.undone
                ? "已撤销本次操作"
                : turn.kind === "ROOMS"
                  ? "已写入草稿"
                  : turn.receipt.summary
            }}</span>
            <button
              v-if="!turn.receipt.undone"
              :disabled="busy || !enabled"
              class="xz-text"
              @click="write(turn, true)"
            >
              <Icon name="undo" :size="15" />撤销
            </button>
          </div>
          <div v-else-if="turn.previous" class="xz-receipt">
            已打开
            <button
              :disabled="busy || !enabled"
              class="xz-text"
              @click="visit(turn, turn.previous, true)"
            >
              <Icon name="undo" :size="15" />撤销
            </button>
          </div>
          <button
            v-else-if="turn.jump"
            class="xz-text"
            :disabled="busy"
            @click="visit(turn, turn.jump)"
          >
            前往查看 <Icon name="arrow" :size="15" />
          </button>
          <div v-else-if="turn.command" class="xz-review">
            <small>{{
              !enabled
                ? "仅预览，开启「帮我操作」后可执行。"
                : turn.review
                  ? "只会写入已匹配的房间。"
                  : "尚未执行"
            }}</small>
            <button :disabled="!enabled || busy" @click="write(turn)">
              {{ turn.review ? "写入草稿" : "执行这项操作" }}
            </button>
          </div>
          <div v-if="active !== turn" class="xz-actions">
            <button aria-label="复制回答" title="复制" @click="copy(turn)">
              <Icon :name="copied === turn ? 'check' : 'copy'" :size="16" />
            </button>
            <button v-if="turn.failed" @click="draft(turn.question)">重新编辑</button>
            <button v-if="turn.file" @click="exportReport(turn)">
              <Icon name="xzDownload" :size="16" />导出报告
            </button>
          </div>
        </div>
      </article>
    </div>
    <div v-if="error" class="xz-error" role="alert">
      {{ error
      }}<button aria-label="关闭提示" @click="error = ''">
        <Icon name="close" :size="16" />
      </button>
    </div>
    <div v-if="mode !== 'history'" class="xz-bottom">
      <div v-if="writing" class="xz-note" role="status">正在保存并核对结果…</div>
      <div v-else-if="enabled" class="xz-note on" role="status">
        {{
          editable
            ? "可自动执行可撤销的修改 · 关闭侧栏即停用"
            : "只可代你切换有权查看的页面"
        }}
      </div>
      <div v-else class="xz-note">
        当前只读{{ mode === "records" ? " · 开启帮我操作后可撤销" : "" }}
      </div>
      <div class="xz-box" :class="{ enabled }">
        <div v-if="file" class="xz-attachment">
          <img v-if="previewUrl" :src="previewUrl" alt="" />
          <Icon v-else name="xzPaper" /><span>{{ file.name }}</span
          ><button aria-label="移除附件" @click="file = null">
            <Icon name="close" />
          </button>
        </div>
        <textarea
          v-if="mode === 'chat'"
          ref="input"
          aria-label="问问小筑"
          @paste="pasteImage"
          rows="2"
          v-model="query"
          :placeholder="prompt"
          maxlength="1200"
          @keydown.enter="
            (e) => {
              if (!e.shiftKey && !e.isComposing) {
                e.preventDefault();
                send();
              }
            }
          "
        />
        <div class="xz-controls">
          <template v-if="mode === 'chat' && !personal(context)">
            <input
              ref="upload"
              hidden
              type="file"
              accept=".csv,.txt,.json,.xlsx,.docx,.jpg,.jpeg,.png,.webp"
              @change="attach"
            />
            <button
              aria-label="添加附件"
              title="可直接粘贴图片，或添加门牌照片、楼层图、Word、Excel 或 Wi-Fi 记录"
              :disabled="busy"
              @click="upload.click()"
            >
              <Icon name="plus" :size="22" />
            </button>
          </template>
          <button
            class="xz-enable"
            role="switch"
            :aria-checked="enabled"
            :disabled="busy"
            @click="toggle"
          >
            <span class="xz-toggle" aria-hidden="true"></span
            >{{ enabling ? "开启中…" : "帮我操作" }}
          </button>
          <button
            v-if="phase && !writing"
            class="xz-send"
            aria-label="停止回答"
            @click="stop"
          >
            <Icon name="xzStop" :size="20" />
          </button>
          <button
            v-else-if="mode === 'chat'"
            class="xz-send"
            aria-label="发送"
            :disabled="busy || (!query.trim() && !file)"
            @click="send()"
          >
            <Icon name="xzSend" :size="21" />
          </button>
        </div>
      </div>
    </div>
  </section>
</template>
<style scoped src="./sidebar.css"></style>
