import { ref, computed, watch, onBeforeUnmount, nextTick } from "vue";
import { user, request } from "../api.js";
import { root, caption, answer, canWrite, personal } from "./agent.js";
import { restoreChats, saveChats } from "./history.js";

// Local HTTP previews on a LAN may lack randomUUID. Permits always come from Spring.
function actionId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  return Array.from(
    bytes,
    (byte, i) =>
      ([4, 6, 8, 10].includes(i) ? "-" : "") + byte.toString(16).padStart(2, "0"),
  ).join("");
}

export function useXiaozhu(props, emit) {
  const owner = user.value;
  const editable = canWrite(owner.role);
  const chats = ref(restoreChats(owner));
  const turns = computed(() => chats.value[0]?.turns ?? []);
  const query = ref(""),
    file = ref(null),
    phase = ref(""),
    error = ref(""),
    writing = ref(false),
    enabling = ref(false);
  const grant = ref(null),
    mode = ref("chat"),
    log = ref([]),
    active = ref(null);
  const enabled = computed(() => !!grant.value);
  const busy = computed(() => !!phase.value || writing.value || enabling.value);
  let stopped = false,
    running,
    lifetime,
    paint;
  const save = () => {
    if (user.value === owner && !stopped && !saveChats(owner, chats.value))
      error.value = "本标签页无法保存对话，关闭后可能需要重新提问。";
  };
  function release(data) {
    if (data?.permit && user.value === owner)
      request(root + "/disable", "POST", { permit: data.permit }).catch(() => {});
  }
  function disable() {
    clearTimeout(lifetime);
    release(grant.value);
    grant.value = null;
  }
  async function toggle() {
    if (busy.value) return;
    error.value = "";
    if (enabled.value) return disable();
    if (!editable) {
      grant.value = {};
      return;
    }
    enabling.value = true;
    try {
      const data = await request(root + "/enable", "POST", {});
      if (stopped || user.value !== owner) return release(data);
      grant.value = data;
      lifetime = setTimeout(
        () => {
          disable();
          error.value = "本次操作授权已结束。需要继续时请重新开启。";
        },
        30 * 60 * 1000,
      );
    } catch (e) {
      error.value = e.message;
    } finally {
      enabling.value = false;
    }
  }
  const input = ref(null),
    timeline = ref(null);
  function focus() {
    nextTick(() => input.value?.focus({ preventScroll: true }));
  }
  async function bottom(force = false) {
    const el = timeline.value;
    if (!el || (!force && el.scrollHeight - el.scrollTop > el.clientHeight + 100)) return;
    await nextTick();
    el.scrollTop = el.scrollHeight;
  }
  function clearUI() {
    mode.value = "chat";
    query.value = error.value = "";
    file.value = null;
    focus();
    bottom(true);
  }
  function newChat() {
    if (busy.value) return;
    if (turns.value.length) chats.value.unshift({ id: actionId(), turns: [] });
    clearUI();
    save();
  }
  function chooseChat(id) {
    const i = chats.value.findIndex((c) => c.id === id);
    if (i < 0 || busy.value) return;
    chats.value.unshift(...chats.value.splice(i, 1));
    save();
    clearUI();
  }
  function removeChat(id) {
    if (busy.value) return;
    chats.value = chats.value.filter((c) => c.id !== id);
    save();
  }
  async function records() {
    if (busy.value) return;
    mode.value = "records";
    error.value = "";
    log.value = [];
    const b = props.context.building;
    try {
      const rows = await request(root + "/actions?building=" + encodeURIComponent(b));
      if (b === props.context.building)
        log.value = rows.map((receipt) => ({ receipt, building: b }));
    } catch (e) {
      error.value = e.message;
    }
  }
  function guard(turn) {
    if (turn.building !== props.context.building)
      throw Error("楼栋已切换，请回到原楼栋后再操作。");
    if (props.context.blocked || document.querySelector("dialog[open]"))
      throw Error("后台正在加载或有未保存的编辑。请先处理当前页面。");
  }
  function dismiss() {
    if (!writing.value) emit("close");
  }
  async function visit(turn, target, back = false, automatic = false) {
    try {
      guard(turn);
      if (automatic && !enabled.value) return;
      const before = await props.visit(target, back);
      if (back) delete turn.previous;
      else if (automatic) turn.previous = before;
      if (props.overlay && !automatic) dismiss();
      return true;
    } catch (e) {
      error.value = e.message;
      return false;
    }
  }
  async function write(turn, undo = false) {
    if (writing.value || !editable || !grant.value?.permit || stopped) return;
    error.value = "";
    try {
      guard(turn);
      const { permit } = grant.value;
      const action = turn.command;
      if (!undo && (!action || action.building !== turn.building)) return;
      const kind = turn.kind || action?.kind;
      writing.value = true;
      emit("lock", true);
      if (undo) {
        const id = turn.receipt.id;
        await request(root + "/actions/" + encodeURIComponent(id) + "/undo", "POST", {
          permit,
        });
        turn.receipt.undone = true;
        for (const chat of chats.value)
          for (const row of chat.turns)
            if (row.receipt?.id === id) row.receipt.undone = true;
      } else {
        const id = actionId();
        turn.kind = kind;
        if (kind === "ROAM_LANDING") turn.landing = action.target;
        turn.receipt = await request(root + "/actions", "POST", {
          permit,
          id,
          command: action,
        });
        if (kind.startsWith("ROAM") && props.context.tab === "go") {
          turn.context =
            props.context.name + " · 漫游设置第 " + (action.revision + 1) + " 版";
        }
        delete turn.command;
      }
      if (user.value !== owner || stopped) return;
      save();
      await props.refresh(kind, turn.landing);
      if (!undo) bottom(true);
    } catch (e) {
      if (e.status === 403) disable();
      error.value =
        e.status === 409 || e.status === 404
          ? "数据已有变化或操作已撤销。为保留后续修改，本次未写入，请刷新后核对。"
          : e.message;
    } finally {
      writing.value = false;
      emit("lock", false);
    }
  }
  async function chooseLanding(turn, choice) {
    if (busy.value || !editable || !turn.choices?.includes(choice)) return;
    if (turn.building !== props.context.building) return;
    turn.text = choice.text;
    turn.command = choice.command;
    delete turn.choices;
    if (turn.command && enabled.value) await write(turn);
    save();
    bottom(true);
  }
  function reveal(turn, text, signal) {
    const chars = Array.from(text);
    if (
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      chars.length < 10
    ) {
      turn.text = text;
      return;
    }
    phase.value = "正在回答";
    return new Promise((resolve) => {
      const start = performance.now(),
        duration = Math.min(1900, chars.length * 11);
      const stop = () => {
        cancelAnimationFrame(paint);
        resolve();
      };
      signal.addEventListener("abort", stop, { once: true });
      const tick = (now) => {
        const n = Math.min(
          chars.length,
          Math.ceil(((now - start + 24) / duration) * chars.length),
        );
        turn.text = chars.slice(0, n).join("");
        bottom();
        if (n < chars.length) paint = requestAnimationFrame(tick);
        else {
          signal.removeEventListener("abort", stop);
          resolve();
        }
      };
      paint = requestAnimationFrame(tick);
    });
  }
  function stop() {
    if (!writing.value) running?.abort();
  }
  watch(
    () => props.context.building,
    () => {
      stop();
      disable();
      file.value = null;
      log.value = [];
      mode.value = "chat";
    },
  );
  watch(
    () => props.context.tab,
    () => {
      if (personal(props.context)) file.value = null;
    },
  );
  window.addEventListener("pagehide", disable);
  onBeforeUnmount(() => {
    window.removeEventListener("pagehide", disable);
    stopped = true;
    stop();
    disable();
    cancelAnimationFrame(paint);
  });
  async function send(prefill) {
    const text = (prefill ?? query.value).trim();
    if (busy.value || (!text && !file.value)) return;
    const c = props.context;
    if (!chats.value.length) chats.value.push({ id: actionId(), turns: [] });
    const list = chats.value[0].turns;
    const history = list
      .filter((t) => t.building === c.building && t.text && !t.private)
      .slice(-4)
      .map((t) => ({
        question: t.question.slice(0, 1200),
        answer: t.text.slice(0, 1600),
      }));
    const upload = file.value,
      allow = grant.value;
    const local =
      personal(c) || !!upload || /(?:[\da-f]{1,2}[:-]){5}[\da-f]{1,2}/i.test(text);
    list.push({
      question:
        local && !upload && !personal(c) ? "分析 Wi-Fi 采样" : text || "比对附件中的资料",
      private: local,
      attachment: upload?.name,
      context: c.current && !personal(c) ? c.name + " · " + c.status : caption(c),
      building: c.building,
      text: "",
    });
    const turn = list.at(-1);
    active.value = turn;
    query.value = error.value = "";
    file.value = null;
    running = new AbortController();
    const signal = running.signal;
    const deadline = setTimeout(() => running?.abort("timeout"), 83000);
    phase.value = "小筑正在思考";
    bottom(true);
    try {
      const response = await answer({
        text,
        context: c,
        history,
        file: upload,
        actionsEnabled: !!allow?.permit,
        showImage: (canvas) => {
          const thumb = document.createElement("canvas");
          const ratio = Math.min(1, 380 / canvas.width, 252 / canvas.height);
          thumb.width = Math.max(1, Math.round(canvas.width * ratio));
          thumb.height = Math.max(1, Math.round(canvas.height * ratio));
          thumb.getContext("2d").drawImage(canvas, 0, 0, thumb.width, thumb.height);
          turn.thumbnail = thumb.toDataURL("image/jpeg", 0.82);
          bottom(true);
        },
        signal,
        progress: (msg) => {
          if (!signal.aborted) phase.value = msg;
        },
      });
      signal.throwIfAborted();
      if (!response) throw Error("没有找到该入口，请说明楼层或菜单名称。");
      if (response.choices && !editable) {
        delete response.choices;
        response.text = "当前账号只能预览漫游。调整楼梯落点需要管理员或采集员权限。";
      } else if (response.command && !editable) {
        delete response.command;
        response.text =
          "当前账号只能查看。以下是拟议的变更，未写入后台。\n" + response.text;
      }
      const { text: reply, ...data } = response;
      await reveal(turn, reply, signal);
      signal.throwIfAborted();
      Object.assign(turn, data);
      const same =
        c.tab === props.context.tab &&
        c.building === props.context.building &&
        c.floor === props.context.floor &&
        c.activeStair === props.context.activeStair &&
        c.selected === props.context.selected &&
        c.current === props.context.current;
      if (allow && grant.value === allow && same && !data.review) {
        if (data.command) await write(turn);
        else if (data.jump) await visit(turn, data.jump, false, true);
      }
    } catch (e) {
      turn.text = signal.aborted
        ? signal.reason === "timeout"
          ? "回答超时，请重试。"
          : "已停止。"
        : e.message;
      turn.failed = true;
    } finally {
      clearTimeout(deadline);
      running = null;
      phase.value = "";
      active.value = null;
      if (!stopped) {
        save();
        bottom(true);
        focus();
      }
    }
  }
  return {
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
  };
}
