<template>
  <view class="assistant">
    <view v-if="historyOpen" class="thread-toolbar">
      <button class="text-action" aria-label="对话历史" @click="toggleHistory">
        <AppIcon name="history" :size="16" />{{ historyOpen ? "返回对话" : "历史对话" }}
      </button>
    </view>
    <scroll-view
      v-if="historyOpen"
      class="assistant-scroll"
      scroll-y
      :lower-threshold="96"
      @scrolltolower="showMoreHistory"
    >
      <view class="assistant-content">
        <view v-if="historyEntries?.length" class="history-list">
          <button
            v-for="entry in historyEntries.slice(0, historyLimit)"
            :key="entry.id"
            class="history-item"
            :aria-current="entry.id === threadId ? 'true' : undefined"
            :disabled="busy"
            @click="openConversation(entry.id)"
          >
            <view class="history-item-copy">
              <text class="history-title">{{ entry.title }}</text>
              <text class="history-date">{{ formatDate(entry.updatedAt) }}</text>
            </view>
            <AppIcon name="chevron" :size="15" />
          </button>
          <button
            v-if="historyEntries.length > historyLimit"
            class="text-action load-more"
            @click="showMoreHistory"
          >
            查看更多对话
          </button>
        </view>
        <text v-else class="history-empty">{{
          historyEntries ? "还没有历史对话" : "没能打开历史对话"
        }}</text>
      </view>
    </scroll-view>

    <scroll-view
      v-show="!historyOpen"
      class="assistant-scroll"
      scroll-y
      :upper-threshold="16"
      :scroll-into-view="scrollTarget"
      @scrolltoupper="showEarlierTurns"
      @touchmove="onManualScroll"
      @wheel="onManualScroll"
    >
      <view id="assistant-start" class="assistant-content">
        <view v-if="!turns.length" class="welcome">
          <view class="welcome-heading">
            <view class="finder-name"
              ><GuideIcon name="spark" :size="18" color="#ac4328" />知楼向导</view
            >
            <text class="welcome-title">你想去哪儿？</text>
            <image
              class="door-art"
              :src="guideSrc"
              @error="fallbackGuide"
              mode="aspectFit"
            />
          </view>
          <text class="welcome-caption">{{
            modelAvailable
              ? "说说你要找的地方，也可以拍下房间号。"
              : "离线也能找卫生间、教室或查房间号。"
          }}</text>
          <view class="example-head"
            >你可以这样问<button
              v-if="isMember && hasHistory"
              class="text-action"
              @click="toggleHistory"
            >
              <AppIcon name="history" :size="15" />历史对话
            </button></view
          >
          <view class="example-list">
            <button
              v-for="example in examples"
              :key="example.question"
              class="example"
              @click="askExample(example.question)"
            >
              <text>{{ example.question }}</text
              ><GuideIcon name="arrow" color="#ac4328" :size="17" />
            </button>
          </view>
        </view>

        <button
          v-if="turns.length > turnLimit"
          class="text-action load-more"
          @click="showEarlierTurns"
        >
          查看更早的消息
        </button>

        <view
          v-for="turn in visibleTurns"
          :id="'assistant-turn-' + turn.id"
          :key="threadId + ':' + turn.id"
          class="turn"
        >
          <view class="question-row">
            <button
              class="question"
              :aria-expanded="actionsFor === turn.id"
              @click="actionsFor = actionsFor === turn.id ? null : turn.id"
            >
              <view v-if="turn.sample" class="plaque plaque-mini"
                ><text>{{ samplePlace.code }}</text
                >{{ samplePlace.name }}</view
              >
              <image
                v-else-if="turn.photo"
                class="question-photo"
                :src="turn.photo.path"
                mode="aspectFill"
                lazy-load
              />
              <view v-else-if="turn.hasPhoto" class="question-attachment">
                <AppIcon name="camera" :size="14" /><text>照片</text>
              </view>
              <text>{{ turn.question }}</text>
            </button>
            <view v-if="actionsFor === turn.id" class="question-actions">
              <text class="question-time">{{ formatTime(turn.sentAt) }}</text>
              <button
                class="text-action message-action"
                aria-label="复制消息"
                title="复制"
                @click="copyQuestion(turn)"
              >
                <AppIcon name="copy" :size="16" />
              </button>
              <button
                class="text-action message-action"
                aria-label="编辑消息"
                title="编辑"
                :disabled="busy"
                @click="editQuestion(turn)"
              >
                <AppIcon name="edit" :size="16" />
              </button>
            </view>
          </view>

          <view class="reply">
            <view class="reply-header">
              <GuideIcon name="spark" :size="16" color="#ac4328" />
              <text>{{
                turn.pending && !turn.reply ? "知楼向导 · DeepSeek" : "知楼向导"
              }}</text>
              <button
                v-if="isMember && turn.id === lastTurn?.id"
                class="history-link"
                aria-label="历史对话"
                :disabled="busy"
                @click="toggleHistory"
              >
                <GuideIcon name="clock" color="#69665f" :size="17" />
              </button>
            </view>
            <AssistantProgress
              v-if="turn.reasoning?.text || (turn.pending && turn.phase !== 'answer')"
              :phase="turn.phase"
              :started-at="turn.startedAt"
              :reasoning="turn.reasoning"
              :reduced-motion="interactionPreferences.reducedMotion"
            />
            <view
              v-if="turn.error"
              class="reply-error"
              :class="{ 'reply-stopped': turn.phase === 'stopped' }"
              role="status"
            >
              <text>{{ turn.error }}</text>
            </view>
            <AssistantReply
              v-if="turn.reply"
              :reply="turn.reply"
              :pending="turn.pending"
              :writing="turn.pending && turn.phase === 'answer'"
            />

            <view v-if="!turn.pending && turn.source" class="reply-source">
              <AppIcon name="layers" :size="13" />
              <text>{{ turn.source }}</text>
            </view>
            <view v-if="!turn.pending && staleCard(turn)" class="route-notice"
              >地图已更新，请重新打开后再导航。</view
            >
            <view v-else-if="!turn.pending && turn.meta?.needsOrigin" class="guide-route">
              <button
                v-if="turn.rooms[0]"
                class="place-link"
                @click="openMatch(turn.rooms[0], turn)"
              >
                {{ turn.rooms[0].code }} · {{ turn.rooms[0].name }}
                <GuideIcon name="forward" :size="14" />
              </button>
              <button @click="locateForTurn(turn)">确认当前位置</button>
            </view>
            <view
              v-else-if="!turn.pending && turn.meta?.routes?.length"
              class="guide-route recommendation"
            >
              <view
                class="route-options"
                :class="{
                  paired: turn.meta.routes.length === 2 && !turn.meta.routes[0].cue,
                }"
              >
                <view
                  v-for="(option, index) in turn.meta.routes"
                  :key="option.key"
                  class="route-option"
                >
                  <button
                    class="place-link"
                    v-if="turn.rooms[index]"
                    @click="openMatch(turn.rooms[index], turn)"
                    :aria-label="'查看' + turn.rooms[index].code + '详情'"
                  >
                    {{ turn.rooms[index].floor }}F · {{ turn.rooms[index].code }}
                    <GuideIcon name="forward" :size="14" />
                  </button>
                  <view v-if="option.cue" class="route-cue">{{ option.cue }}</view>
                  <button
                    v-if="!option.here"
                    class="route-action"
                    @click="openGuide(turn, option.key)"
                  >
                    {{ option.action }}
                  </button>
                </view>
              </view>
              <view v-if="statusHint" class="passage-note">{{ statusHint }}</view>
            </view>
            <view v-else-if="!turn.pending && routeCards[turn.id]" class="guide-route">
              <view v-if="routeCards[turn.id].error">{{
                routeCards[turn.id].error
              }}</view>
              <template v-else>
                <view class="route-name">{{ routeCards[turn.id].label }}</view>
                <view v-for="(step, i) in routeCards[turn.id].steps" :key="i"
                  >{{ i + 1 }}. {{ step }}</view
                >
                <button @click="openGuide(turn)">查看路线</button>
              </template>
              <text v-if="statusHint">{{ statusHint }}</text>
            </view>
            <AssistantRoomList
              v-if="!turn.pending && turn.rooms.length && turn.inventory"
              :rooms="turn.rooms"
              @choose="openMatch($event, turn)"
            />
            <view
              v-else-if="
                !turn.pending &&
                turn.rooms.length &&
                !turn.meta?.plan &&
                !routeCards[turn.id]
              "
              class="room-matches"
            >
              <button
                v-for="room in turn.rooms"
                :key="room.floor + ':' + room.id"
                :aria-label="'查看 ' + room.code + ' 详情'"
                class="match-card"
                @click="openMatch(room, turn)"
              >
                <view class="match-floor" :class="room.zone"
                  ><text>{{ room.floor }}F</text></view
                >
                <view class="match-information">
                  <text class="match-code">{{ room.code }}</text>
                  <text class="match-purpose"
                    >{{ room.zoneName }} · {{ roomLabel(room) }}</text
                  >
                </view>
                <AppIcon name="chevron" :size="16" />
              </button>
            </view>

            <template v-if="!turn.pending && lastTurn?.id === turn.id">
              <view
                v-if="!turn.meta?.plan && lastTurnChoices.length"
                class="reply-choices"
              >
                <button
                  v-for="choice in lastTurnChoices"
                  :key="choice"
                  class="reply-choice"
                  :disabled="!!editDraft"
                  @click="submit('只看' + choice, turn.rooms)"
                >
                  <text>只看{{ choice }}</text>
                </button>
              </view>
            </template>
            <view v-if="!turn.pending" class="reply-actions">
              <button
                v-if="turn.error && lastTurn?.id === turn.id"
                class="text-action"
                :disabled="!!editDraft"
                @click="retry(turn)"
              >
                <GuideIcon name="reset" color="#ac4328" :size="16" />重试
              </button>
              <button
                v-if="
                  turn.error ||
                  (turn.rooms.length === 1 &&
                    !turn.inventory &&
                    !turn.meta?.plan &&
                    !routeCards[turn.id])
                "
                class="text-action"
                @click="showMatches(turn)"
              >
                打开房间目录<GuideIcon name="forward" :size="15" color="#ac4328" />
              </button>
            </view>
          </view>
        </view>
      </view>
    </scroll-view>

    <view v-if="!historyOpen && !photoOpen && !effortOpen" class="assistant-footer">
      <view v-if="saveFailed" class="reply-error" role="status"
        >这段对话没能保存在这台设备上。</view
      >
      <view v-if="composerMessage" class="reply-error" role="status"
        ><text>{{ composerMessage }}</text></view
      >
      <view class="composer" :class="{ 'composer-focused': composerFocused }">
        <view v-if="editDraft" class="composer-edit">
          <text>编辑消息</text>
          <button class="text-action" @click="cancelEdit">取消</button>
        </view>
        <view v-if="draftPhoto" class="photo-attachment">
          <view v-if="draftPhoto.sample" class="plaque plaque-mini"
            ><text>{{ samplePlace.code }}</text
            >{{ samplePlace.name }}</view
          >
          <image
            v-else
            :src="draftPhoto.path"
            class="attachment-image"
            mode="aspectFill"
          />
          <text>{{ draftPhoto.sample ? "示例" : "发送后由 DeepSeek 识别房间号" }}</text>
          <button class="text-action" @click="draftPhoto = null">
            <text>移除</text>
          </button>
        </view>
        <view class="compose-row">
          <button
            class="icon-button attachment-button"
            aria-label="拍照找房间"
            :disabled="busy || choosingPhoto"
            @click="openPhoto"
          >
            <GuideIcon name="cam" :size="20" />
          </button>
          <view
            ref="composerField"
            class="composer-field"
            @click="composerFocused = !busy"
          >
            <view
              v-if="useOverlayHint && showComposerHint"
              class="composer-hint"
              aria-hidden="true"
            >
              <text>{{ composerHint }}</text>
            </view>
            <textarea
              v-model="draft"
              @input="recordActivity"
              class="composer-input"
              aria-label="输入房间号或问路"
              :placeholder="!useOverlayHint && showComposerHint ? composerHint : ''"
              placeholder-style="color: #625548"
              :style="{ height: (draft ? inputLines : 1) * 26 + 'px' }"
              :maxlength="180"
              :focus="composerFocused"
              :disabled="busy"
              :cursor-spacing="16"
              :show-confirm-bar="false"
              disable-default-padding
              confirm-type="send"
              @linechange="resizeComposer"
              @focus="composerFocused = true"
              @blur="composerFocused = false"
              @confirm="confirmDraft"
            />
          </view>
          <button
            v-if="busy"
            class="icon-button send-button stop-button"
            aria-label="停止回答"
            @click="stopAnswer"
          >
            停止
          </button>
          <button
            v-else
            class="icon-button send-button"
            :aria-label="editDraft ? '重新发送' : '发送问题'"
            :disabled="choosingPhoto"
            @click="sendDraft"
          >
            <GuideIcon name="arrow" color="#fff" :size="21" />
          </button>
        </view>
      </view>
      <view class="compose-foot">
        <button
          class="effort-picker"
          :aria-expanded="effortOpen"
          :disabled="busy"
          @click="openEffort"
        >
          <GuideIcon name="settings" :size="15" color="#69665f" />
          {{ effortLabel }}<GuideIcon name="down" :size="13" color="#69665f" />
        </button>
        <text v-if="draftPhoto">{{
          draftPhoto.sample ? "示例只发文字" : "发送后识别房间号"
        }}</text>
        <text v-else-if="!modelAvailable">当前可用地图推荐</text>
      </view>
    </view>
    <view
      v-if="effortOpen"
      class="effort-mask"
      @click="effortOpen = false"
      @touchmove.stop.prevent
    >
      <view class="effort-sheet" role="dialog" aria-label="回答方式" @click.stop>
        <view class="sheet-head"
          >回答方式<button aria-label="关闭" @click="effortOpen = false">
            <GuideIcon name="close" /></button
        ></view>
        <text
          >问路选「快速回答」。要比较房间或线索较少时，选「仔细分析」，用时稍长。</text
        >
        <button
          v-for="opt in effortOptions"
          :key="opt.value"
          class="effort-option"
          :class="{ chosen: effort === opt.value }"
          :aria-pressed="effort === opt.value"
          @click="chooseEffort(opt.value)"
        >
          {{ opt.label
          }}<view class="effort-tick" v-if="effort === opt.value"
            ><GuideIcon name="check" color="#ac4328" :size="19"
          /></view>
        </button>
        <button class="sheet-cancel" @click="effortOpen = false">取消</button>
      </view>
    </view>
    <view v-if="photoOpen" class="photo-screen">
      <view class="photo-title"
        ><button aria-label="返回对话" @click="closePhoto">
          <GuideIcon name="back" /></button
        >拍照找房间</view
      >
      <scroll-view scroll-y class="photo-scroll">
        <view class="photo-stage">
          <text>拍摄示例</text>
          <view class="photo-frame"
            ><view class="plaque"
              ><text>{{ samplePlace.code }}</text
              >{{ samplePlace.name }}</view
            ></view
          >
        </view>
        <view class="photo-heading">把房间号拍清楚</view>
        <view class="photo-copy"
          >别漏了开头的「东」或「西」。避开人脸和个人信息，每次发一张，不超过 2 MB。</view
        >
        <view class="photo-notice"
          ><GuideIcon name="shield" :size="18" color="#296052" /><text>{{
            modelAvailable
              ? "用示例时只发送文字。自己拍照或从相册选图，点「发送」后，照片才会传给 DeepSeek。"
              : "暂时无法识别照片，请在「房间目录」输入房间号。"
          }}</text></view
        >
        <view v-if="composerMessage" class="reply-error" role="alert">{{
          composerMessage
        }}</view>
      </scroll-view>
      <view class="photo-actions">
        <button
          class="primary-button"
          :disabled="choosingPhoto || !modelAvailable"
          @click="useSample"
        >
          用示例试试 <GuideIcon name="cam" color="#fff" :size="19" />
        </button>
        <button
          class="secondary-button"
          :disabled="choosingPhoto || !modelAvailable"
          @click="attachPhoto"
        >
          {{ choosingPhoto ? "正在读取照片…" : "拍照或从相册选择" }}
        </button>
      </view>
    </view>
  </view>
</template>

<script setup>
import { roomLabel } from "../services/roomLabel.js";
import { useGuideImage } from "../services/catalogSync.js";
const { guideSrc, fallbackGuide } = useGuideImage("door.svg");
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  watch,
} from "vue";
import GuideIcon from "./GuideIcon.vue";
import AppIcon from "./AppIcon.vue";
import AssistantProgress from "./AssistantProgress.vue";
import AssistantReply from "./AssistantReply.vue";
import AssistantRoomList from "./AssistantRoomList.vue";
import { chooseAssistantPhoto, readAssistantPhoto } from "../services/assistantPhoto.js";
import {
  askDestinationAssistant,
  hasDestinationAssistant,
} from "../services/aiDestination.js";
import { destinationRooms, floorOptions } from "../data/building.js";
import { samplePlace, routeCard, staleCard } from "../services/guideRequest.js";
import { syncPassages, statusHint, status } from "../services/passages.js";

import {
  prepareAssistantRequest,
  validateModelAnswer,
} from "../services/guideRequest.js";
import { createAssistantReveal } from "../services/assistantReveal.js";
import { readSession, saveSession } from "../services/session.js";
import { placeKey, resolvePlan } from "../services/guideRecommendations.js";
import { confirmDestination } from "../services/navigationConfirmation.js";
import { saveManualProgress } from "../services/navigationJourney.js";
import { createAssistantHistory } from "../services/assistantHistory.js";
import { personalStorage } from "../services/personalStorage.js";
import {
  guestConversation,
  guestExpired,
  recordActivity,
  isMember,
  isGuest,
  startGuide,
} from "../services/account.js";
import { requestsGuide } from "../services/newcomerGuide.js";
import { interactionPreferences } from "../services/interaction.js";

defineOptions({ options: { virtualHost: true } });
const props = defineProps({ active: { type: Boolean, default: true } });
const emit = defineEmits(["choose", "directory"]);

const modelAvailable = hasDestinationAssistant();
const guest = isGuest.value;
const history = guest ? guestConversation : createAssistantHistory(personalStorage);
const draft = ref("");
// WeChat offsets native textarea hints. Keep H5's native IME handling.
const useOverlayHint = process.env.UNI_PLATFORM === "mp-weixin";
const composerHint = "输入房间号或问路";
const composerField = ref(null);
const inputLines = ref(1);
watch(draft, (value) => {
  if (!value) inputLines.value = 1;
});
// Keep the native textarea scrollable once four lines are visible.
function resizeComposer(event) {
  const lines = Number(event.detail?.lineCount);
  if (lines > 0) inputLines.value = Math.min(lines, 4);
}
const draftPhoto = ref(null);
const choosingPhoto = ref(false);
const composerMessage = ref("");
const composerFocused = ref(false);
// Chinese IME composition starts before the first character reaches v-model.
const showComposerHint = computed(() => !composerFocused.value && !draft.value);
const effort = ref("low");
const photoOpen = ref(false),
  effortOpen = ref(false);
const hasHistory = ref(!!history.list()?.length);
const effortOptions = [
  { value: "low", label: "快速回答" },
  { value: "high", label: "仔细分析" },
];
const effortLabel = computed(
  () => effortOptions.find((item) => item.value === effort.value)?.label,
);
const turnBatch = 6;
const historyBatch = 12;
const threadId = ref(null);
const turns = ref([]);
const turnLimit = ref(turnBatch);
const visibleTurns = computed(() => turns.value.slice(-turnLimit.value));
const routeCards = computed(() =>
  Object.fromEntries(
    visibleTurns.value.map((turn) => [turn.id, turn.pending ? null : routeCard(turn)]),
  ),
);
const historyOpen = ref(false);
const historyEntries = ref([]);
const historyLimit = ref(historyBatch);
const saveFailed = ref(false);
const actionsFor = ref(null);
const editDraft = ref(null);
const scrollTarget = ref("");
const lastTurn = computed(() => turns.value.at(-1));
const lastTurnChoices = computed(() => choicesFor(lastTurn.value?.rooms || []));
const busy = computed(() => Boolean(lastTurn.value?.pending));
const firstRoom = destinationRooms.find((r) => r.numbered) || destinationRooms[0];
const examples = [
  "从主入口去" + samplePlace.code + "，怎么走？",
  "离" + firstRoom.code + "最近的卫生间在哪儿？",
  firstRoom.code + "在哪儿？",
  floorOptions.find((f) => f.floor === samplePlace.floor).name +
    samplePlace.zoneName +
    "都有哪些房间？",
].map((question) => ({ question }));
const photoQuestion = "照片里的房间在哪儿？";
const previousPhotoQuestion = "照片里的门牌对应哪个房间？";
let serial = 0;
let activeRequest = null;
let scrollRevision = 0;
let loadingEarlier = false;

onBeforeUnmount(() => {
  // #ifdef H5
  window.removeEventListener("pagehide", checkpointRequest);
  // #endif
  const request = activeRequest;
  checkpointRequest();
  activeRequest = null;
  request?.abort?.();
  request?.reveal.stop();
});

// #ifdef H5
onMounted(() => window.addEventListener("pagehide", checkpointRequest));
// #endif

watch(
  () => interactionPreferences.reducedMotion,
  (reducedMotion) => {
    if (reducedMotion) activeRequest?.reveal.flush();
  },
);

async function reveal(target) {
  const revision = ++scrollRevision;
  scrollTarget.value = "";
  await nextTick();
  if (revision === scrollRevision) scrollTarget.value = target;
}

function onManualScroll() {
  if (activeRequest) activeRequest.scrolled = true;
}

async function showEarlierTurns() {
  if (loadingEarlier || historyOpen.value || turns.value.length <= turnLimit.value)
    return;
  const first = visibleTurns.value[0];
  loadingEarlier = true;
  turnLimit.value += turnBatch;
  await reveal("assistant-turn-" + first.id);
  loadingEarlier = false;
}

function showMoreHistory() {
  if (historyEntries.value?.length > historyLimit.value)
    historyLimit.value += historyBatch;
}

function formatTime(timestamp) {
  const date = new Date(timestamp);
  return [date.getHours(), date.getMinutes()]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");
}

function formatDate(timestamp) {
  const date = new Date(timestamp);
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()} ${formatTime(timestamp)}`;
}

function copyQuestion(turn) {
  uni.setClipboardData({
    data: turn.question,
    showToast: false,
    success: () => uni.showToast({ title: "已复制", icon: "none" }),
    fail: () => uni.showToast({ title: "暂时无法复制", icon: "none" }),
  });
}

function newThreadId() {
  return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
}

function persistConversation(activate = false, finishedTurn = null) {
  if (guest && !isGuest.value) return false;
  const snapshot = finishedTurn
    ? [...turns.value.slice(0, -1), finishedTurn]
    : turns.value;
  const saved = history.save(threadId.value, snapshot, { activate });
  if (saved && !guest) hasHistory.value = true;
  saveFailed.value = !saved;
  return saved;
}

function checkpointRequest() {
  if (!activeRequest) return;
  const { turn, answer, lookup } = activeRequest;
  if (answer) {
    const finished = { ...turn, pending: false, phase: "done", reply: answer.reply };
    applyAnswer(finished, answer, lookup);
    persistConversation(false, finished);
  } else persistConversation();
}

function showConversation(conversation) {
  threadId.value = conversation?.id || null;
  turns.value = conversation?.turns || [];
  serial = turns.value.reduce((largest, turn) => Math.max(largest, turn.id), 0);
  turnLimit.value = turnBatch;
  historyOpen.value = false;
  actionsFor.value = null;
  editDraft.value = null;
  draft.value = "";
  draftPhoto.value = null;
  composerMessage.value = "";
  composerFocused.value = false;
  const last = lastTurn.value;
  refreshRecommendation(last);
  void reveal(last ? "assistant-turn-" + last.id : "assistant-start");
}

function toggleHistory() {
  if (!isMember.value) return;
  if (!historyOpen.value) {
    historyEntries.value = history.list();
    historyLimit.value = historyBatch;
    composerFocused.value = false;
  }
  historyOpen.value = !historyOpen.value;
}

function openConversation(id) {
  if (!isMember.value) return;
  if (busy.value) return;
  if (saveFailed.value && !persistConversation()) {
    uni.showToast({ title: "这段对话没能保存", icon: "none" });
    return;
  }
  const conversation = history.read(id);
  if (!conversation) {
    uni.showToast({ title: "这段对话暂时打不开", icon: "none" });
    return;
  }
  if (!history.activate(id)) {
    uni.showToast({ title: "没能恢复这段对话，请重试", icon: "none" });
    return;
  }
  showConversation(conversation);
}

watch(guestExpired, () => {
  if (!guest || !isGuest.value || busy.value || !threadId.value) return;
  const text = draft.value,
    photo = draftPhoto.value;
  showConversation(null);
  draft.value = text;
  draftPhoto.value = photo;
  composerMessage.value = "访客对话已过期，可以重新提问。";
});
watch(
  () => props.active,
  (active) => {
    if (!active) {
      checkpointRequest();
      return;
    }
    if (busy.value || saveFailed.value) return;
    const entries = history.list();
    hasHistory.value = !!entries?.length;
    if (!entries) {
      composerMessage.value = "暂时无法读取历史对话，请稍后重试。";
      return;
    }
    const id = history.resumeId();
    if (id && !history.activate(id)) saveFailed.value = true;
    if (id !== threadId.value) {
      const conversation = history.read(id);
      showConversation(conversation);
      if (id && !conversation) composerMessage.value = "没能恢复上次对话，请重新提问。";
    }
    refreshRecommendation(lastTurn.value);
  },
  { immediate: true },
);

watch(status, () => {
  if (props.active) refreshRecommendation(lastTurn.value);
});
function refreshRecommendation(turn, confirmed = false) {
  const plan = turn?.meta?.plan;
  if (!plan || turn.pending || staleCard(turn)) return;
  const next = resolvePlan(
    confirmed ? { ...plan, unresolved: "", origin: null } : plan,
    readSession(),
    turn.source,
  );
  if (
    turn.reply === next.reply &&
    turn.rooms.length === next.rooms.length &&
    JSON.stringify(turn.meta) === JSON.stringify(next.meta)
  )
    return;
  applyAnswer(turn, next, {});
  turn.reply = next.reply;
  persistConversation();
}
function locateForTurn(turn) {
  uni.navigateTo({
    url: "/pages/location/location?returnTo=assistant",
    events: { positionConfirmed: () => refreshRecommendation(turn, true) },
  });
}

function choicesFor(rooms) {
  const zones = [...new Set(rooms.map((r) => r.zoneName))];
  if (zones.length > 1) return zones;
  const floors = [...new Set(rooms.map((room) => room.floor))].sort();
  return floors.length > 1 ? floors.map((floor) => floor + "楼") : [];
}

function setAnswerPhase(turn, phase) {
  if (turn.phase === "thinking") {
    turn.reasoning.endedAt = Date.now();
    turn.reasoning.interrupted = phase === "failed" || phase === "stopped";
  }
  turn.phase = phase;
}

function applyAnswer(turn, { rooms, source, inventory, meta }, lookup) {
  turn.meta = meta;
  turn.inventory = inventory;
  turn.rooms = rooms;
  turn.source = source;
  if (inventory || lookup.kind !== "refine") turn.candidateRooms = rooms;
}

function questionText(turn) {
  return turn.hasPhoto && [photoQuestion, previousPhotoQuestion].includes(turn.question)
    ? ""
    : turn.question;
}

function restoreDraft(turn) {
  if (draft.value || draftPhoto.value) return;
  draft.value = questionText(turn);
  draftPhoto.value = turn.photo;
}

async function modelAnswer(turn, request) {
  const image =
    turn.photo && !turn.sample ? await readAssistantPhoto(turn.photo) : undefined;
  if (activeRequest !== request) return null;
  turn.phase = "connecting";
  const stream = askDestinationAssistant({ ...request.payload, image }, (event) => {
    if (activeRequest !== request) return;
    if (event.type === "thinking") {
      const answering = turn.phase === "answer";
      const receivedAt = Date.now();
      turn.reasoning ??= {
        text: "",
        startedAt: receivedAt,
        endedAt: answering ? receivedAt : null,
        interrupted: false,
      };
      if (!answering) turn.phase = "thinking";
      if (typeof event.text === "string") turn.reasoning.text += event.text;
    }
    // Publish only the final verified reply. Route hints still need device-side resolution.
  });
  request.abort = stream.abort;
  const answer = await stream.result;
  if (activeRequest !== request) return null;
  return validateModelAnswer(answer);
}

async function requestAnswer(turn, selectedRooms) {
  const prepared = prepareAssistantRequest(
    turn,
    turns.value.slice(0, -1),
    selectedRooms,
    readSession(),
  );
  const { lookup, candidates } = prepared;
  if (prepared.local) {
    Object.assign(turn, {
      reply: prepared.local.reply,
      phase: "done",
      pending: false,
      error: "",
      reasoning: null,
    });
    applyAnswer(turn, prepared.local, lookup);
    persistConversation(true);
    return;
  }
  const writer = createAssistantReveal({
    write: (text) => {
      turn.reply = text;
    },
    reducedMotion: () => interactionPreferences.reducedMotion,
  });
  const request = {
    ...prepared,
    turn,
    abort: null,
    reveal: writer,
    answer: null,
    scrolled: false,
  };
  activeRequest = request;
  turn.pending = true;
  turn.error = "";
  turn.reply = "";
  turn.source = "";
  turn.inventory = null;
  turn.meta = null;
  turn.reasoning = null;
  turn.candidateRooms = lookup.kind === "refine" ? candidates : [];
  turn.rooms = [];
  turn.startedAt = Date.now();
  turn.phase = turn.photo && !turn.sample ? "photo" : "connecting";
  persistConversation(true);

  try {
    const resolved = await modelAnswer(turn, request);
    if (!resolved || activeRequest !== request) return;
    request.answer = resolved;
    setAnswerPhase(turn, "answer");
    if (!(await writer.finish(resolved.reply)) || activeRequest !== request) return;
    applyAnswer(turn, resolved, lookup);
    setAnswerPhase(turn, "done");
  } catch (error) {
    if (activeRequest !== request) return;
    writer.stop();
    turn.reply = "";
    turn.error = error.message || "这次没收到回答，请重试。";
    setAnswerPhase(turn, "failed");
    restoreDraft(turn);
  } finally {
    if (activeRequest === request) {
      activeRequest = null;
      turn.pending = false;
      persistConversation();
      // The initial reveal only had space for the loading message. Anchor the
      // question again after the full answer and its list have been laid out.
      if (!request.scrolled && turns.value.length > 1 && props.active) {
        await nextTick();
        if (lastTurn.value === turn && !activeRequest)
          void reveal("assistant-turn-" + turn.id);
      }
    }
  }
}

function stopAnswer() {
  const request = activeRequest;
  if (!request) return;
  activeRequest = null;
  request.abort?.();
  request.reveal.stop();
  const { turn } = request;
  if (request.answer) applyAnswer(turn, request.answer, request.lookup);
  turn.pending = false;
  turn.error = "已停止回答";
  setAnswerPhase(turn, "stopped");
  restoreDraft(turn);
  persistConversation();
}

function askExample(question) {
  if (draftPhoto.value || draft.value.trim()) {
    uni.showModal({
      title: "发送这条示例？",
      content: "这条示例会替换你还没发出的内容。已选的照片不会发送。",
      confirmText: "发送问题",
      confirmColor: "#ac4328",
      success: ({ confirm }) => {
        if (confirm) submit(question);
      },
    });
    return;
  }
  submit(question);
}
function startForTurn(turn, key) {
  const plan = turn.meta?.plan;
  if (plan) {
    const origin = plan.origin || readSession().position;
    const option = turn.meta.routes?.find((r) => r.key === key);
    if (origin && option) return { ...origin, travelMode: option.mode };
    return;
  }
  return routeCard(turn)?.from;
}
async function readyForCard(turn) {
  await syncPassages();
  if (staleCard(turn) || routeCard(turn)?.error) {
    uni.showToast({
      title: routeCard(turn)?.error || "请重新打开小程序更新地图",
      icon: "none",
    });
    return false;
  }
  return true;
}
function selectedRoute(turn, key) {
  if (!turn.meta?.plan) return routeCard(turn);
  const room = turn.rooms.find((r) => placeKey(r) === key);
  const from = startForTurn(turn, key);
  if (room && from && !turn.meta.routes.find((r) => r.key === key)?.here)
    return { room, from };
}
function openGuide(turn, key) {
  const selected = selectedRoute(turn, key);
  if (!selected?.room) {
    uni.showToast({ title: "这条路线已不可用，请重新问路", icon: "none" });
    return;
  }
  const initialCue = turn.meta?.routes?.find((r) => r.key === key)?.cue || turn.reply;
  const stillSelected = () => {
    if (staleCard(turn) || !props.active || !turns.value.includes(turn)) return false;
    refreshRecommendation(turn);
    const live = selectedRoute(turn, key);
    const cue = turn.meta?.routes?.find((r) => r.key === key)?.cue || turn.reply;
    if (
      !live?.room ||
      placeKey(live.room) !== placeKey(selected.room) ||
      live.from.floor !== selected.from.floor ||
      live.from.id !== selected.from.id ||
      live.from.travelMode !== selected.from.travelMode ||
      initialCue !== cue
    ) {
      uni.showToast({ title: "路线有变化，请重新选择", icon: "none" });
      return false;
    }
    return true;
  };
  if (!stillSelected()) return;
  confirmDestination(selected.room, async () => {
    if (!(await readyForCard(turn)) || !stillSelected()) return;
    const { room, from } = selected;
    const next = saveSession({
      floor: room.floor,
      roomId: room.id,
      destinationConfirmed: true,
      pendingDestination: null,
      startFloor: from.floor,
      startId: from.id,
      travelMode: from.travelMode,
    });
    if (!next) return;
    saveManualProgress(next, 0);
    uni.navigateTo({ url: "/pages/navigation/navigation" });
  });
}
function matchesFor(turn) {
  return {
    rooms: turn.rooms,
    question: turn.rooms.length === 1 ? turn.rooms[0].code : turn.question,
    guideStart: startForTurn(turn),
  };
}
async function showMatches(turn) {
  if (!(await readyForCard(turn))) return;
  emit("directory", matchesFor(turn));
}
async function openMatch(room, turn) {
  if (!(await readyForCard(turn))) return;
  emit("choose", { ...room, guideStart: startForTurn(turn, placeKey(room)) });
}
function openEffort() {
  composerFocused.value = false;
  effortOpen.value = true;
}
function chooseEffort(level) {
  effort.value = level;
  effortOpen.value = false;
}
function openPhoto() {
  composerMessage.value = "";
  composerFocused.value = false;
  photoOpen.value = true;
}
function closePhoto() {
  photoOpen.value = false;
  composerMessage.value = "";
}
function useSample() {
  draftPhoto.value = { sample: true };
  closePhoto();
}
async function attachPhoto() {
  composerMessage.value = "";
  if (!modelAvailable) {
    composerMessage.value = "暂时不能识别照片，请直接输入房间号。";
    return;
  }
  choosingPhoto.value = true;
  try {
    const photo = await chooseAssistantPhoto();
    if (photo && photoOpen.value) {
      draftPhoto.value = photo;
      closePhoto();
    }
  } catch (error) {
    composerMessage.value = error.message;
  } finally {
    choosingPhoto.value = false;
  }
}

function submit(question, selectedRooms, photo = null) {
  if (!question || busy.value) return;
  threadId.value ||= guest ? "guest" : newThreadId();
  const turn = reactive({
    id: ++serial,
    question,
    photo,
    hasPhoto: Boolean(photo),
    sample: Boolean(photo?.sample),
    sentAt: Date.now(),
    effort: effort.value,
    candidateRooms: [],
    rooms: [],
    reply: "",
    source: "",
    error: "",
    pending: false,
    phase: "",
    startedAt: null,
    reasoning: null,
  });
  turns.value.push(turn);
  draft.value = "";
  draftPhoto.value = null;
  editDraft.value = null;
  actionsFor.value = null;
  composerMessage.value = "";
  composerFocused.value = false;
  void requestAnswer(turn, selectedRooms);
  void reveal("assistant-turn-" + turn.id);
}

async function editQuestion(turn) {
  if (busy.value) return;
  const original = editDraft.value || { text: draft.value, photo: draftPhoto.value };
  editDraft.value = { ...original, id: turn.id };
  draft.value = questionText(turn);
  draftPhoto.value = turn.photo;
  composerMessage.value =
    turn.hasPhoto && !turn.photo ? "要再识别一次，请重新选照片。" : "";
  composerFocused.value = false;
  await nextTick();
  if (editDraft.value?.id === turn.id) composerFocused.value = true;
}

function cancelEdit() {
  if (!editDraft.value) return;
  draft.value = editDraft.value.text;
  draftPhoto.value = editDraft.value.photo;
  editDraft.value = null;
  composerMessage.value = "";
  composerFocused.value = false;
}

// #ifdef H5
// uni-h5 drops modifier and IME flags from Vue events. Capture the native
// events before textarea prevents the newline on keydown and sends on keyup.
watch(composerField, (field, _, cleanup) => {
  const el = field?.$el;
  if (!el) return;
  let skipConfirm = false;
  function guardEnter(event) {
    if (event.key !== "Enter" && event.code !== "Enter" && event.code !== "NumpadEnter")
      return;
    if (event.type === "keydown") {
      skipConfirm = event.shiftKey || event.isComposing || event.keyCode === 229;
    }
    if (skipConfirm) event.stopPropagation();
    if (event.type === "keyup") skipConfirm = false;
  }
  el.addEventListener("keydown", guardEnter, true);
  el.addEventListener("keyup", guardEnter, true);
  cleanup(() => {
    el.removeEventListener("keydown", guardEnter, true);
    el.removeEventListener("keyup", guardEnter, true);
  });
});
// #endif

function confirmDraft(event) {
  if (typeof event.detail?.value === "string") draft.value = event.detail.value;
  sendDraft();
}

function sendDraft(event) {
  if (busy.value || choosingPhoto.value) return;
  // #ifdef H5
  // uni-h5 throttles v-model for 100ms. A tap right after Chinese IME
  // confirmation must use the visible text, including the last characters.
  if (event) {
    const input = composerField.value?.$el?.querySelector("textarea");
    if (input) draft.value = input.value;
  }
  // #endif
  const photo = draftPhoto.value;
  const question =
    draft.value.trim() || (photo?.sample ? "这间房在哪里？" : photo ? photoQuestion : "");
  if (!question) {
    composerFocused.value = true;
    uni.showToast({ title: "请输入问题或选一张照片", icon: "none" });
    return;
  }
  if (requestsGuide(question)) {
    composerFocused.value = false;
    startGuide();
    return;
  }
  if (editDraft.value) {
    const index = turns.value.findIndex((turn) => turn.id === editDraft.value.id);
    if (index < 0 || (saveFailed.value && !persistConversation())) return;
    // A guest edit replaces the tail of the single temporary conversation.
    turns.value = turns.value.slice(0, index);
    if (!guest) threadId.value = newThreadId();
    turnLimit.value = turnBatch;
    submit(question, undefined, photo);
    return;
  }
  if (
    lastTurn.value?.error &&
    lastTurn.value.question === question &&
    Boolean(lastTurn.value.sample) === Boolean(photo?.sample) &&
    lastTurn.value.photo?.path === photo?.path
  ) {
    retry(lastTurn.value);
  } else {
    submit(question, undefined, photo);
  }
}

function retry(turn) {
  if (busy.value || editDraft.value) return;
  if (turn.hasPhoto && !turn.photo) {
    void editQuestion(turn);
    return;
  }
  if (
    (draft.value.trim() || photoQuestion) === turn.question &&
    draftPhoto.value?.path === turn.photo?.path
  ) {
    draft.value = "";
    draftPhoto.value = null;
  }
  turn.effort = effort.value;
  composerFocused.value = false;
  void requestAnswer(turn);
  void reveal("assistant-turn-" + turn.id);
}

function reset() {
  if (!isMember.value) return;
  if (busy.value) return uni.showToast({ title: "请先点「停止」", icon: "none" });
  if (!turns.value.length && !draft.value && !draftPhoto.value && !historyOpen.value)
    return uni.showToast({ title: "请直接输入问题", icon: "none" });
  uni.showModal({
    title: "开始新对话？",
    content: "已发消息保留在「历史对话」，未发送的内容会清空。",
    confirmText: "新对话",
    confirmColor: "#ac4328",
    success: ({ confirm }) => {
      if (confirm) startFresh();
    },
  });
}
function startFresh() {
  if (saveFailed.value && !persistConversation()) {
    uni.showToast({ title: "这段对话没能保存", icon: "none" });
    return;
  }
  if (!history.activate(null)) {
    saveFailed.value = true;
    return;
  }
  showConversation(null);
}
function latestInventory() {
  const turn = lastTurn.value;
  if (turn?.phase !== "done" || (!turn.inventory && !turn.rooms.length)) return null;
  const key = threadId.value + ":" + turn.id;
  // The main entrance is a route endpoint, not a room in the directory.
  if (staleCard(turn) || turn.rooms.some((room) => room.isEntrance)) return null;
  return { key, selection: matchesFor(turn) };
}
defineExpose({ reset, latestInventory });
</script>

<style scoped>
.guide-route,
.route-notice {
  margin: 12px 0;
  padding: 14px;
  background: #f6f5f1;
  border-radius: 14px;
  font-size: 14px;
  line-height: 1.7;
}
.guide-route button {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  margin-top: 12px;
  background: #ac4328;
  color: white;
  border-radius: 10px;
  font-size: 15px;
}
.recommendation {
  background: transparent;
  padding: 0;
}
.route-options.paired {
  display: flex;
  gap: 12px;
}
.route-option {
  flex: 1;
  min-width: 0;
}
.route-options:not(.paired) .route-option + .route-option {
  margin-top: 14px;
}
.guide-route .place-link {
  background: transparent;
  color: var(--ink-secondary);
  justify-content: flex-start;
  font-size: 14px;
  gap: 3px;
  min-height: 34px;
  margin: 0;
}
.route-cue {
  line-height: 1.6;
  font-size: 15px;
}
.guide-route .route-action {
  margin-top: 6px;
  font-weight: 600;
}
.passage-note {
  margin-top: 8px;
  font-size: 12px;
  color: var(--ink-muted);
}
.route-name {
  font-weight: 650;
  margin-bottom: 6px;
}
.route-notice,
.guide-route text {
  color: #99502e;
}

.assistant {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  min-height: 0;
  color: var(--ink);
}
.thread-toolbar {
  flex: none;
  display: flex;
  justify-content: space-between;
  margin: 0 0 4px;
}
.history-list {
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: var(--radius-panel);
  background: var(--surface);
}
.assistant .history-item {
  display: flex;
  align-items: center;
  width: 100%;
  min-height: 64px;
  gap: 10px;
  padding: 9px 12px;
  color: var(--ink-secondary);
  text-align: left;
}
.history-item + .history-item {
  border-top: 1px solid var(--line);
}
.history-item[aria-current="true"] {
  color: var(--accent);
  background: var(--accent-soft);
}
.history-item-copy {
  flex: 1;
  min-width: 0;
}
.history-title,
.history-date {
  display: block;
}
.history-title {
  overflow: hidden;
  font-size: 14px;
  font-weight: 650;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.history-date,
.history-empty {
  color: var(--ink-muted);
  font-size: 13px;
}
.history-empty {
  display: block;
  padding: 17px 6px;
  text-align: center;
}
.assistant-scroll {
  flex: 1 1 0;
  height: 0;
  min-height: 0;
}
.assistant-content {
  padding: 8px 1px 16px;
}
.welcome {
  max-width: 520px;
  margin: 0 auto;
  padding: 9px 0 10px;
}
.welcome-heading {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: center;
  min-height: 100px;
  gap: 8px;
}
.door-art {
  position: absolute;
  right: 0;
  top: 0;
  width: 37%;
  height: 98px;
}
.finder-name,
.example-head {
  display: flex;
  gap: 8px;
  align-items: center;
  font-size: 14px;
  color: var(--accent);
  font-weight: 650;
}
.example-head {
  font-size: 18px;
  color: var(--ink);
  justify-content: space-between;
  margin: 24px 0 10px;
}
.example-head .text-action {
  padding: 0;
  color: var(--ink-muted);
  font-weight: 460;
}
.welcome-title {
  display: block;
  color: var(--ink);
  font-family: var(--font-display);
  font-size: 25px;
  font-weight: 700;
  line-height: 1.25;
}
.welcome-caption {
  display: block;
  color: var(--ink-secondary);
  font-size: 15px;
  line-height: 1.68;
  margin-top: 8px;
}
.example-list,
.reply-choices,
.reply-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.example-list {
  flex-direction: column;
  align-items: stretch;
  gap: 0;
  margin: 0;
  overflow: hidden;
  background: var(--surface);
}
.assistant .example,
.assistant .reply-choice,
.assistant .text-action,
.assistant .icon-button {
  display: flex;
  justify-content: center;
  align-items: center;
  flex: none;
  gap: 6px;
  min-width: 0;
  max-width: 100%;
  min-height: 40px;
  padding: 5px 10px;
  border-radius: 11px;
  color: var(--ink-secondary);
  font-size: 13px;
  text-align: center;
  line-height: 1.4;
}
.assistant .example,
.assistant .reply-choice {
  border: 1px solid var(--line);
  background: var(--surface);
}
.assistant .example {
  justify-content: flex-start;
  gap: 9px;
  min-height: 57px;
  padding: 7px 0;
  font-size: 15px;
  color: var(--ink);
  border: 0;
  border-radius: 0;
  text-align: left;
  border-bottom: 1px solid #eeebe6;
}
.assistant .example > text {
  flex: 1;
}
.assistant .reply-choice {
  background: var(--accent-soft);
  color: var(--accent);
}
.assistant .text-action {
  color: var(--ink-secondary);
  background: transparent;
}
.assistant .text-action[disabled] {
  color: var(--ink-disabled);
}
.turn + .turn {
  margin-top: 19px;
  padding-top: 18px;
  border-top: 1px solid var(--line);
}
.question-row {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  margin-bottom: 13px;
}
.assistant .question {
  display: flex;
  flex-direction: column;
  width: fit-content;
  max-width: 88%;
  min-height: 44px;
  justify-content: center;
  margin: 0;
  padding: 11px 16px;
  border-radius: 19px 19px 5px 19px;
  background: var(--accent-soft);
  color: var(--ink);
  font-size: 14px;
  line-height: 1.6;
  text-align: left;
  overflow-wrap: break-word;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}
.question-actions {
  display: flex;
  align-items: center;
  gap: 2px;
  margin-top: 2px;
  color: var(--ink-muted);
  font-size: 12px;
}
.question-time {
  margin-right: 4px;
  font-variant-numeric: tabular-nums;
}
.assistant .message-action {
  width: 44px;
  min-height: 44px;
  padding: 0;
  color: inherit;
}
.assistant .load-more {
  width: 100%;
}
.history-list .load-more {
  border-top: 1px solid var(--line);
  border-radius: 0;
}
.question-attachment {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 3px;
  color: var(--ink-muted);
  font-size: 12px;
}
.question-photo {
  width: 108px;
  height: 69px;
  margin-bottom: 6px;
  border-radius: 9px;
}
.reply-header {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-bottom: 9px;
  font-size: 13px;
  font-weight: 650;
  color: var(--accent);
}
.history-link {
  margin: -10px -9px -10px auto;
}
.reply-error {
  margin-bottom: 12px;
  line-height: 1.65;
  overflow-wrap: break-word;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
  padding: 8px 10px;
  border-radius: 11px;
  color: var(--destination-ink);
  background: var(--destination-soft);
  font-size: 13px;
}
.reply-stopped {
  color: var(--ink-muted);
  background: var(--surface-subtle);
}
.reply-source {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  margin: 0 0 8px;
  color: var(--ink-muted);
  font-size: 12px;
  line-height: 1.4;
}
.room-matches {
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.assistant .match-card {
  display: flex;
  align-items: center;
  gap: 13px;
  width: 100%;
  min-height: 71px;
  padding: 10px 11px;
  background: #f7f7f5;
  border-radius: 14px;
  text-align: left;
}
.match-floor {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border-radius: 10px;
  background: var(--west);
  color: var(--west-ink);
  font-size: 16px;
  font-weight: 650;
}
.match-floor.east {
  background: var(--east);
  color: var(--east-ink);
}
.match-information {
  flex: 1;
  min-width: 0;
}
.match-code,
.match-purpose {
  display: block;
  overflow-wrap: break-word;
  overflow-wrap: anywhere;
}
.match-code {
  color: var(--ink);
  font-size: 17px;
  font-weight: 690;
  line-height: 1.3;
}
.match-purpose {
  margin-top: 3px;
  color: var(--ink-muted);
  font-size: 14px;
  line-height: 1.45;
}
.reply-actions .text-action {
  padding: 0 9px 0 0;
  color: var(--accent);
  font-size: 14px;
  font-weight: 600;
}
.reply-choices {
  margin-top: 8px;
}
.reply-actions {
  margin-top: 4px;
}
.assistant-footer {
  flex: none;
  padding-top: 6px;
}
.composer {
  padding: 7px 8px 7px 5px;
  border: 1px solid #ded6ca;
  border-radius: 17px;
  background: var(--surface);
  box-shadow: 0 2px 11px #321c1009;
}
.composer-focused {
  border-color: var(--accent);
}
.compose-row,
.compose-foot,
.effort-picker,
.composer-edit,
.photo-attachment,
.sheet-head,
.effort-option,
.sheet-cancel,
.photo-title,
.photo-actions button,
.photo-frame,
.history-link {
  display: flex;
  align-items: center;
}
.compose-row {
  gap: 6px;
}
.composer-field {
  position: relative;
  display: flex;
  align-items: center;
  flex: 1;
  min-width: 0;
  padding: 8px 0;
}
.composer-hint,
.composer-input {
  width: 100%;
  font-size: 16px;
  line-height: 26px;
  text-align: left;
}
.composer-hint {
  position: absolute;
  left: 0;
  top: 0;
  height: 100%;
  display: flex;
  align-items: center;
  color: #625548;
  pointer-events: none;
  white-space: nowrap;
  overflow: hidden;
}
.composer-input {
  display: block;
  background: transparent;
  color: var(--ink);
  margin: 0;
  padding: 0;
}
.compose-row .icon-button {
  align-self: flex-end;
}
.assistant .icon-button {
  width: 42px;
  height: 42px;
  min-height: 42px;
  padding: 0;
  border-radius: 14px;
}
.assistant .send-button {
  background: var(--accent);
  color: white;
  font-weight: 650;
}
.assistant .stop-button {
  width: 53px;
}
.compose-foot {
  justify-content: space-between;
  min-height: 36px;
  color: var(--ink-muted);
  font-size: 12px;
  gap: 5px;
}
.effort-picker {
  min-height: 36px;
  gap: 5px;
  font-weight: 600;
  font-size: 13px;
}
.composer-edit,
.photo-attachment {
  justify-content: space-between;
  margin: 0 0 6px;
  padding: 3px 0 6px 6px;
  border-bottom: 1px solid var(--line);
  font-size: 13px;
  color: var(--ink-muted);
}
.attachment-image {
  width: 72px;
  height: 54px;
  border-radius: 9px;
}
.effort-mask,
.photo-screen {
  position: fixed;
  inset: 0;
  z-index: 90;
  display: flex;
  flex-direction: column;
}
.effort-mask {
  background: #231e1855;
  justify-content: flex-end;
  align-items: center;
}
.effort-sheet,
.photo-screen {
  background: white;
  max-width: var(--content-width);
  width: 100%;
  margin: 0 auto;
  padding: 0 19px calc(15px + env(safe-area-inset-bottom));
}
.effort-sheet {
  border-radius: 24px 24px 0 0;
  padding-top: 12px;
  animation: ip-content-enter var(--motion-enter, 240ms) var(--motion-ease);
}
.sheet-head {
  justify-content: space-between;
  font-size: 19px;
  font-weight: 650;
}
.sheet-head button,
.photo-title button,
.history-link {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 42px;
  height: 42px;
}
.effort-sheet > text,
.photo-copy {
  font-size: 15px;
  color: var(--ink-secondary);
  line-height: 1.7;
  display: block;
  margin: 6px 0 16px;
}
.effort-option,
.sheet-cancel {
  justify-content: center;
  min-height: 49px;
  font-size: 16px;
  font-weight: 600;
  margin-top: 9px;
  width: 100%;
}
.effort-option {
  border-radius: 14px;
  background: var(--surface-raised);
  position: relative;
}
.effort-option.chosen {
  background: var(--accent-soft);
  color: var(--accent);
}
.effort-option .effort-tick {
  position: absolute;
  right: 14px;
  display: flex;
}
.photo-screen {
  padding-top: var(--menu-bottom, 0px);
}
.photo-title {
  position: relative;
  height: 54px;
  flex: none;
  justify-content: center;
  font-size: 18px;
  font-weight: 650;
}
.photo-title button {
  position: absolute;
  left: -12px;
}
.photo-scroll {
  flex: 1;
  height: 0;
  min-height: 0;
}
.photo-stage {
  margin-top: 9px;
  position: relative;
  border-radius: 20px;
  background: linear-gradient(
    104deg,
    #67442d,
    #a48c70 12%,
    #9c9486 13%,
    #a89e8e 70%,
    #877f74
  );
  height: clamp(176px, calc(35vh - var(--menu-bottom, 0px) * 0.35), 310px);
  overflow: hidden;
}
.photo-stage > text {
  color: white;
  font-size: 13px;
  font-weight: 600;
  position: absolute;
  top: 12px;
  left: 16px;
}
.photo-frame {
  position: absolute;
  inset: 20% 11%;
  border-radius: 14px;
  border: 2px solid white;
  justify-content: center;
  background: linear-gradient(110deg, #deccb0, #eee9dc 70%, #d3c9b8);
}
.plaque {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  background: #383631;
  color: white;
  width: 168px;
  height: 86px;
  border-radius: 8px;
  box-shadow:
    0 4px 10px #261c1233,
    inset 0 0 0 4px #383631,
    inset 0 0 0 5px #ffffffe0;
  font-size: 15px;
}
.plaque text {
  font-size: 28px;
  font-weight: 700;
  line-height: 1.35;
}
.plaque-mini {
  width: 96px;
  height: 50px;
  font-size: 10px;
  border-radius: 6px;
  box-shadow:
    inset 0 0 0 3px #383631,
    inset 0 0 0 4px #ffffff99;
}
.plaque-mini text {
  font-size: 16px;
}
.question .plaque-mini {
  margin-bottom: 6px;
}
.photo-heading {
  margin-top: 18px;
  font-weight: 680;
  font-size: 21px;
}
.photo-notice {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  color: var(--position);
  background: #eff6f2;
  padding: 12px 14px;
  line-height: 1.65;
  font-size: 14px;
  border-radius: 14px;
  margin-bottom: 12px;
}
.photo-notice text {
  flex: 1;
}
.photo-actions {
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-top: 10px;
}
.photo-actions button {
  margin: 0;
  justify-content: center;
  gap: 8px;
  border-radius: 14px;
  height: 52px;
  font-weight: 640;
  width: 100%;
  font-size: 16px;
}
.photo-actions .secondary-button {
  color: var(--ink);
  background: var(--surface-raised);
  border: 0;
}
.photo-actions button[disabled] {
  opacity: 0.55;
}
@media (max-width: 355px) {
  .compose-foot {
    font-size: 11px;
  }
  .effort-picker {
    font-size: 12px;
    gap: 3px;
  }
  .welcome-title {
    font-size: 22px;
  }
}
@media (max-height: 720px) {
  .photo-stage {
    height: clamp(122px, calc(100vh - 440px - var(--menu-bottom, 0px)), 204px);
    margin-top: 4px;
  }
  .photo-stage > text {
    top: 7px;
    left: 12px;
  }
  .photo-frame {
    inset: 27px 11% 10px;
  }
  .photo-frame .plaque {
    height: 70px;
    width: 144px;
    font-size: 13px;
  }
  .photo-frame .plaque text {
    font-size: 23px;
  }
  .photo-heading {
    margin-top: 12px;
    font-size: 18px;
  }
  .photo-copy {
    margin: 4px 0 10px;
    font-size: 14px;
    line-height: 1.55;
  }
  .photo-notice {
    padding: 9px 10px;
    line-height: 1.5;
    margin-bottom: 0;
  }
  .welcome {
    padding-top: 0;
  }
  .welcome-heading,
  .door-art {
    min-height: 78px;
    height: 78px;
  }
  .example-head {
    margin-top: 9px;
  }
  .assistant .example {
    min-height: 46px;
  }
  .welcome-caption {
    font-size: 14px;
  }
}
@media (max-height: 610px) {
  .assistant-content {
    padding-top: 0;
  }
  .example-head {
    margin: 7px 0 2px;
  }
  .welcome-heading,
  .door-art {
    height: 68px;
    min-height: 68px;
  }
  .assistant .example {
    min-height: 43px;
  }
}
</style>
