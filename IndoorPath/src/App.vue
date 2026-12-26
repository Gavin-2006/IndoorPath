<script>
import { checkAccount, hideAccount, recordActivity } from "./services/account.js";
// #ifdef H5
import { listenForActivity } from "./services/activity.js";
// #endif
import { syncRoam } from "./services/roamConfig.js";
import { markPassagesOffline, syncPassages } from "./services/passages.js";
import { leaveCatalog, refreshCatalog, resumeCatalog } from "./services/catalogSync.js";
import { refreshInteractionPreferences } from "./services/interaction.js";
export default {
  onLaunch() {
    // #ifdef H5
    listenForActivity(recordActivity);
    // #endif
    uni.addInterceptor?.("showModal", {
      fail: () => uni.showToast({ title: "无法打开确认窗口，请重试", icon: "none" }),
    });
    for (const method of ["navigateTo", "redirectTo", "reLaunch"]) {
      uni.addInterceptor?.(method, {
        fail: () => uni.showToast({ title: "页面打开失败，请重试", icon: "none" }),
      });
    }
    uni.onNetworkStatusChange?.(({ isConnected }) => {
      if (!isConnected) {
        markPassagesOffline();
        void refreshCatalog("");
        return;
      }
      void refreshCatalog();
      void syncPassages();
      void syncRoam();
    });
  },
  onHide() {
    hideAccount();
    leaveCatalog();
  },
  onShow() {
    checkAccount();
    void resumeCatalog();
    refreshInteractionPreferences();
    void syncPassages();
    void syncRoam();
  },
};
</script>
<style>
@import "./styles/base.css";
</style>
