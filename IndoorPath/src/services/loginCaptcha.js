import { reactive } from "vue";

const expired = "验证码已过期，请输入新图中的数字。";
const unavailable = "验证码加载失败，请点右侧重试。";

// The answer exists only in the user's input. Each form owns its picture and request lifetime.
export function createLoginCaptcha(fetchPicture) {
  const state = reactive({ image: "", value: "", message: "", loading: false });
  let version = 0,
    id = "",
    expiresAt = 0;
  function clear() {
    version++;
    id = state.image = state.value = state.message = "";
    expiresAt = 0;
    state.loading = false;
  }
  function imageFailed() {
    clear();
    state.message = unavailable;
  }
  async function refresh(message = "") {
    clear();
    const request = version;
    state.loading = true;
    try {
      const picture = await fetchPicture();
      if (request !== version) return;
      if (
        !picture?.captchaId ||
        !picture.image?.startsWith("data:image/png;base64,") ||
        !(picture.expiresInSeconds > 0)
      )
        return imageFailed();
      id = picture.captchaId;
      state.image = picture.image;
      expiresAt = Date.now() + picture.expiresInSeconds * 1000;
      state.message = message;
    } catch (error) {
      if (request !== version) return;
      state.message =
        error.code === "login_unavailable"
          ? error.message
          : error.status === 429
            ? "换图次数较多，请稍后重试。"
            : unavailable;
    } finally {
      if (request === version) state.loading = false;
    }
  }
  function checkExpiry() {
    if (id && Date.now() >= expiresAt) {
      void refresh(expired);
      return true;
    }
    return false;
  }
  function credentials() {
    if (state.loading || checkExpiry()) return null;
    if (!id) {
      void refresh();
      return null;
    }
    if (!/^[0-9]{4}$/.test(state.value)) {
      state.message = state.value ? "验证码是 4 位数字。" : "请输入图形验证码。";
      return null;
    }
    return { captchaId: id, captcha: state.value };
  }
  function retry(error) {
    const message =
      error.code === "captcha_expired"
        ? expired
        : error.code === "captcha_invalid"
          ? "验证码不正确，请输入新图中的数字。"
          : "";
    void refresh(message);
    return !!message;
  }
  return { state, clear, refresh, imageFailed, checkExpiry, credentials, retry };
}
