import { ref } from "vue";
import { idleTimeout, listenForActivity } from "../src/services/activity.js";
import { clearWorkspace } from "./workspace.js";
import { forgetChats } from "./xiaozhu/history.js";

export const user = ref(null);
export const loginMessage = ref("");
export const sessionWarning = ref("");
const marker = "indoorpath-admin-active";
const renewalInterval = 10 * 60 * 1000;

// The marker only determines whether to show an expiry message.
function markSession(active) {
  if (!active) {
    clearWorkspace();
    forgetChats();
  }
  try {
    if (active) sessionStorage.setItem(marker, "1");
    else sessionStorage.removeItem(marker);
  } catch {
    // Private browsing may block sessionStorage.
  }
}

export function endSession(owner, message = "") {
  if (!owner || owner !== user.value) return;
  markSession(false);
  sessionWarning.value = "";
  loginMessage.value = message;
  user.value = null;
}

export function sessionRejected(owner) {
  const message = "登录已过期或失效，请重新登录。";
  if (owner) return endSession(owner, message);
  if (user.value) return;
  try {
    if (sessionStorage.getItem(marker)) loginMessage.value = message;
  } catch {
    return;
  }
  markSession(false);
}

export function watchSession(owner, cleanup, auth) {
  loginMessage.value = sessionWarning.value = "";
  markSession(true);
  let timer,
    deadline,
    renewAfter,
    pending = false;
  const expire = () => endSession(owner, "登录已过期，请重新登录。");

  function accept(identity) {
    if (
      !identity ||
      identity.username !== owner.username ||
      identity.csrf !== owner.csrf ||
      identity.role !== owner.role
    )
      return sessionRejected(owner);
    const now = Date.now();
    const remaining = identity.expiresInMs ?? Date.parse(identity.expiresAt) - now;
    if (!Number.isFinite(remaining) || remaining <= 0) return expire();
    // Keep the reactive identity in place so open editors and drafts survive renewal.
    owner.expiresAt = identity.expiresAt;
    owner.expiresInMs = remaining;
    sessionWarning.value = "";
    deadline = now + remaining;
    renewAfter = deadline - idleTimeout + renewalInterval;
    clearTimeout(timer);
    timer = setTimeout(check, remaining);
  }

  async function synchronize(renew) {
    if (pending || user.value !== owner) return;
    pending = true;
    try {
      const identity = renew ? await auth("refresh", {}) : await auth("me");
      if (user.value !== owner) return;
      accept(identity);
    } catch (error) {
      if (user.value !== owner) return;
      if (error.status === 401 || error.status === 403) return sessionRejected(owner);
      if (Date.now() >= deadline) return expire();
      // A lost connection does not revoke an otherwise valid session.
      sessionWarning.value = "暂时无法续期，请检查网络。恢复连接后继续操作即可重试。";
      renewAfter = Math.min(Date.now() + 15000, deadline - 1000);
    } finally {
      pending = false;
    }
  }

  function check() {
    // Another tab may have renewed the shared cookie. GET never extends a session.
    clearTimeout(timer);
    const remaining = deadline - Date.now();
    if (remaining > 0) timer = setTimeout(check, remaining);
    else void synchronize(false);
  }
  const stop = listenForActivity(() => {
    const now = Date.now();
    if (now >= deadline) check();
    else if (now >= renewAfter) void synchronize(true);
  });
  document.addEventListener("visibilitychange", check);
  window.addEventListener("pageshow", check);
  window.addEventListener("focus", check);
  cleanup(() => {
    clearTimeout(timer);
    stop();
    document.removeEventListener("visibilitychange", check);
    window.removeEventListener("pageshow", check);
    window.removeEventListener("focus", check);
  });
  accept(owner);
}
