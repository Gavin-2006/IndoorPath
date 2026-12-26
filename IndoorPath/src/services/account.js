import { computed, ref } from "vue";
import { idleTimeout } from "./activity.js";
import { createGuestConversation } from "./assistantHistory.js";
import { favoriteRooms } from "./favoriteRooms.js";
import { refreshInteractionPreferences } from "./interaction.js";
import { serviceUrl } from "./indoorApi.js";
import { MAP_PAGE } from "./mainPages.js";
import {
  deviceStorage,
  encryptedStorage,
  selectPersonalStorage,
  temporaryStorage,
} from "./personalStorage.js";

export const LOGIN_PAGE = "/pages/login/login";

function createAccountState() {
  return {
    mode: ref(""),
    maskedNumber: ref(""),
    guideVisible: ref(false),
    guestExpired: ref(0),
    loginNotice: ref(""),
    lockTimer: undefined,
    guestTimer: undefined,
    hidden: false,
    lockAt: 0,
  };
}

function accountState() {
  // H5 can keep a lazy page bound to the previous module after a map hot
  // update. Both versions must observe the same login, logout and deadline.
  // #ifdef H5
  if (import.meta.hot) return (import.meta.hot.data.account ??= createAccountState());
  // #endif
  return createAccountState();
}

const state = accountState();
const { mode } = state;
export const { maskedNumber, guideVisible, guestExpired, loginNotice } = state;
export const isMember = computed(() => mode.value === "member");
export const isGuest = computed(() => mode.value === "guest");
export const hasAccess = computed(() => !!mode.value);

export const guestConversation = createGuestConversation(
  deviceStorage,
  Date.now,
  (expiry) => {
    clearTimeout(state.guestTimer);
    if (expiry)
      state.guestTimer = setTimeout(
        () => guestConversation.resumeId(),
        Math.max(0, expiry - Date.now()),
      );
    else guestExpired.value++;
  },
);

export function hideAccount() {
  state.hidden = true;
}

export function checkAccount() {
  state.hidden = false;
  guestConversation.resumeId();
  checkDeadline();
}

function checkDeadline() {
  if (!state.lockAt) return;
  const remaining = state.lockAt - Date.now();
  if (remaining <= 0) return signOut("校内登录已过期，请重新登录。");
  clearTimeout(state.lockTimer);
  state.lockTimer = setTimeout(checkDeadline, remaining);
}

// Campus login unlocks local records. Keep the same in-memory storage instance
// while it is in use, even offline. The existing timer rechecks this deadline.
export function recordActivity(event) {
  if (!state.lockAt || state.hidden || event?.isTrusted === false) return;
  const now = Date.now();
  if (now >= state.lockAt) return checkDeadline();
  state.lockAt = now + idleTimeout;
}

export function startGuide() {
  if (!hasAccess.value) return;
  guideVisible.value = true;
  uni.hideKeyboard?.();
  uni.reLaunch({ url: MAP_PAGE });
}

function switchAccount(next, storage, number = "") {
  clearTimeout(state.lockTimer);
  state.lockAt = 0;
  loginNotice.value = "";
  if (next !== "guest") guestConversation.clear();
  favoriteRooms.value = [];
  selectPersonalStorage(storage);
  refreshInteractionPreferences();
  maskedNumber.value = number ? "•••• " + number.slice(-4) : "";
  mode.value = next;
  guideVisible.value = false;
}

export function enterAsGuest() {
  switchAccount("guest", temporaryStorage());
  startGuide();
}

export function enterAsMember(number, result) {
  switchAccount("member", encryptedStorage(result), number);
  state.lockAt = Date.now() + idleTimeout;
  checkAccount();
  if (result.firstLogin) startGuide();
  else uni.reLaunch({ url: MAP_PAGE });
}

export function signOut(notice = "") {
  switchAccount("", temporaryStorage());
  loginNotice.value = notice;
  uni.reLaunch({ url: LOGIN_PAGE });
}

export function requestCampusCaptcha() {
  return campusRequest("captcha");
}

export function requestCampusAccess(number, password, challenge = "", captcha) {
  return campusRequest(challenge ? "first-password" : "login", {
    number,
    password,
    ...(challenge ? { challenge } : captcha),
  });
}

function campusRequest(action, body) {
  const url = serviceUrl("/api/indoorpath/v1/campus/" + action);
  const unavailable = "暂时连不上登录服务，请稍后重试。";
  if (!url)
    return Promise.reject(
      Object.assign(new Error("暂时无法连接登录服务，仍可使用访客模式。"), {
        code: "login_unavailable",
      }),
    );
  let endpoint = url;
  // #ifdef H5
  if (url.startsWith("/")) endpoint = window.location.origin + url;
  // #endif
  if (
    !/^https:\/\//i.test(endpoint) &&
    !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(endpoint)
  )
    return Promise.reject(
      Object.assign(new Error("请通过 HTTPS 登录。当前连接可使用访客模式。"), {
        code: "login_unavailable",
      }),
    );
  return new Promise((resolve, reject) => {
    uni.request({
      url,
      method: body ? "POST" : "GET",
      ...(body && { header: { "Content-Type": "application/json" }, data: body }),
      timeout: 12000,
      success({ statusCode, data }) {
        if (statusCode === 200 && data?.data) return resolve(data.data);
        const expired = statusCode === 401 && action === "first-password";
        const errors = {
          bad_login: "学号、工号或密码不正确，请重新输入。",
          rate_limited: "尝试次数过多，请 5 分钟后再试。",
          unauthorized: "请重新登录后再试。",
          password_rule: "新密码至少 12 个字符，最多 72 字节，不能与账号相同。",
          invalid_request: "请检查账号和密码格式。",
        };
        const error = new Error(
          expired
            ? "改密凭证已失效，请重新登录。"
            : errors[data?.error] ||
              (statusCode === 429 ? errors.rate_limited : unavailable),
        );
        error.expired = expired;
        error.code = data?.error;
        error.status = statusCode;
        reject(error);
      },
      fail: (reason) =>
        reject(
          new Error(
            /timeout|超时/i.test(reason?.errMsg)
              ? "登录请求超时，请检查网络后重试。"
              : unavailable,
          ),
        ),
    });
  });
}
