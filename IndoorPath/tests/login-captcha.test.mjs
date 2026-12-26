import { test } from "node:test";
import assert from "node:assert/strict";
import { createLoginCaptcha } from "../src/services/loginCaptcha.js";

const picture = (id) => ({
  captchaId: id,
  image: "data:image/png;base64," + id,
  expiresInSeconds: 120,
});

test("验证码保留开头的 0，只提交当前图片的标识和四位输入", async () => {
  const captcha = createLoginCaptcha(async () => picture("first"));
  await captcha.refresh();
  for (const answer of ["", "003", "12e3", "12345"]) {
    captcha.state.value = answer;
    assert.equal(captcha.credentials(), null);
    assert.ok(captcha.state.message);
  }
  captcha.state.value = "0037";
  assert.deepEqual(captcha.credentials(), { captchaId: "first", captcha: "0037" });
});

test("图形码过期后先换图，不能把旧输入交给新图片", async (t) => {
  let now = 0,
    requests = 0;
  t.mock.method(Date, "now", () => now);
  const captcha = createLoginCaptcha(async () => picture(String(++requests)));
  await captcha.refresh();
  captcha.state.value = "1234";
  now += 120000;
  assert.equal(captcha.credentials(), null);
  assert.equal(captcha.credentials(), null);
  await Promise.resolve();
  assert.match(captcha.state.message, /已过期/);
  assert.equal(captcha.state.value, "");
  assert.equal(requests, 2);
  captcha.state.value = "0123";
  assert.deepEqual(captcha.credentials(), { captchaId: "2", captcha: "0123" });
});

test("迟到的图片不能覆盖手动换图，也不能在离开页面后恢复", async () => {
  const pending = [];
  const captcha = createLoginCaptcha(
    () => new Promise((resolve) => pending.push(resolve)),
  );
  const older = captcha.refresh();
  const newer = captcha.refresh();
  pending[1](picture("new"));
  await newer;
  pending[0](picture("old"));
  await older;
  assert.equal(captcha.state.image, picture("new").image);
  const stale = captcha.refresh();
  captcha.clear();
  pending[2](picture("late"));
  await stale;
  assert.equal(captcha.state.image, "");
  assert.equal(captcha.state.loading, false);
});

test("登录服务未配置时解释原因，保留访客入口", async () => {
  const captcha = createLoginCaptcha(async () => {
    throw Object.assign(Error("暂时无法连接登录服务，仍可使用访客模式。"), {
      code: "login_unavailable",
    });
  });
  await captcha.refresh();
  assert.equal(captcha.state.loading, false);
  assert.match(captcha.state.message, /访客模式/);
});

test("每次验证请求失败都换图，断网和限流允许重试", async () => {
  let i = 0;
  const captcha = createLoginCaptcha(async () => {
    if (++i === 2) throw Object.assign(Error(), { status: 429 });
    if (i === 3) throw Error("offline");
    return picture(String(i));
  });
  await captcha.refresh();
  captcha.state.value = "1234";
  assert.equal(captcha.retry({ code: "bad_login" }), false);
  await Promise.resolve();
  assert.equal(captcha.state.value, "");
  assert.equal(captcha.state.image, "");
  assert.match(captcha.state.message, /稍后重试/);
  await captcha.refresh();
  assert.match(captcha.state.message, /加载失败/);
  await captcha.refresh();
  assert.equal(captcha.state.message, "");
  assert.equal(captcha.retry({ code: "captcha_invalid" }), true);
  await Promise.resolve();
  assert.match(captcha.state.message, /验证码不正确/);
  assert.equal(captcha.state.image, picture("5").image);
  captcha.imageFailed();
  assert.equal(captcha.state.image, "");
  assert.match(captcha.state.message, /重试/);
});
