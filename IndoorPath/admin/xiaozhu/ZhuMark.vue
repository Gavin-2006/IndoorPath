<template>
  <svg
    :width="size"
    :height="size"
    viewBox="0 0 48 48"
    aria-hidden="true"
    class="xz-mark"
    :class="{ thinking }"
  >
    <path class="base" d="m3 27 18 8.4L39 27v6.4L21 42 3 33.4Z" fill="#e59c79" />
    <path class="middle" d="m3 17 18 8.4L39 17v6.4L21 32 3 23.4Z" fill="#d76339" />
    <path d="M3 13.5 21 5l8.8 4.2c-5.1 1.7-5.1 6.5 0 8L21 21.6Z" fill="#b54121" />
    <path
      class="star"
      d="M36.4 1.5c1 0 1.3 4 3.1 6.9 1.5 2.3 7.7 3.3 7.7 4.6 0 1.4-5.7 1.9-7.7 4.8-1.9 2.8-2 6.8-3.1 6.8-1.4 0-1.9-4.5-3.7-7-1.8-2.4-7.4-3.3-7.4-4.6s5.6-2.1 7.4-4.6c2-2.7 2.2-6.9 3.7-6.9Z"
      stroke="#fffdfa"
      stroke-width="2"
      fill="#b03c1e"
      paint-order="stroke"
    />
  </svg>
</template>
<script setup>
defineProps({ size: { type: Number, default: 32 }, thinking: Boolean });
</script>
<style scoped>
.xz-mark {
  flex: none;
  overflow: visible;
}
@media (prefers-reduced-motion: no-preference) {
  .thinking .star {
    transform-origin: 36px 13px;
    animation: turn 1.65s cubic-bezier(0.4, 0, 0.16, 1) infinite;
  }
  .thinking .base,
  .thinking .middle {
    animation: float 1.65s ease-in-out infinite;
  }
  .thinking .middle {
    animation-delay: 110ms;
  }
  @keyframes turn {
    0% {
      transform: rotate(0);
    }
    45% {
      transform: rotate(90deg) scale(0.76);
    }
    100% {
      transform: rotate(180deg);
    }
  }
  @keyframes float {
    0%,
    100% {
      transform: translateY(0);
    }
    50% {
      transform: translateY(3px);
    }
  }
}
</style>
