import { personalStorage, reportStorageIssue } from "./personalStorage.js";
import { computed, reactive } from "vue";

const KEY = "indoorpath-interaction-v1";
export const interactionPreferences = reactive({ reducedMotion: false, haptics: true });

export function refreshInteractionPreferences() {
  let saved = {};
  try {
    saved = personalStorage.getStorageSync(KEY) || {};
  } catch {
    reportStorageIssue("偏好设置读取失败，暂用默认设置");
  }
  let systemReduced = false;
  // #ifdef H5
  systemReduced = !!globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  // #endif
  interactionPreferences.reducedMotion = saved.reducedMotion ?? systemReduced;
  interactionPreferences.haptics = saved.haptics !== false;
}

export function saveInteractionPreferences(patch) {
  try {
    personalStorage.setStorageSync(KEY, { ...interactionPreferences, ...patch });
  } catch {
    reportStorageIssue("设置未保存，请检查存储空间后重试");
    return false;
  }
  Object.assign(interactionPreferences, patch);
  return true;
}

let lastHaptic = 0;
export function interactionHaptic() {
  if (!interactionPreferences.haptics || Date.now() - lastHaptic < 250) return;
  lastHaptic = Date.now();
  // #ifdef MP-WEIXIN
  uni.vibrateShort?.({ type: "light", fail() {} });
  // #endif
}

function menuInsets() {
  // #ifdef MP-WEIXIN
  if (typeof wx !== "undefined") {
    const info = wx.getWindowInfo?.() || uni.getSystemInfoSync();
    const menu = wx.getMenuButtonBoundingClientRect?.();
    const bottom = menu?.bottom || (info.statusBarHeight || 20) + 44;
    return {
      "--menu-top": Math.max(0, bottom - (menu?.height || 32) / 2 - 22) + "px",
      "--menu-bottom": bottom + 4 + "px",
      "--menu-right": (menu?.left ? info.windowWidth - menu.left : 100) + "px",
    };
  }
  // #endif
  return {};
}
export function useInteraction() {
  const insets = menuInsets();
  return {
    interactionPreferences,
    motionStyle: computed(() => ({
      ...insets,
      "--motion-enter": interactionPreferences.reducedMotion ? "0ms" : "240ms",
      "--motion-stagger": interactionPreferences.reducedMotion ? "0ms" : "40ms",
      "--motion-floor": interactionPreferences.reducedMotion ? "0ms" : "280ms",
      "--motion-short": interactionPreferences.reducedMotion ? "0ms" : "120ms",
      "--motion-press-scale": interactionPreferences.reducedMotion ? 1 : 0.98,
    })),
  };
}
