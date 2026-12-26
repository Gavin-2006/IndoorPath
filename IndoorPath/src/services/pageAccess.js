import { computed } from "vue";
import { onShow } from "@dcloudio/uni-app";
import { hasAccess, isMember, loginNotice, LOGIN_PAGE } from "./account.js";
import { MAP_PAGE } from "./mainPages.js";

// Direct links and the H5 back stack must obey the same rules as the tab bar.
export function usePageAccess(memberOnly = false) {
  const allowed = computed(() => (memberOnly ? isMember.value : hasAccess.value));
  onShow(() => {
    if (allowed.value) return;
    if (!hasAccess.value) {
      loginNotice.value ||= memberOnly
        ? "请先登录校内账号，再查看个人记录。"
        : "请先登录或选择访客模式。";
      uni.reLaunch({ url: LOGIN_PAGE });
    } else {
      loginNotice.value = "登录后才能查看个人记录";
      uni.reLaunch({ url: MAP_PAGE });
    }
  });
  return allowed;
}
