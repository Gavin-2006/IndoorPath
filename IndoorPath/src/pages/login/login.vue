<template>
  <view ref="form" class="access-page" :style="motionStyle">
    <view class="brand-line">
      <image class="brand" src="/static/guide/mark.svg" mode="aspectFit" />
      <text class="wordmark">知楼</text>
      <text class="building">{{ building.name }}</text>
    </view>
    <view class="access-content">
      <image
        class="campus"
        src="/static/guide/campus.svg"
        mode="aspectFit"
        aria-hidden="true"
      />
      <view class="page-title" role="heading" aria-level="1">
        {{
          changing
            ? afterReset
              ? "密码已重置，请修改密码"
              : "首次登录，请修改密码"
            : "校内登录"
        }}
      </view>
      <view v-if="changing" class="access-note">
        请在 5 分钟内改密。新密码至少 12 个字符，不能与账号相同。
      </view>
      <view v-if="loginNotice && !changing" class="login-notice" role="alert">
        {{ loginNotice }}
      </view>
      <view v-if="!changing" class="field">
        <text>学号或工号</text>
        <view class="input-line" :class="{ invalid: issues.number }">
          <GuideIcon name="person" color="#69665f" />
          <input
            v-model="number"
            class="visitor-field"
            aria-label="学号或工号"
            :aria-invalid="!!issues.number"
            :focus="focus === 'number'"
            @blur="blur('number')"
            @input="edit('number')"
            :disabled="busy"
            :maxlength="32"
            placeholder="请输入学号或工号"
            :cursor-spacing="24"
            confirm-type="next"
            @confirm="focus = 'password'"
          />
        </view>
        <view v-if="issues.number" role="alert" class="field-hint"
          ><GuideIcon name="info" :size="15" color="#a33822" />{{ issues.number }}</view
        >
      </view>
      <view :key="changing ? 'new' : 'current'" class="field">
        <text>{{ changing ? "新密码" : "密码" }}</text>
        <view class="input-line" :class="{ invalid: issues.password }">
          <GuideIcon name="lock" color="#69665f" />
          <input
            v-model="password"
            class="visitor-field"
            :aria-label="changing ? '新密码' : '密码'"
            :disabled="busy"
            :password="!visible"
            :maxlength="72"
            :aria-invalid="!!issues.password"
            :focus="focus === 'password'"
            :placeholder="changing ? '请输入新密码' : '请输入密码'"
            :cursor-spacing="100"
            confirm-type="next"
            @input="edit('password')"
            @blur="blur('password')"
            @confirm="focus = changing ? 'confirmation' : 'captcha'"
          />
          <button
            class="toggle"
            :aria-label="visible ? '隐藏密码' : '显示密码'"
            :aria-pressed="visible"
            @click="visible = !visible"
          >
            <GuideIcon :name="visible ? 'eyeOff' : 'eye'" color="#69665f" />
          </button>
        </view>
        <view v-if="issues.password" role="alert" class="field-hint"
          ><GuideIcon name="info" :size="15" color="#a33822" />{{ issues.password }}</view
        >
      </view>
      <view v-if="changing" class="field">
        <text>确认新密码</text>
        <view class="input-line" :class="{ invalid: issues.confirmation }">
          <GuideIcon name="lock" color="#69665f" />
          <input
            v-model="confirmation"
            class="visitor-field"
            aria-label="确认新密码"
            :disabled="busy"
            :password="!visible"
            :maxlength="72"
            :aria-invalid="!!issues.confirmation"
            :focus="focus === 'confirmation'"
            placeholder="请再次输入新密码"
            :cursor-spacing="100"
            confirm-type="done"
            @input="edit('confirmation')"
            @blur="blur('confirmation')"
            @confirm="submit"
          />
        </view>
        <view v-if="issues.confirmation" role="alert" class="field-hint"
          ><GuideIcon name="info" :size="15" color="#a33822" />{{
            issues.confirmation
          }}</view
        >
      </view>
      <view v-else class="field">
        <text>图形验证码</text>
        <view class="captcha-row">
          <view class="input-line" :class="{ invalid: captcha.message }">
            <GuideIcon name="shield" :size="19" color="#69665f" />
            <input
              class="visitor-field"
              v-model="captcha.value"
              :key="captcha.image ? 'ready' : 'empty'"
              aria-label="图形验证码"
              :aria-invalid="!!captcha.message"
              :disabled="busy || !captcha.image"
              :type="captchaKeyboard"
              inputmode="numeric"
              :maxlength="4"
              placeholder="输入 4 位数字"
              :focus="focus === 'captcha'"
              :cursor-spacing="92"
              confirm-type="done"
              @focus="verification.checkExpiry()"
              @input="editCaptcha"
              @blur="blur('captcha')"
              @confirm="submit"
            />
          </view>
          <button
            class="captcha-picture"
            :disabled="busy || captcha.loading"
            :aria-label="captcha.image ? '换一张验证码' : '重新加载验证码'"
            @click="verification.refresh()"
          >
            <image
              v-if="captcha.image"
              :src="captcha.image"
              mode="scaleToFill"
              class="captcha-image"
              aria-label="图形验证码"
              @error="verification.imageFailed()"
            />
            <text v-else>{{ captcha.loading ? "加载中…" : "点击重试" }}</text>
            <GuideIcon v-if="!captcha.loading" name="reset" :size="17" color="#296354" />
          </button>
        </view>
        <view v-if="captcha.message" class="field-hint captcha-hint" role="alert"
          ><GuideIcon name="info" :size="15" color="#a33822" />{{ captcha.message }}</view
        >
      </view>
      <view v-if="error" class="error" role="alert"
        ><GuideIcon name="info" color="#a33822" :size="17" />{{ error }}</view
      >
      <button class="primary-button sign-in" :disabled="busy" @click="submit">
        {{
          busy
            ? changing
              ? "正在修改…"
              : "正在登录…"
            : changing
              ? "确认修改并登录"
              : "登录"
        }}
      </button>
      <button v-if="changing" class="back" :disabled="busy" @click="backToLogin">
        返回登录
      </button>
      <button v-else class="secondary-button guest" :disabled="busy" @click="guest">
        访客模式<GuideIcon name="arrow" :size="17" color="#ac4328" />
      </button>
    </view>
  </view>
</template>
<script setup>
import { computed, ref, onBeforeUnmount } from "vue";
import { onShow } from "@dcloudio/uni-app";
import GuideIcon from "../../components/GuideIcon.vue";
import { building } from "../../data/building.js";
import { useInteraction } from "../../services/interaction.js";
import { createLoginCaptcha } from "../../services/loginCaptcha.js";
import {
  enterAsGuest,
  enterAsMember,
  hasAccess,
  loginNotice,
  requestCampusAccess,
  requestCampusCaptcha,
} from "../../services/account.js";
import { MAP_PAGE } from "../../services/mainPages.js";

const { motionStyle } = useInteraction();
const form = ref(null);
const number = ref(""),
  password = ref(""),
  confirmation = ref("");
const visible = ref(false),
  focus = ref(""),
  issues = ref({});
const verification = createLoginCaptcha(requestCampusCaptcha);
const captcha = verification.state;
let captchaKeyboard = "text";
// #ifdef MP-WEIXIN
captchaKeyboard = "number";
// #endif
const challenge = ref(""),
  error = ref(""),
  busy = ref(false);
const changing = computed(() => !!challenge.value);
const afterReset = ref(false);
let disposed = false;

onShow(() => {
  if (hasAccess.value) return uni.reLaunch({ url: MAP_PAGE });
  if (changing.value || busy.value || captcha.loading) return;
  if (!captcha.image) void verification.refresh();
  else verification.checkExpiry();
});
onBeforeUnmount(() => {
  disposed = true;
  resetForm();
});

function resetForm() {
  verification.clear();
  afterReset.value = false;
  challenge.value = password.value = confirmation.value = error.value = "";
  visible.value = false;
  focus.value = "";
  issues.value = {};
}
function backToLogin() {
  resetForm();
  void verification.refresh();
}
function invalid(field, message) {
  issues.value[field] = message;
  focus.value = field;
}
function blur(field) {
  if (focus.value === field) focus.value = "";
}
function edit(field) {
  issues.value[field] = "";
  error.value = "";
}
function editCaptcha() {
  captcha.message = error.value = "";
}

function guest() {
  if (busy.value || changing.value) return;
  resetForm();
  enterAsGuest();
}

async function submit() {
  if (busy.value) return;
  loginNotice.value = "";
  // #ifdef H5
  // A password manager, paste or quick submit can precede uni-h5's model update.
  const fields = form.value?.$el?.querySelectorAll("input");
  if (fields?.length >= 2) {
    if (changing.value) {
      password.value = fields[0].value;
      confirmation.value = fields[1].value;
    } else {
      number.value = fields[0].value;
      password.value = fields[1].value;
      captcha.value = fields[2]?.value ?? "";
    }
  }
  // #endif
  error.value = "";
  const id = number.value.trim();
  if (!id) return invalid("number", "请输入学号或工号。");
  if (!/^[a-zA-Z0-9_-]{6,32}$/.test(id))
    return invalid(
      "number",
      "请输入 6 至 32 位学号或工号，只能包含字母、数字、下划线和短横线。",
    );
  if (!password.value.trim())
    return invalid("password", changing.value ? "请输入新密码。" : "请输入密码。");
  if (changing.value) {
    if (
      [...password.value].length < 12 ||
      password.value.toUpperCase() === id.toUpperCase()
    ) {
      return invalid("password", "请设置至少 12 个字符的新密码，不能与账号相同。");
    }
    if (!confirmation.value) return invalid("confirmation", "请再次输入新密码。");
    if (password.value !== confirmation.value) {
      return invalid("confirmation", "两次输入的新密码不一致，请重新确认。");
    }
  }
  const proof = changing.value ? null : verification.credentials();
  if (!changing.value && !proof) {
    focus.value = "captcha";
    return;
  }
  busy.value = true;
  try {
    const result = await requestCampusAccess(id, password.value, challenge.value, proof);
    if (disposed) return;
    resetForm();
    uni.hideKeyboard?.();
    if (result.mustChangePassword && result.challenge) {
      afterReset.value = !!result.afterReset;
      challenge.value = result.challenge;
    } else enterAsMember(id, result);
  } catch (err) {
    if (disposed) return;
    if (err.expired) backToLogin();
    else if (!changing.value && verification.retry(err)) return;
    else if (err.code === "password_rule") return invalid("password", err.message);
    error.value = err.message;
  } finally {
    busy.value = false;
  }
}
</script>
<style scoped>
.access-page {
  background: var(--canvas);
  max-width: var(--content-width);
  min-height: 100vh;
  min-height: 100dvh;
  margin: 0 auto;
  padding: max(20px, env(safe-area-inset-top)) 26px
    calc(28px + env(safe-area-inset-bottom));
  display: flex;
  flex-direction: column;
}
.brand-line,
.input-line,
.toggle,
.guest {
  display: flex;
  align-items: center;
}
.brand-line {
  gap: 9px;
  min-height: 40px;
}
.brand {
  width: 31px;
  height: 31px;
}
.wordmark {
  font:
    700 23px "Songti SC",
    SimSun,
    serif;
}
.building {
  border-left: 1px solid #dedbd5;
  padding-left: 14px;
  margin-left: 5px;
  color: var(--ink-secondary);
  font-size: 15px;
  font-weight: 550;
}
.access-content {
  margin: auto 0;
  padding: 12px 0 2vh;
  animation: ip-content-enter var(--motion-enter) var(--motion-ease) both;
}
.campus {
  width: 100%;
  height: clamp(76px, 13vh, 136px);
  margin: 0 0 14px;
  display: block;
}
.page-title {
  font-size: clamp(22px, 7vw, 27px);
  font-weight: 700;
  margin-bottom: 18px;
}
.access-note {
  margin-top: -12px;
  color: var(--ink-muted);
  font-size: 14px;
  line-height: 1.6;
  margin-bottom: 18px;
}
.login-notice {
  margin: -6px 0 12px;
  padding: 10px 12px;
  color: var(--accent);
  background: var(--accent-soft);
  border-radius: var(--radius-control);
  font-size: 14px;
  line-height: 1.5;
}
.field {
  margin-top: 14px;
  font-weight: 500;
  font-size: 14px;
}
.input-line {
  height: 52px;
  border-radius: var(--radius-control);
  padding: 0 14px;
  gap: 11px;
  margin-top: 7px;
  background: var(--surface-subtle);
  border: 1px solid var(--line);
  font-weight: 400;
}
.input-line:focus-within {
  border-color: var(--accent);
  background: white;
}
.toggle {
  width: 44px;
  height: 44px;
  justify-content: center;
  margin-right: -10px;
}
.input-line.invalid {
  border-color: #b33620;
  background: #fffaf8;
}
.field-hint,
.error {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  color: #a33822;
  margin-top: 6px;
  font-size: 13px;
  font-weight: 400;
  line-height: 20px;
}
.field-hint :deep(.guide-icon),
.error :deep(.guide-icon) {
  margin-top: 2px;
}
.captcha-row,
.access-page .captcha-picture {
  display: flex;
  align-items: center;
}
.captcha-row {
  gap: 10px;
  margin-top: 7px;
}
.captcha-row .input-line {
  flex: 1;
  min-width: 0;
  margin-top: 0;
}
.access-page .captcha-picture {
  flex: none;
  width: 144px;
  height: 52px;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  justify-content: center;
  overflow: hidden;
  color: #296354;
  background: #fff;
}
.captcha-image {
  width: 110px;
  height: 100%;
  flex: none;
}
.captcha-picture :deep(.guide-icon) {
  margin: 0 8px;
}
.error {
  background: var(--danger-soft);
  padding: 10px 12px;
  border-radius: var(--radius-control);
  color: var(--danger-ink);
  font-size: 14px;
  margin-top: 12px;
}
.access-page .sign-in,
.access-page .guest {
  min-height: 50px;
  font-size: 16px;
  border-radius: var(--radius-control);
  gap: 6px;
}
.access-page .sign-in {
  margin-top: 22px;
  background: var(--accent);
  color: var(--surface);
}
.access-page .guest {
  margin-top: 12px;
  color: var(--accent);
  border: 1px solid var(--line);
}
.access-page .back {
  min-height: 46px;
  width: 100%;
  color: var(--accent);
  margin-top: 10px;
}
@media (max-width: 375px) {
  .access-page {
    padding-left: 18px;
    padding-right: 18px;
  }
  .captcha-row {
    gap: 8px;
  }
  .captcha-row .input-line {
    padding: 0 9px;
    gap: 7px;
  }
  .access-page .captcha-picture {
    width: 127px;
  }
  .captcha-image {
    width: 94px;
  }
}
@media (max-height: 765px) {
  .access-page {
    padding-top: 10px;
  }
  .access-content {
    padding: 8px 0;
  }
  .campus {
    height: 10vh;
    margin-bottom: 8px;
  }
  .field,
  .access-page .sign-in {
    margin-top: 14px;
  }
  .access-note {
    margin-bottom: 12px;
  }
}
@media (max-height: 675px) {
  .campus {
    display: none;
  }
  .access-content {
    padding-top: 16px;
  }
  .access-page {
    padding-bottom: 15px;
  }
}
/* #ifdef MP-WEIXIN */
.access-page {
  padding-top: var(--menu-bottom);
}
/* #endif */
</style>
