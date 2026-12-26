<script setup>
import { ref, computed, onMounted, nextTick } from "vue";
import { newId, floorProblem } from "./mapForms.js";
import FloorMapFile from "./FloorMapFile.vue";
import ConnectorFields from "./ConnectorFields.vue";
import { mapChanges } from "./diff.js";
import { endSession } from "./session.js";
import {
  auth,
  user,
  roles,
  roleInfo,
  usernameError,
  passwordError,
  accounts,
} from "./api.js";
const props = defineProps({
  action: Object,
  api: Object,
  current: Object,
  live: Object,
  floor: Number,
  editable: Boolean,
});
const emit = defineEmits(["saved", "close", "refresh", "password"]);
const { type: t, item: r } = props.action;
const { api, current, live, floor: n } = props;
const map = current?.map,
  d = current?.draft;
const f = map?.floors.find((f) => f.building.floor === (t === "floor" ? r.floor : n));
const readOnly = t === "room" && !props.editable;
const titles = {
  create: "新建草稿",
  logout: "退出登录",
  profile: "我的账号",
  newAdmin: "添加管理员",
  publish: "发布地图",
  discard: live ? "放弃草稿" : "重置草稿",
  rollback: "恢复历史地图",
  room: readOnly ? "房间详情" : "编辑房间资料",
  deleteRoom: "删除房间",
  newFloor: "新增楼层",
  floor: "编辑楼层",
  deleteFloor: "删除楼层",
  model: "导入楼层地图",
  newConnector: "添加楼梯或电梯",
  account: "修改权限",
  newAccount: "添加账号",
  password: "修改密码",
};
const labels = {
  logout: "确认退出",
  profile: "修改密码",
  newAdmin: "添加管理员",
  create: "新建草稿",
  publish: "确认发布",
  rollback: "确认恢复",
  discard: live ? "放弃草稿" : "重置草稿",
  deleteRoom: "确认删除",
  deleteFloor: "确认删除",
  newAccount: "添加账号",
  model: "确认导入",
  newConnector: "保存到草稿",
  floor: "保存到草稿",
  newFloor: "保存到草稿",
  password: "修改并重新登录",
};
const heading = titles[t] || (r?.locked || r?.reason ? "设为开放" : "设为封闭");
const destructive = [
  "logout",
  "discard",
  "deleteFloor",
  "deleteRoom",
  "rollback",
].includes(t);
const questions = [
  {
    key: "verified",
    title: "到现场核对过吗？",
    answers: [
      [true, "核对过"],
      [false, "还没有"],
    ],
  },
  {
    key: "purposeUncertain",
    title: "房间用途清楚吗？",
    answers: [
      [false, "清楚"],
      [true, "不清楚"],
    ],
  },
];
const missingPurpose = ref(false);
const tags = ref((r?.tags || []).join("、")),
  error = ref(""),
  conflict = ref(false),
  busy = ref(false),
  dialog = ref();
const nextFloor = (map?.manifest.levels.length || 0) + 1;
const form = ref({
  name: t === "room" && r.name === "用途待核实" ? "" : r?.name || "",
  code: r?.code || "",
  source: r?.source || "",
  area: r?.area ?? "",
  verified: r?.verified || false,
  numbered: r?.numbered ?? true,
  purposeUncertain: !!r?.purposeUncertain,
  purpose: r?.purpose || "",
  label: r?.label || nextFloor + "F",
  navigable: t === "floor" && r.floor === 1 && f ? true : (r?.navigable ?? false),
  defaultStartId: f?.defaultStartId || (f?.startIds.length === 1 ? f.startIds[0] : ""),
  defaultRoomId: f?.rooms.some((a) => a.id === f.defaultRoomId)
    ? f.defaultRoomId
    : f?.rooms.length === 1
      ? f.rooms[0].id
      : "",
  username: r?.username || "",
  role: t === "newAdmin" ? "ADMIN" : r?.role || "VIEWER",
  enabled: r?.enabled ?? true,
  kind: "stairs",
  from: null,
  to: null,
  closed: !(r?.locked || r?.reason),
});
const credentialForm = ["newAccount", "newAdmin", "password"].includes(t);
const accountUnchanged = computed(
  () => t === "account" && form.value.role === r.role && form.value.enabled === r.enabled,
);
const accountAction = computed(() => {
  if (t !== "account") return "";
  if (form.value.enabled !== r.enabled)
    return form.value.enabled ? "确认启用" : "确认停用";
  return "确认修改权限";
});
const floorFile = ref(null);
const publishProblem = computed(() => (t === "publish" ? floorProblem(map) : ""));
const cannotSave = computed(
  () =>
    busy.value ||
    accountUnchanged.value ||
    !!publishProblem.value ||
    (t === "model" && !floorFile.value) ||
    (t === "newConnector" && !(form.value.from && form.value.to)) ||
    (t === "floor" && f && form.value.navigable && !f.rooms.length),
);
const changes = ref([]);
onMounted(async () => {
  dialog.value.showModal();
  if (t === "publish" && live) changes.value = mapChanges(live, current);
  if (t === "rollback") {
    busy.value = true;
    try {
      changes.value = mapChanges(live, await api.version(r.snapshotId));
    } catch (e) {
      conflict.value = true;
      error.value = e.message;
    } finally {
      busy.value = false;
    }
  }
});
async function save() {
  if (cannotSave.value || conflict.value) return;
  if (readOnly) return emit("close");
  const v = form.value;
  const owner = user.value;
  busy.value = true;
  error.value = "";
  let message = "已保存到草稿",
    prefer = "draft";
  try {
    if (credentialForm) {
      if (t === "password" && !v.old?.trim()) throw Error("请输入当前密码。");
      const nameProblem = t !== "password" && usernameError(v.username);
      if (nameProblem) throw Error(nameProblem);
      const password = t === "password" ? v.next : v.password;
      if (!password?.trim())
        throw Error(t === "password" ? "请输入新密码。" : "请输入初始密码。");
      const problem = passwordError(password);
      if (problem) throw Error(problem);
      if (!v.repeat) throw Error("请再次输入密码。");
      if (v.repeat !== password) throw Error("两次输入的密码不一致。");
    }
    switch (t) {
      case "create":
        await api.create(live.map.manifest.building.snapshotId);
        message = "已新建草稿";
        break;
      case "discard":
        await api.discard(d);
        message = live ? "已放弃草稿" : "已重置草稿";
        prefer = "live";
        break;
      case "publish":
        await api.publish(d, v.evidence);
        message = "地图已发布";
        prefer = "live";
        break;
      case "rollback":
        await api.rollback(
          live.map.manifest.building.snapshotId,
          r.snapshotId,
          v.evidence,
        );
        message = "已恢复第 " + r.revision + " 版地图";
        prefer = "live";
        break;
      case "room": {
        const { code, name, numbered, verified, purposeUncertain, source, area } = v;
        await api.room(d, n, r.id, {
          code,
          name: name || (purposeUncertain ? "用途待核实" : code),
          numbered,
          verified,
          purposeUncertain,
          ...(!purposeUncertain ? { purpose: v.purpose } : {}),
          source,
          tags: tags.value
            .split(/[，,、]/)
            .map((s) => s.trim())
            .filter(Boolean),
          ...(area !== "" ? { area } : {}),
        });
        break;
      }
      case "deleteRoom":
        await api.room(d, n, r.id);
        break;
      case "newFloor":
        await api.floor(d, null, { floor: nextFloor, label: v.label });
        break;
      case "floor":
        await api.floor(d, r.floor, {
          label: v.label,
          navigable: f ? v.navigable : undefined,
          defaultStartId: v.defaultStartId || null,
          defaultRoomId: v.defaultRoomId || null,
        });
        break;
      case "deleteFloor":
        await api.floor(d, r.floor);
        break;
      case "model":
        await api.model(d, r.floor, floorFile.value);
        message = r.label + " 地图已导入，请添加房间";
        break;
      case "newConnector": {
        const stop = ({ floor, nodeId }) => ({ floor, nodeId });
        await api.connector(d, null, {
          id: newId(v.kind),
          name: v.name,
          kind: v.kind,
          weight: v.kind === "lift" ? 24 : 18,
          from: stop(v.from),
          to: stop(v.to),
        });
        break;
      }
      case "connector":
      case "passage": {
        const body = { closed: v.closed, reason: v.closed ? v.reason : null };
        if (t === "connector") await api.connector(d, r.id, body);
        else await api.passage(d, r, body);
        break;
      }
      case "logout":
        await auth("logout", {});
        endSession(owner);
        return;
      case "profile":
        emit("password");
        return;
      case "newAdmin":
      case "newAccount":
        await accounts(null, {
          username: v.username,
          password: v.password,
          role: v.role,
        });
        message = "已添加账号";
        prefer = "keep";
        break;
      case "account":
        await accounts(r.username, { enabled: v.enabled, role: v.role });
        message = "权限已更新";
        prefer = "keep";
        break;
      case "password":
        await auth("password", { current: v.old, next: v.next });
        endSession(owner, "密码已修改，请重新登录。");
        return;
      default:
        throw Error("操作暂不可用。");
    }
    emit("saved", { message, prefer });
  } catch (e) {
    conflict.value =
      ["conflict", "draft_exists"].includes(e.code) &&
      !["account", "newAdmin", "newAccount"].includes(t);
    error.value =
      e.code === "conflict" && ["newAdmin", "newAccount"].includes(t)
        ? "账号已存在。"
        : e.message;
    if (t === "model" && ["invalid_request", "restricted_passage"].includes(e.code))
      error.value = "地图中的区域、通道或出入口有误，请让制图人员核对后重新导入。";
    if (t === "newConnector" && e.code === "conflict")
      error.value = "草稿有更新，或这两个出入口已登记。请刷新后核对。";
    nextTick(() =>
      dialog.value?.querySelector(".error")?.scrollIntoView({ block: "nearest" }),
    );
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <dialog ref="dialog" @cancel.prevent="!busy && emit('close')">
    <form :novalidate="credentialForm" @submit.prevent="save">
      <div class="modal-title">
        <h2>{{ heading }}</h2>
        <button type="button" aria-label="关闭" :disabled="busy" @click="emit('close')">
          <Icon name="close" />
        </button>
      </div>
      <SessionWarning />
      <div class="fields">
        <p v-if="t === 'create'">
          从「{{
            live.map.manifest.building.name
          }}」当前使用的地图创建草稿。大家共用这份草稿，管理员发布后访客才能看到修改。<template
            v-if="r"
            >建好后将打开 {{ r.code }}。</template
          >
        </p>
        <p v-if="t === 'discard'">
          {{
            live
              ? "放弃草稿将丢失 " + d.edit + " 次修改，无法恢复。"
              : "重置将清空本楼栋的地图、房间和通道，仅保留楼栋名称及楼层数。此操作无法撤销。"
          }}
        </p>
        <template v-if="t === 'publish' || t === 'rollback'">
          <p v-if="publishProblem" class="error" role="alert">{{ publishProblem }}</p>
          <p v-if="t === 'publish'">
            {{ map.manifest.building.name }} · 第 {{ map.manifest.building.revision }} 版
            · {{ d.edit }} 次修改。开放
            {{ map.manifest.levels.filter((l) => l.navigable).length }} 层，封闭
            {{ map.closedPassages.length }} 段走廊、{{
              map.connections.filter((c) => c.locked).length
            }}
            处楼梯或电梯。已设置的紧急封闭仍然有效。
          </p>
          <p v-else>
            将「{{ live.map.manifest.building.name }}」第
            {{ r.revision }} 版重新发布。当前地图会保留在版本记录中，紧急封闭不变。
          </p>
          <details v-if="changes.length" open>
            <summary>本次改动（{{ changes.length }} 处）</summary>
            <ul class="differences">
              <li v-for="(line, i) in changes" :key="i">{{ line }}</li>
            </ul>
          </details>
          <p v-else-if="live && !busy && !error">地图内容与发布版相同。</p>
          <label
            >修改说明<input
              v-model.trim="form.evidence"
              :placeholder="
                t === 'publish' ? '例如现场核对了二楼门牌' : '例如上次发布的门牌有误'
              "
              maxlength="160"
              required
          /></label>
        </template>
        <template v-if="t === 'room'">
          <fieldset :disabled="readOnly" class="grid room-fields">
            <div class="wide question" role="radiogroup" aria-label="门口有房间号吗？">
              <span>门口有房间号吗？</span>
              <div class="answers">
                <label v-for="value in [true, false]" :key="String(value)">
                  <input
                    type="radio"
                    name="numbered"
                    v-model="form.numbered"
                    :value="value"
                  />
                  {{ value ? "有" : "没有" }}
                </label>
              </div>
            </div>
            <label
              >{{ form.numbered ? "房间号" : "地图简称" }}
              <input
                v-model.trim="form.code"
                :placeholder="form.numbered ? '例如西6102' : '例如西区男厕'"
                maxlength="64"
                required
              />
            </label>
            <label
              >名称<input
                v-model.trim="form.name"
                placeholder="如第一会议室，可留空"
                maxlength="160"
            /></label>
            <label
              >面积（m²）<input
                v-model.number="form.area"
                type="number"
                :placeholder="r?.area ? '请输入面积' : '可留空'"
                min="0.0001"
                step="0.0001"
                :required="!!r?.area"
            /></label>
            <label
              >关键词（选填）<input v-model="tags" placeholder="例如教学、办公"
            /></label>
            <label class="wide"
              >资料来源<input
                v-model.trim="form.source"
                placeholder="例如现场查看、楼层平面图"
                maxlength="255"
                required
            /></label>
            <div v-if="!readOnly" class="wide shortcuts" aria-label="常用资料来源">
              <button
                type="button"
                v-for="s in ['现场查看', '楼层平面图', '消防疏散图']"
                :key="s"
                :aria-pressed="form.source === s"
                @click="form.source = s"
              >
                {{ s }}
              </button>
            </div>
            <div class="wide room-checks">
              <div
                v-for="q in questions"
                :key="q.key"
                class="question"
                role="radiogroup"
                :aria-label="q.title"
              >
                <span>{{ q.title }}</span>
                <div class="answers">
                  <label v-for="[value, label] in q.answers" :key="label">
                    <input
                      type="radio"
                      :name="q.key"
                      :value="value"
                      v-model="form[q.key]"
                      required
                    />
                    {{ label }}
                  </label>
                </div>
              </div>
              <template v-if="form.purposeUncertain === false">
                <label
                  >房间用途
                  <input
                    v-model.trim="form.purpose"
                    placeholder="例如教师开会、学生答辩"
                    maxlength="160"
                    required
                    pattern=".*\S.*"
                    @invalid.prevent="
                      missingPurpose = true;
                      $event.target.focus();
                    "
                    :aria-invalid="missingPurpose && !form.purpose"
                  />
                </label>
                <p v-if="missingPurpose && !form.purpose" role="alert" class="error">
                  请填写房间用途，暂时无法确认可选「不清楚」。
                </p>
                <div v-if="!readOnly" class="shortcuts" aria-label="常见用途">
                  <button
                    type="button"
                    v-for="use in ['上课', '办公', '开会', '存放物品']"
                    :key="use"
                    :aria-pressed="form.purpose === use"
                    @click="form.purpose = use"
                  >
                    {{ use }}
                  </button>
                </div>
              </template>
              <p
                v-else-if="form.purposeUncertain && r?.purpose && !readOnly"
                class="purpose-note"
              >
                保存后会清除原用途“{{ r.purpose }}”，标为待确认。
              </p>
            </div>
            <div class="wide room-location">
              <div>
                <strong>{{ n }} 楼 · {{ r.zoneName }}</strong>
                <p>
                  门外连接点 ·
                  {{ f.nodes.find((a) => a.id === r.anchor)?.name || "未标明" }}
                </p>
              </div>
            </div>
          </fieldset>
        </template>
        <p v-if="t === 'deleteRoom'">
          从 {{ n }}F 删除 {{ r.code }} {{ r.name }}？{{
            r.id === f.defaultRoomId
              ? "发布前请到楼层管理，另选本层的导航目的地。"
              : "发布后将移除该导航目的地。"
          }}
        </p>
        <template v-if="t === 'floor' || t === 'newFloor'">
          <label
            >{{ r?.floor || nextFloor }}F 显示名称<input
              v-model.trim="form.label"
              maxlength="32"
              required
          /></label>
          <template v-if="t === 'floor' && f">
            <p v-if="r.floor === 1">一楼始终开放导航。</p>
            <label v-else class="check"
              ><input type="checkbox" v-model="form.navigable" />开放本层导航</label
            >
            <p v-if="!f.rooms.length">请先在楼层地图上画出房间，再选择导航目的地。</p>
            <p v-else>访客打开本层导航时，会先看到下面的起点和目的地，可以自行更换。</p>
            <label
              >导航起点<select v-model="form.defaultStartId" :required="form.navigable">
                <option value="" disabled>选择起点</option>
                <option
                  v-for="a in f.nodes.filter((a) => f.startIds.includes(a.id))"
                  :key="a.id"
                  :value="a.id"
                >
                  {{ a.name }}
                </option>
              </select></label
            >
            <label
              >导航目的地<select
                :disabled="!f.rooms.length"
                v-model="form.defaultRoomId"
                :required="form.navigable"
              >
                <option value="" disabled>选择房间</option>
                <option v-for="a in f.rooms" :key="a.id" :value="a.id">
                  {{ a.code }} · {{ a.name }}
                </option>
              </select></label
            >
          </template>
          <p v-else>保存后，先导入楼层地图并添加房间，再开放导航。</p>
        </template>
        <p v-if="t === 'deleteFloor'">确定删除还没有地图的 {{ r.label }} 吗？</p>
        <FloorMapFile
          v-if="t === 'model'"
          v-model="floorFile"
          :level="r"
          @update:model-value="error = ''"
        />
        <template v-if="t === 'passage' || t === 'connector'">
          <p>
            {{ r.title || r.name }} ·
            {{
              form.closed ? "地图发布后封闭" : "地图发布后开放，已有的紧急封闭仍然有效"
            }}
          </p>
          <label v-if="form.closed"
            >封闭原因<input
              v-model.trim="form.reason"
              required
              placeholder="访客可见，例如电梯检修"
              maxlength="255"
          /></label>
        </template>
        <ConnectorFields v-if="t === 'newConnector'" v-model="form" :map="map" />
        <p v-if="t === 'logout'">确认退出账号「{{ user.username }}」？</p>
        <dl v-if="t === 'profile'" class="profile">
          <dt>账号</dt>
          <dd>{{ user.username }}</dd>
          <dt>角色</dt>
          <dd>{{ roles[user.role] }}</dd>
          <dt>登录状态</dt>
          <dd>使用中自动续期，长时间未操作需重新登录。</dd>
        </dl>
        <template v-if="['newAccount', 'newAdmin', 'account'].includes(t)">
          <label
            >账号<input
              v-model.trim="form.username"
              :disabled="!!r"
              required
              maxlength="40"
              placeholder="例如 caiji01"
          /></label>
          <label v-if="!r"
            >初始密码<input
              type="password"
              autocomplete="new-password"
              v-model="form.password"
              required
              minlength="12"
              maxlength="72"
              placeholder="至少 12 个字符"
          /></label>
          <label v-if="!r"
            >确认初始密码<input
              type="password"
              autocomplete="new-password"
              required
              maxlength="72"
              v-model="form.repeat"
              placeholder="再次输入初始密码"
          /></label>
          <label
            >角色<select v-model="form.role" :disabled="t === 'newAdmin'">
              <option v-for="(label, key) in roles" :key="key" :value="key">
                {{ label }}
              </option>
            </select></label
          >
          <label v-if="r" class="check"
            ><input type="checkbox" v-model="form.enabled" />允许登录</label
          >
          <p v-if="r && !accountUnchanged" aria-live="polite">
            {{ roles[r.role] }} · {{ r.enabled ? "正常" : "已停用" }} →
            {{ roles[form.role] }} · {{ form.enabled ? "正常" : "已停用" }}。{{
              form.enabled ? "保存后需重新登录。" : "停用后将退出登录。"
            }}
          </p>
        </template>
        <section
          v-if="['profile', 'newAccount', 'newAdmin', 'account'].includes(t)"
          class="permission-scope"
          aria-labelledby="permission-title"
        >
          <h3 id="permission-title">权限范围</h3>
          <dl aria-live="polite">
            <template
              v-for="[name, detail] in roleInfo[t === 'profile' ? user.role : form.role]"
              :key="name"
            >
              <dt>{{ name }}</dt>
              <dd>{{ detail }}</dd>
            </template>
          </dl>
        </section>
        <template v-if="t === 'password'">
          <p>修改后，账号「{{ user.username }}」将在所有设备上退出。</p>
          <label
            >当前密码<input
              v-model="form.old"
              type="password"
              autocomplete="current-password"
              required
          /></label>
          <label
            >新密码<input
              v-model="form.next"
              type="password"
              placeholder="至少 12 个字符"
              autocomplete="new-password"
              required
              minlength="12"
              maxlength="72"
          /></label>
          <label
            >确认新密码<input
              v-model="form.repeat"
              type="password"
              autocomplete="new-password"
              required
          /></label>
        </template>
        <div v-if="error" role="alert" class="error">{{ error }}</div>
      </div>
      <footer>
        <button type="button" :disabled="busy" @click="emit('close')">
          {{ readOnly || t === "profile" ? "关闭" : "取消" }}
        </button>
        <button type="button" class="primary" v-if="conflict" @click="emit('refresh')">
          刷新数据
        </button>
        <button
          v-else-if="!readOnly"
          class="primary"
          :class="{ red: destructive || (t === 'account' && r.enabled && !form.enabled) }"
          :disabled="cannotSave"
        >
          {{
            busy
              ? "正在提交…"
              : t === "room"
                ? "保存到草稿"
                : accountAction ||
                  labels[t] ||
                  (["passage", "connector"].includes(t) ? "保存到草稿" : "保存")
          }}
        </button>
      </footer>
    </form>
  </dialog>
</template>
