<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import Plan from "./Plan.vue";
import * as first from "../src/data/floors/floor1.js";
import * as second from "../src/data/floors/floor2.js";
import { auth, loginMessage, passwordError, usernameError, user } from "./api.js";
import { createLoginCaptcha } from "../src/services/loginCaptcha.js";
import mark from "../src/static/guide/mark.svg";

const mode = ref("loading"),
  busy = ref(false),
  error = ref("");
const username = ref(""),
  password = ref(""),
  repeat = ref(""),
  code = ref("");
const picker = ref(null);
const visible = ref(false),
  capsLock = ref(false);
const codeError = ref("");
const form = ref(null);
const issues = reactive({});
const verification = createLoginCaptcha(() => auth("captcha"));
const captcha = verification.state;
watch(mode, (next) => {
  if (["setup", "login"].includes(next) && !user.value) void verification.refresh();
});
onBeforeUnmount(verification.clear);
const property = /^indoorpath\.admin\.setup-code\s*=\s*(.*)$/;
const setupCode = computed(() => code.value.trim().replace(property, "$1").trim());

function checkCode() {
  const size = setupCode.value.length;
  if (!size) return "请输入初始化码，或从文件读取。";
  if (size < 32) return `只读到 ${size} 个字符，至少需要 32 个。请粘贴完整的初始化码。`;
  if (size > 128) return "初始化码最多 128 个字符。";
  return "";
}

async function readSetupFile(event) {
  const file = event.target.files?.[0];
  event.target.value = "";
  if (!file || busy.value) return;
  code.value = "";
  codeError.value = "";
  busy.value = true;
  try {
    if (file.name !== "admin-setup.properties" || file.size > 4096) {
      codeError.value = "请选择安装人员提供的管理员开通文件。";
      return;
    }
    const match = (await file.text()).trim().match(property);
    if (!match) {
      codeError.value = "文件中找不到初始化码。";
      return;
    }
    code.value = match[1];
    codeError.value = checkCode();
  } catch {
    codeError.value = "文件读取失败，请直接粘贴初始化码。";
  } finally {
    busy.value = false;
  }
}
async function boot() {
  error.value = "";
  mode.value = "loading";
  try {
    const status = await auth("status");
    if (status.needsSetup) mode.value = "setup";
    else {
      user.value = await auth("me");
      mode.value = "login";
    }
  } catch (e) {
    mode.value = "error";
    error.value = e.message;
  }
}
onMounted(() => {
  if (loginMessage.value) mode.value = "login";
  else void boot();
});
function invalid(field, message) {
  issues[field] = message;
  form.value.elements.namedItem(field).focus();
}
async function enter() {
  if (busy.value) return;
  loginMessage.value = "";
  const setup = mode.value === "setup";
  error.value = "";
  if (setup) {
    codeError.value = checkCode();
    if (codeError.value) return form.value.elements.namedItem("setup-code").focus();
  }
  const nameProblem = usernameError(username.value);
  if (nameProblem) return invalid("username", nameProblem);
  if (!password.value.trim()) return invalid("password", "请输入密码。");
  if (setup) {
    const problem = passwordError(password.value);
    if (problem) return invalid("password", problem);
    if (!repeat.value) return invalid("repeat", "请再次输入密码。");
    if (password.value !== repeat.value)
      return invalid("repeat", "两次输入的密码不一致。");
  }
  const proof = verification.credentials();
  if (!proof) return form.value.elements.namedItem("captcha").focus();
  busy.value = true;
  try {
    user.value = await auth(mode.value, {
      username: username.value,
      password: password.value,
      ...proof,
      ...(setup ? { code: setupCode.value } : {}),
    });
  } catch (e) {
    if (verification.retry(e)) {
      form.value?.elements.namedItem("captcha").focus();
      return;
    }
    if (setup && e.code === "setup_code") {
      codeError.value = "初始化码不正确，请向安装人员确认最新的开通文件或初始化码。";
      return;
    }
    error.value = e.message;
    if (setup && e.code === "conflict") {
      await boot();
      if (mode.value === "login")
        loginMessage.value = "管理员已开通，请使用已有账号登录。";
    }
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <main class="entry">
    <section class="art dots">
      <div class="wordmark"><img :src="mark" alt="" />知楼 <span>楼宇地图管理</span></div>
      <div class="stack" aria-hidden="true">
        <Plan :floor="first" decoration /><Plan :floor="second" decoration />
      </div>
      <div class="art-note"><Icon name="layers" />双理楼 <span>1F — 8F</span></div>
    </section>
    <section class="credentials">
      <form
        ref="form"
        novalidate
        @submit.prevent="enter"
        @input="error = ''"
        v-if="['login', 'setup'].includes(mode)"
      >
        <h1>{{ mode === "setup" ? "设置首位管理员" : "登录管理后台" }}</h1>
        <div v-if="loginMessage" class="login-notice" role="alert">
          <Icon name="info" />{{ loginMessage }}
        </div>
        <p v-if="mode === 'setup'">
          首次使用，请向安装人员索取初始化码或管理员开通文件。
        </p>
        <div v-if="mode === 'setup'" class="setup-code">
          <div class="setup-heading">
            <label for="setup-code">初始化码</label>
            <button type="button" class="link" :disabled="busy" @click="picker.click()">
              从文件读取
            </button>
          </div>
          <input
            ref="picker"
            type="file"
            accept=".properties"
            hidden
            @change="readSetupFile"
          />
          <input
            id="setup-code"
            name="setup-code"
            v-model="code"
            autocomplete="off"
            type="password"
            placeholder="粘贴初始化码"
            aria-required="true"
            :readonly="busy"
            :aria-invalid="!!codeError"
            aria-describedby="code-hint"
            @input="codeError = ''"
          />
          <small v-if="codeError" id="code-hint" role="alert" class="code-error">{{
            codeError
          }}</small>
          <small v-else id="code-hint" aria-live="polite">{{
            setupCode
              ? `已输入 ${setupCode.length} 个字符`
              : "选择文件后会自动填写，文件不会上传。"
          }}</small>
        </div>
        <div class="login-field">
          <label for="login-username">账号</label>
          <input
            id="login-username"
            name="username"
            v-model.trim="username"
            aria-required="true"
            :readonly="busy"
            :aria-invalid="!!issues.username"
            :aria-describedby="issues.username ? 'username-error' : undefined"
            @input="issues.username = ''"
            autocomplete="username"
            :placeholder="mode === 'setup' ? '小写字母开头，3 至 40 位' : '输入账号'"
            maxlength="40"
          />
          <small
            v-if="issues.username"
            id="username-error"
            class="field-hint"
            role="alert"
            ><Icon name="info" :size="15" />{{ issues.username }}</small
          >
        </div>
        <div class="login-field">
          <label for="login-password">密码</label>
          <div class="password-input">
            <input
              id="login-password"
              name="password"
              v-model="password"
              :readonly="busy"
              :aria-invalid="!!issues.password"
              :aria-describedby="issues.password ? 'password-error' : undefined"
              @input="issues.password = ''"
              @keydown="capsLock = $event.getModifierState('CapsLock')"
              @keyup="capsLock = $event.getModifierState('CapsLock')"
              @blur="capsLock = false"
              :type="visible ? 'text' : 'password'"
              :autocomplete="mode === 'setup' ? 'new-password' : 'current-password'"
              maxlength="72"
              :placeholder="mode === 'setup' ? '至少 12 个字符' : '输入密码'"
              aria-required="true"
            />
            <button
              class="link"
              type="button"
              :aria-label="visible ? '隐藏密码' : '显示密码'"
              :aria-pressed="visible"
              @click="visible = !visible"
            >
              {{ visible ? "隐藏" : "显示" }}
            </button>
          </div>
          <small
            v-if="issues.password"
            id="password-error"
            class="field-hint"
            role="alert"
            ><Icon name="info" :size="15" />{{ issues.password }}</small
          >
          <small v-else-if="capsLock" role="status">大写锁定已开启</small>
        </div>
        <div v-if="mode === 'setup'" class="login-field">
          <label for="login-repeat">确认密码</label>
          <input
            id="login-repeat"
            name="repeat"
            type="password"
            v-model="repeat"
            :readonly="busy"
            aria-required="true"
            :aria-invalid="!!issues.repeat"
            :aria-describedby="issues.repeat ? 'repeat-error' : undefined"
            @input="issues.repeat = ''"
            autocomplete="new-password"
            placeholder="再输入一次密码"
          />
          <small v-if="issues.repeat" id="repeat-error" class="field-hint" role="alert"
            ><Icon name="info" :size="15" />{{ issues.repeat }}</small
          >
        </div>
        <div class="login-field">
          <label for="login-captcha">图形验证码</label>
          <div class="captcha-row">
            <input
              id="login-captcha"
              name="captcha"
              v-model="captcha.value"
              :readonly="busy || !captcha.image"
              aria-required="true"
              :aria-invalid="!!captcha.message"
              :aria-describedby="captcha.message ? 'captcha-error' : undefined"
              autocomplete="off"
              inputmode="numeric"
              maxlength="4"
              placeholder="输入 4 位数字"
              @focus="verification.checkExpiry()"
              @input="captcha.message = ''"
            />
            <button
              type="button"
              class="captcha-picture"
              :disabled="busy || captcha.loading"
              :aria-label="captcha.image ? '换一张验证码' : '重新加载验证码'"
              @click="verification.refresh()"
            >
              <img
                v-if="captcha.image"
                :src="captcha.image"
                alt="图形验证码"
                @error="verification.imageFailed()"
              />
              <span v-else>{{ captcha.loading ? "加载中…" : "点击重试" }}</span>
              <Icon v-if="!captcha.loading" name="reset" :size="17" />
            </button>
          </div>
          <small v-if="captcha.message" id="captcha-error" role="alert" class="field-hint"
            ><Icon name="info" :size="15" />{{ captcha.message }}</small
          >
        </div>
        <div v-if="error" class="error login-error" role="alert">
          <Icon name="info" />{{ error }}
        </div>
        <button class="primary" type="submit" :disabled="busy">
          {{ busy ? "请稍候…" : mode === "setup" ? "创建账号并登录" : "登录"
          }}<Icon name="arrow" />
        </button>
      </form>
      <div v-else-if="mode === 'error'" class="empty">
        {{ error }}<button @click="boot">重新连接</button>
      </div>
      <div v-else class="empty">正在连接…</div>
    </section>
  </main>
</template>
<style scoped>
.entry {
  display: grid;
  grid-template-columns: 55% minmax(0, 1fr);
  min-height: 100dvh;
  background: white;
}
.art {
  position: relative;
  display: grid;
  place-items: center;
  background-color: #f6f4ef;
  border-right: 1px solid var(--line);
}
.wordmark {
  position: absolute;
  top: 40px;
  left: 7%;
}
.art-note {
  position: absolute;
  left: 7%;
  bottom: 5%;
  display: flex;
  gap: 10px;
  color: #6e6962;
  align-items: center;
  font-size: 14px;
}
.art-note span {
  color: #89847c;
  font: 12px monospace;
}
.stack {
  width: 90%;
  height: 68%;
  position: relative;
}
.stack .plan {
  position: absolute;
  height: 76%;
  overflow: visible;
  top: 24%;
}
.stack .plan + .plan {
  top: 0;
}
.credentials,
form,
.setup-code {
  min-width: 0;
  grid-template-columns: minmax(0, 1fr);
}
.credentials {
  display: grid;
  place-items: center;
  padding: 56px 28px;
}
.login-notice {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: -10px;
  padding: 10px 12px;
  color: #864520;
  background: #fff5e8;
  border-radius: 8px;
  line-height: 1.5;
}
form {
  width: min(100%, 356px);
  display: grid;
  gap: 20px;
}
h1 {
  font-size: 28px;
  margin: 0 0 10px;
  letter-spacing: 0.02em;
}
p {
  margin: -12px 0 5px;
  color: var(--muted);
}
input,
.primary {
  height: 46px;
}
.primary {
  margin-top: 6px;
}
.login-field {
  display: grid;
  gap: 7px;
  min-width: 0;
}
input[aria-invalid="true"] {
  border-color: #b33620;
  background: #fffaf8;
}
.field-hint,
.login-error {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  color: #a33822;
  font-weight: 400;
  font-size: 13px;
  line-height: 20px;
}
.field-hint .icon {
  margin-top: 2px;
}
.login-error {
  background: #fff2ec;
  border-radius: 8px;
  padding: 10px 12px;
  margin: -4px 0 -8px;
  font-size: 14px;
}
.captcha-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 144px;
  gap: 10px;
}
.captcha-picture {
  height: 46px;
  padding: 0;
  gap: 0;
  overflow: hidden;
  color: var(--green);
}
.captcha-picture img {
  width: 110px;
  height: 100%;
}
.captcha-picture .icon {
  margin: 0 8px;
}
.password-input {
  position: relative;
}
.password-input input {
  padding-right: 62px;
}
.password-input button {
  position: absolute;
  right: 6px;
  top: 50%;
  transform: translateY(-50%);
  padding-inline: 8px;
}
.setup-code {
  display: grid;
  gap: 6px;
}
.setup-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.code-error {
  color: #b33620;
}
@media (max-width: 780px) {
  .entry {
    display: block;
  }
  .art {
    height: 80px;
    background: white;
    border: none;
  }
  .wordmark {
    left: 24px;
    top: 30px;
  }
  .stack,
  .art-note {
    display: none;
  }
  .credentials {
    padding: 48px 24px;
  }
}
@media (max-width: 355px), (min-width: 781px) and (max-width: 820px) {
  .captcha-row {
    grid-template-columns: minmax(0, 1fr) 127px;
    gap: 8px;
  }
  .captcha-picture img {
    width: 94px;
  }
  #login-captcha {
    padding-inline: 8px;
  }
}
</style>
