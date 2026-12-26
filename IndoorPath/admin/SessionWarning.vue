<script setup>
import { sessionWarning } from "./session.js";
</script>

<template>
  <div v-if="sessionWarning" role="status" class="session-warning">
    <Icon name="info" />{{ sessionWarning }}
  </div>
</template>

<style scoped>
.session-warning {
  flex: none;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 20px;
  background: #fff5e8;
  color: #864520;
  line-height: 1.5;
}
.workspace:has(dialog[open]) .work > .session-warning {
  display: none;
}
</style>
