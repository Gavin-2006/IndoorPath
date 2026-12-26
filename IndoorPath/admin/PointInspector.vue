<script setup>
import { ref, computed } from "vue";
import { pointKinds } from "./navigationPoints.js";
const props = defineProps({
  point: Object,
  floor: Object,
  zones: Array,
  uses: Array,
  bindings: Array,
  linking: Boolean,
  placing: Boolean,
  binding: String,
});
const emit = defineEmits([
  "inspect",
  "unbind",
  "rebind",
  "close",
  "select",
  "patch",
  "remove",
  "link",
  "add",
  "end-input",
  "focus",
]);
const query = ref("");
const list = computed(() =>
  props.floor.nodes.filter(
    (n) => !n.navigationDisabled && n.name.includes(query.value.trim()),
  ),
);
const linked = computed(() =>
  props.floor.nodes.filter((n) =>
    props.floor.edges.some(
      ([a, b]) =>
        (a === n.id && b === props.point?.id) || (b === n.id && a === props.point?.id),
    ),
  ),
);
</script>
<template>
  <div class="directory-content point-inspector">
    <div class="section-title">
      <h2>导航点</h2>
      <div class="grow"></div>
      <button class="link" @click="emit('add')" :aria-pressed="placing">
        <Icon name="plus" :size="16" />{{ placing ? "取消放置" : "新增导航点" }}
      </button>
      <button
        class="plain"
        :aria-label="point ? '返回导航点列表' : '退出导航点'"
        @click="emit('close')"
      >
        <Icon name="close" />
      </button>
    </div>
    <p v-if="placing" class="point-tip" role="status">
      {{
        binding
          ? "在地图上为「" + binding + "」放置新点，保存后自动绑定。"
          : "点击地图放置新点，将自动连接最近的可用点。"
      }}
    </p>
    <template v-if="point && !placing">
      <div class="point-form">
        <label
          >导航点名称<input
            name="pointName"
            maxlength="160"
            :value="point.name"
            @input="emit('patch', { name: $event.target.value }, 'name')"
            @blur="emit('end-input')"
        /></label>
        <div class="point-pair">
          <label
            >点位类型<select
              :value="point.kind || 'junction'"
              :disabled="!!uses.length"
              @change="emit('patch', { kind: $event.target.value })"
            >
              <option v-for="(label, key) in pointKinds" :key="key" :value="key">
                {{ label }}
              </option>
            </select></label
          >
          <label
            >所在区域<select
              name="pointZone"
              :value="point.zone"
              @change="emit('patch', { zone: $event.target.value })"
            >
              <option v-for="zone in zones" :key="zone.id" :value="zone.id">
                {{ zone.name }}
              </option>
            </select></label
          >
        </div>
        <label class="point-start"
          ><input
            type="checkbox"
            :checked="floor.startIds.includes(point.id)"
            :disabled="!!uses.length"
            @change="emit('patch', { start: $event.target.checked })"
          />可作为导航起点</label
        >
        <div class="point-locate">
          <span>X {{ point.x.toFixed(2) }} · Z {{ point.z.toFixed(2) }}</span
          ><button class="link" @click="emit('focus')">地图定位</button>
        </div>
        <template v-if="bindings.length">
          <strong>绑定的房间和设施 · {{ bindings.length }}</strong>
          <div
            class="point-locate binding"
            v-for="item in bindings"
            :key="item.type + item.id"
          >
            <button class="link" @click="emit('inspect', item)">{{ item.name }}</button>
            <span v-if="item.type === 'secondary'">副门</span>
            <template v-else>
              <button :aria-label="'改绑' + item.name" @click="emit('rebind', item)">
                改绑
              </button>
              <button
                v-if="item.type === 'facility'"
                :aria-label="'解除' + item.name + '的绑定'"
                @click="emit('unbind', item)"
              >
                解除绑定
              </button>
            </template>
          </div>
        </template>
        <div class="point-locate">
          <strong>相连的点 · {{ linked.length }}</strong
          ><button @click="emit('link')" :aria-pressed="linking">
            {{ linking ? "取消连线" : "地图连线" }}
          </button>
        </div>
        <small>{{
          linking
            ? "请在图上点选另一个导航点。"
            : "拖动圆点调整位置，连线表示可通行的路线。"
        }}</small>
        <div v-for="n in linked" :key="n.id" class="point-locate">
          <button class="link" @click="emit('select', n.id)">{{ n.name }}</button
          ><button
            :disabled="n.navigationDisabled"
            :aria-label="'断开与' + n.name + '的连接'"
            @click="emit('link', n.id)"
          >
            断开
          </button>
        </div>
        <p v-if="uses.length" class="point-tip">
          「{{ uses.join("、") }}」正在使用此点。解除所有引用后才能删除或更改类型。
        </p>
        <button class="danger" :disabled="!!uses.length" @click="emit('remove')">
          删除导航点
        </button>
      </div>
    </template>
    <template v-else>
      <label class="search"
        ><Icon name="search" /><input
          type="search"
          v-model="query"
          aria-label="搜索导航点"
          placeholder="搜索导航点"
      /></label>
      <div class="roomlist">
        <button v-for="n in list" :key="n.id" @click="emit('select', n.id)">
          <Icon name="point" :size="16" /><span>{{ n.name }}</span
          ><small>{{ pointKinds[n.kind] || "走廊" }}</small>
        </button>
        <div v-if="!list.length" class="empty">没有匹配的导航点</div>
      </div>
    </template>
  </div>
</template>
<style scoped>
.point-inspector {
  min-height: 0;
  overflow: auto;
}
.point-form {
  display: grid;
  gap: 14px;
  overflow: auto;
  align-content: start;
  padding: 4px 2px 14px;
}
.point-form label {
  display: grid;
  gap: 6px;
  min-width: 0;
  font-size: 13px;
}
.point-form input:not([type="checkbox"]),
.point-form select {
  width: 100%;
  min-width: 0;
}
.point-pair {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}
.point-form .point-start,
.point-locate {
  display: flex;
  align-items: center;
  gap: 8px;
}
.point-form .point-start {
  flex-direction: row;
  align-items: center;
}
.point-form .danger {
  color: #a13218;
}
.point-locate {
  justify-content: space-between;
  font-size: 13px;
  overflow-wrap: anywhere;
}
.binding {
  margin-top: -8px;
}
.binding .link {
  margin-right: auto;
  text-align: left;
}
.binding button:not(.link) {
  flex: none;
}
.point-tip,
small {
  color: var(--sub);
  font-size: 13px;
  line-height: 1.6;
  margin: 0;
}
.point-tip {
  background: #f7f5ee;
  padding: 9px;
  border-radius: 8px;
}
.point-form button {
  font-size: 13px;
  min-height: 32px;
  padding: 4px 8px;
}
.point-inspector h2 {
  font-size: 16px;
  margin: 0;
}
</style>
