<template>
  <view
    class="reply-copy"
    :class="{ 'no-motion': interactionPreferences.reducedMotion }"
    :aria-busy="pending"
  >
    <view
      v-for="(line, index) in lines"
      :key="index"
      class="reply-line"
      :class="line.kind"
    >
      <text user-select
        ><text
          v-for="(part, i) in line.parts"
          :key="i"
          :class="{ 'room-code': i % 2 === 1 }"
          >{{ part }}</text
        ></text
      ><view
        v-if="writing && index === lines.length - 1"
        class="reply-cursor"
        aria-hidden="true"
      />
    </view>
  </view>
</template>

<script setup>
import { computed } from "vue";
import { replyLines } from "../services/assistantReply.js";
import { interactionPreferences } from "../services/interaction.js";

defineOptions({ options: { virtualHost: true } });
const props = defineProps({
  reply: { type: String, required: true },
  pending: Boolean,
  writing: Boolean,
});
const lines = computed(() => replyLines(props.reply));
</script>

<style scoped>
.reply-copy {
  margin-bottom: 12px;
  font-size: 16px;
  line-height: 1.65;
  overflow-wrap: anywhere;
}
.reply-line {
  white-space: pre-wrap;
}
.room-code {
  white-space: nowrap;
  overflow-wrap: normal;
}
.reply-line + .paragraph {
  margin-top: 12px;
}
.heading {
  font-weight: 650;
}
.reply-line + .heading {
  margin-top: 16px;
}
.bullet,
.step {
  padding-left: 1em;
  text-indent: -1em;
  margin-top: 4px;
}
.step {
  padding-left: 1.5em;
  text-indent: -1.5em;
  margin-top: 8px;
}
.reply-line:first-child {
  margin-top: 0;
}
.reply-cursor {
  display: inline-block;
  width: 5px;
  height: 5px;
  margin-left: 4px;
  border-radius: 50%;
  background: var(--accent);
  vertical-align: 2px;
  animation: cursor-fade 1.8s ease-in-out infinite;
}
@keyframes cursor-fade {
  0%,
  100% {
    opacity: 0.42;
  }
  50% {
    opacity: 0.95;
  }
}
.no-motion .reply-cursor {
  animation: none;
}
@media (prefers-reduced-motion: reduce) {
  .reply-cursor {
    animation: none;
  }
}
</style>
