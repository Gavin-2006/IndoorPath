// Run against a local H5 preview. All API calls are intercepted and sent to
// this process's disposable H2 backend so first-login tests never claim a real ID.
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { backendJar } from "../scripts/local-backend.mjs";
import { encodeAssistantEvent } from "../src/services/assistantWire.js";
import loginCaptcha from "./login-captcha.cjs";
const { captchaTestServer, fillCaptcha, proof } = loginCaptcha;

const base = process.env.TEST_H5 || "http://127.0.0.1:26120";
assert.match(base, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
const setup = randomUUID();
const spring = spawn(
  "java",
  [
    ...captchaTestServer(backendJar),
    "--server.port=0",
    "--server.address=127.0.0.1",
    "--spring.profiles.active=local",
    "--spring.config.location=classpath:/",
    "--indoorpath.security.allowed-origins=" + base,
  ],
  {
    env: {
      PATH: process.env.PATH,
      JAVA_HOME: process.env.JAVA_HOME,
      TMPDIR: process.env.TMPDIR,
      INDOORPATH_ADMIN_SETUPCODE: setup,
    },
    stdio: ["ignore", "pipe", "inherit"],
  },
);
const timer = setTimeout(() => spring.kill(), 90000);
let browser;
try {
  const api = await new Promise((resolve, reject) => {
    createInterface({ input: spring.stdout }).on("line", (line) => {
      const port = line.match(/Tomcat started on port (\d+)/);
      if (port) resolve("http://127.0.0.1:" + port[1]);
    });
    spring.on("exit", () => reject(Error("临时 Spring 启动失败")));
  });
  const version = (
    await (
      await fetch(api + "/api/indoorpath/v1/public/buildings/shuangli/passages")
    ).json()
  ).data;
  browser = await chromium.launch({
    executablePath:
      process.env.CHROME_PATH ||
      (process.platform === "darwin"
        ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
        : undefined),
  });
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    serviceWorkers: "block",
  });
  page.setDefaultTimeout(7000);
  const errors = [];
  let questions = 0;
  let closedForGuest = false;
  const shot = async (name) => {
    if (process.env.NOTICE_SHOTS) {
      await page.evaluate(() =>
        Promise.all(
          Array.from(document.images, (image) => image.decode().catch(() => {})),
        ),
      );
      await page.screenshot({
        path: process.env.NOTICE_SHOTS + "/h5-" + name + ".png",
        animations: "disabled",
      });
    }
  };
  const rejectNextWrite = (record) =>
    page.evaluate((record) => {
      const write = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key.includes(record)) {
          Storage.prototype.setItem = write;
          throw new DOMException("Quota exceeded", "QuotaExceededError");
        }
        return write.call(this, key, value);
      };
    }, record);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/api/indoorpath/**", async (route) => {
    const { pathname, search } = new URL(route.request().url());
    if (closedForGuest && pathname.endsWith("/roam")) {
      const response = await route.fetch({ url: api + pathname + search });
      const json = await response.json();
      json.data.closedFloors = [1];
      json.data.revision++;
      return route.fulfill({ response, json });
    }
    if (pathname.endsWith("/assistant")) {
      questions++;
      if (questions === 1)
        return route.fulfill({
          status: 200,
          contentType: "application/x-ndjson",
          body: encodeAssistantEvent({ type: "error", error: "conflict" }),
        });
      const reply = "目的地是主入口。";
      return route.fulfill({
        status: 200,
        contentType: "application/x-ndjson",
        body: [
          { type: "delta", text: reply },
          {
            ...version,
            type: "done",
            route: { from: "2:6207", to: "1:@main-entry", mode: "lift" },
            roomKeys: [],
            reply,
          },
        ]
          .map(encodeAssistantEvent)
          .join(""),
      });
    }
    await route.fulfill({
      response: await route.fetch({ url: api + pathname + search }),
    });
  });
  const field = page.locator(".access-page input");
  const current = (sel) => page.locator(sel + ":visible").last();
  const tap = (sel) => current(sel).tap();
  async function submit(a, b) {
    await field.nth(0).fill(a);
    await field.nth(1).fill(b);
    if (await current(".captcha-row").count()) await fillCaptcha(page);
    await tap(".sign-in");
  }
  const profile = async () => {
    await page.locator(".nav-item:visible").filter({ hasText: "我的" }).last().tap();
    await current(".sign-out").waitFor();
  };
  const exit = async () => {
    await tap(".sign-out");
    await current(".account-prompt").waitFor();
    await shot("sign-out");
    await tap(".account-prompt .secondary-button");
    await current(".sign-out").waitFor();
    await tap(".sign-out");
    await tap(".account-prompt .primary-button");
    await current(".guest").waitFor();
  };
  const student = "00120261",
    staff = "T100001",
    password = randomUUID();
  const admin = api + "/api/indoorpath/v1/admin/";
  const init = await page.request.post(admin + "auth/setup", {
    headers: { "X-Admin-Request": "1" },
    data: {
      code: setup,
      username: "owner",
      password: randomUUID(),
      ...(await proof(page.request, admin + "auth/")),
    },
  });
  assert.ok(init.ok());
  const headers = {
    "X-Admin-CSRF": (await init.json()).data.csrf,
    "X-Admin-Request": "1",
  };
  const imported = await page.request.post(admin + "personnel/import", {
    headers,
    data: { entries: [{ kind: "STUDENT", number: student }] },
  });
  assert.equal((await imported.json()).data.added, 1);
  await page.goto(base + "/#/pages/profile/profile");
  await current(".guest").waitFor();
  assert.equal(await page.locator(".profile").count(), 0);
  await current(".captcha-image").waitFor();
  assert.doesNotMatch(await current(".access-page").innerText(), /初始密码|后\s*[6六]\s*位|暂存|退出访客即清空/);
  await shot("login");
  await tap(".sign-in");
  await current(".field-hint").filter({ hasText: "请输入学号或工号" }).waitFor();
  await shot("login-hint");
  await field.nth(0).fill(student);
  await tap(".sign-in");
  await current(".field-hint").filter({ hasText: "请输入密码" }).waitFor();
  await field.nth(1).fill(student.slice(-6));
  await tap(".sign-in");
  await current(".captcha-hint").filter({ hasText: "请输入图形验证码" }).waitFor();
  await field.nth(2).fill("9999");
  await tap(".sign-in");
  await current(".captcha-hint").filter({ hasText: "验证码不正确" }).waitFor();
  assert.equal(await field.nth(2).inputValue(), "");
  assert.equal(await field.nth(1).inputValue(), student.slice(-6));
  await shot("captcha-invalid");
  await page.route("**/campus/captcha", (r) => r.abort("internetdisconnected"), {
    times: 1,
  });
  await tap(".captcha-picture");
  await current(".captcha-hint").filter({ hasText: "验证码加载失败" }).waitFor();
  assert.ok(await current(".guest").isEnabled());
  await shot("captcha-failure");
  await tap(".captcha-picture");
  await current(".captcha-image").waitFor();
  console.log("校内登录自定义提示、错误换图、断网重试和保留已填内容通过");
  await submit("20269999", "269999");
  await page.getByText(/学号、工号或密码不正确/).waitFor();
  await submit(student, student.slice(-6));
  await current(".back").waitFor();
  assert.equal(await page.locator(".guest,.explorer").count(), 0);
  await page.getByText(/5 分钟内改密/).waitFor();
  await submit("short", "short");
  await page.getByText(/请设置至少/).waitFor();
  await submit(password, "different");
  await page.getByText(/两次输入/).waitFor();
  // A second sign-in replaces the original challenge on the server.
  const challenge = await page.request.post(api + "/api/indoorpath/v1/campus/login", {
    data: {
      number: student,
      password: student.slice(-6),
      ...(await proof(page.request, api + "/api/indoorpath/v1/campus/")),
    },
  });
  assert.ok(challenge.ok());
  await submit(password, password);
  await page.getByText("改密凭证已失效，请重新登录。").waitFor();
  await current(".guest").waitFor();
  await submit(student, student.slice(-6));
  await current(".back").waitFor();
  await submit(password, password);
  await current(".highlight").waitFor();
  for (const [i, target] of [
    ".guide-locate",
    ".explorer-search",
    ".mode-tab",
    ".wing-controls",
  ].entries()) {
    await page.waitForFunction(
      ([selector, count]) => {
        const item = document.querySelector(selector)?.getBoundingClientRect();
        const rect = document.querySelector(".highlight")?.getBoundingClientRect();
        const dialog = document.querySelector(".callout")?.getBoundingClientRect();
        return (
          item &&
          rect &&
          dialog &&
          document.querySelectorAll(".guide-target").length === count &&
          Math.abs(rect.left + 5 - item.left) < 1 &&
          Math.abs(rect.top + 5 - item.top) < 1 &&
          dialog.top >= 0 &&
          dialog.bottom <= innerHeight &&
          (dialog.top >= rect.bottom || dialog.bottom <= rect.top)
        );
      },
      [target, i < 2 ? 1 : 3],
    );
    await tap(".next");
  }
  async function checkMapStep(level, target) {
    await current(".guide-title")
      .filter({ hasText: level + "级地图" })
      .waitFor();
    await current('.guide-target[aria-label="' + target + '"]').waitFor();
    const focus = await current(".highlight").boundingBox();
    const tag = await current('.atlas-tag[aria-label="' + target + '"]').boundingBox();
    assert.ok(Math.abs(focus.x + focus.width / 2 - tag.x - tag.width / 2) < 2);
    assert.ok(Math.abs(focus.y + focus.height / 2 - tag.y - tag.height / 2) < 2);
  }
  async function checkTourStep() {
    await current('.guide-target[aria-label="手动漫游"]').waitFor();
    assert.match(await current(".guide-meta").innerText(), /6\s*\/\s*8/);
    assert.match(
      await current(".guide-copy").innerText(),
      /摇杆.*转向.*倍速.*确认导航.*自动漫游/,
    );
    const target = await current(".tour").boundingBox();
    const focus = await current(".highlight").boundingBox();
    const card = await current(".callout").boundingBox();
    assert.ok(
      Math.abs(focus.x + 5 - target.x) < 1 && Math.abs(focus.y + 5 - target.y) < 1,
    );
    assert.ok(
      card.y >= focus.y + focus.height &&
        card.y + card.height <= page.viewportSize().height,
    );
    if (process.env.NOTICE_SHOTS) {
      await page.waitForFunction(
        () => !!document.querySelector(".tour .guide-icon img")?.naturalWidth,
      );
      await shot("tour-guide");
    }
  }
  await checkMapStep("一", "1F");
  await tap(".next");
  await checkTourStep();
  await tap(".next");
  await checkMapStep("二", "学术报告厅");
  await tap(".next");
  await checkMapStep("三", "东6109");
  await tap(".previous");
  await checkMapStep("二", "学术报告厅");
  await tap(".previous");
  await checkTourStep();
  await tap(".previous");
  await checkMapStep("一", "1F");
  await tap(".guide-target");
  await checkTourStep();
  await tap(".guide-target");
  await current(".move-pad").waitFor();
  assert.equal(await page.locator(".guide-mask").count(), 0);
  assert.equal(
    await page.locator(".walk-action").filter({ hasText: "自动漫游" }).count(),
    0,
  );
  const speed = await current(".walk-action.speed").innerText();
  await tap(".walk-action.speed");
  assert.notEqual(await current(".walk-action.speed").innerText(), speed);
  await tap(".walk-head [aria-label='返回楼层地图']");
  await checkMapStep("二", "学术报告厅");
  await tap(".guide-target");
  await checkMapStep("三", "东6109");
  await tap(".next");
  await current(".guide-mask").waitFor({ state: "hidden" });
  await current(".room-code").filter({ hasText: "东6107" }).waitFor();
  await page.goBack();
  await current(".floor-instructions").waitFor();
  assert.equal(await page.locator(".guide-mask").count(), 0);
  console.log("首登改密、八步指引、二级地图试走调速和返回选房、三级地图点击与返回通过");
  await tap(".explorer-search");
  await current('[aria-label="新对话"]').waitFor();
  const question = "从东6207怎么去主入口？";
  await page.locator(".composer-input textarea").fill(question);
  await tap(".send-button");
  await page.getByText(/地点或通行信息已更新/).waitFor();
  assert.equal(await current(".composer-input textarea").inputValue(), question);
  await shot("retry");
  await page.locator(".reply-actions uni-button").filter({ hasText: "重试" }).tap();
  await current(".guide-route").waitFor();
  await current(".history-link").waitFor();
  await tap(".search-modes uni-button");
  await rejectNextWrite("favorite-rooms-v1");
  await page.locator(".favorite-toggle").first().tap();
  await page.getByText(/没能保存更改/).waitFor();
  assert.equal(await page.locator(".favorite-toggle.saved").count(), 0);
  await page.locator(".favorite-toggle").first().tap();
  await current(".favorite-toggle.saved").waitFor();
  await profile();
  await current(".favorite-card").waitFor();
  const serialized = await page.evaluate(() => JSON.stringify(localStorage));
  assert.ok(
    !serialized.includes(password) &&
      !serialized.includes(question) &&
      !serialized.includes(student),
  );
  assert.ok(serialized.includes("indoorpath-member-v1:"));
  await exit();
  await submit(student, student.slice(-6));
  await page.getByText(/学号、工号或密码不正确/).waitFor();
  await submit(staff, staff.slice(-6));
  await current(".back").waitFor();
  const other = randomUUID();
  await submit(other, other);
  await tap(".skip");
  await tap(".explorer-search");
  await current(".example").waitFor();
  assert.equal(await page.locator(".history-link,.guide-route").count(), 0);
  await profile();
  await current(".favorites-empty").waitFor();
  await exit();
  await submit(student, password);
  await current(".explorer-search").waitFor();
  assert.equal(await page.locator(".guide-mask").count(), 0);
  await tap(".explorer-search");
  await current(".guide-route").waitFor();
  await profile();
  await current(".favorite-card").waitFor();
  await exit();
  const reset = await page.request.post(admin + "personnel/reset", {
    headers,
    data: { number: student },
  });
  assert.ok(reset.ok());
  await submit(student, password);
  await page.getByText(/学号、工号或密码不正确/).waitFor();
  await submit(student, student.slice(-6));
  await page.getByText("密码已重置，请修改密码").waitFor();
  const renewed = randomUUID();
  await submit(renewed, renewed);
  await current(".explorer-search").waitFor();
  assert.equal(await page.locator(".guide-mask").count(), 0);
  await tap(".explorer-search");
  await current(".guide-route").waitFor();
  await profile();
  await current(".favorite-card").waitFor();
  console.log("导入学号、重置后强制改密、原对话与收藏恢复通过");
  await tap('[aria-label="设置"]');
  const toggle = page.locator(".preference-row uni-switch").first();
  const original = await toggle.getAttribute("aria-checked");
  await rejectNextWrite("interaction-v1");
  await toggle.tap();
  await page.getByText(/设置未保存/).waitFor();
  await page.waitForFunction(() => {
    const toast = document.querySelector("uni-toast");
    return toast && Number(getComputedStyle(toast).opacity) === 1;
  });
  assert.equal(await toggle.getAttribute("aria-checked"), original);
  await shot("storage");
  console.log("收藏和偏好保存失败时提示，页面保留原状态");
  await page.locator(".data-link").filter({ hasText: "新手指引" }).tap();
  await current(".highlight").waitFor();
  await tap(".guide-target");
  await page.locator(".landmark").filter({ hasText: "二楼门厅" }).waitFor();
  const landmarks = await page.locator(".landmark").allTextContents();
  assert.ok(landmarks.every((label) => !/二楼.*二楼/.test(label)));
  await page.locator(".landmark").filter({ hasText: "主入口" }).first().tap();
  await tap(".confirm");
  await current(".explorer-search").waitFor();
  await page.locator(".shortcut-row uni-button").filter({ hasText: "报告厅" }).tap();
  await page.locator(".room-result").filter({ hasText: "6110" }).first().tap();
  await page
    .locator(".room-note")
    .filter({ hasText: "从主入口（人工智能学院）出发" })
    .waitFor();
  console.log("从设置重看指引，点定位后确认主入口，房间详情已显示相同起点");
  closedForGuest = true;
  const originalSize = page.viewportSize();
  await page.setViewportSize({ width: 320, height: 568 });
  await page.reload();
  await current(".guest").waitFor();
  await tap(".guest");
  for (let i = 0; i < 5; i++) {
    await current(".guide-mask:not(.waiting) .next").tap();
  }
  await current('.guide-target[aria-label="手动漫游"]').waitFor();
  await current(".guide-copy").filter({ hasText: "本层漫游暂时关闭" }).waitFor();
  for (const button of [".skip", ".previous", ".next"]) {
    const box = await current(".guide-mask " + button).boundingBox();
    assert.ok(
      box.x >= 0 && box.x + box.width <= 320 && box.y >= 0 && box.y + box.height <= 568,
    );
  }
  await shot("tour-closed");
  await tap(".guide-target");
  assert.equal(await page.locator(".move-pad").count(), 0);
  await tap(".next");
  await checkMapStep("二", "学术报告厅");
  await tap(".skip");
  await page.setViewportSize(originalSize);
  closedForGuest = false;
  console.log("小屏访客遇到楼层漫游关闭时仍可继续选房、跳过指引");
  await tap(".identity .saved");
  await current(".account-prompt").filter({ hasText: "退出访客模式" }).waitFor();
  await shot("guest-login");
  await page.keyboard.press("Escape");
  await page.locator(".account-prompt").waitFor({ state: "hidden" });
  assert.equal(
    await page.locator(".nav-item:visible").filter({ hasText: "我的" }).count(),
    0,
  );
  await tap(".explorer-search");
  await current(".composer-input textarea").waitFor();
  assert.equal(await page.locator('[aria-label="新对话"],.history-link').count(), 0);
  const beforeHelp = questions;
  await page.locator(".composer-input textarea").fill("你好，我不会用，你能教教我吗");
  await tap(".send-button");
  await current(".guide-mask .guide-target").waitFor();
  assert.equal(questions, beforeHelp);
  console.log("访客无个人页或新对话，求助直接进入定位指引，无需模型请求");
  await tap(".guide-target");
  await page.waitForURL(/pages\/location\/location/);
  assert.equal(await page.locator(".favorite-card,.sign-out").count(), 0);
  await page.goto(base + "/#/pages/profile/profile");
  await current(".explorer-search").waitFor();
  assert.equal(await page.locator(".profile").count(), 0);
  await current(".account-prompt")
    .filter({ hasText: "登录后才能查看个人记录" })
    .waitFor();
  await tap(".account-prompt .primary-button");
  await current(".guest").waitFor();
  await page.clock.install();
  await page.reload();
  await current(".guest").waitFor();
  await submit(student, renewed);
  await current(".explorer-search").waitFor();
  await page.clock.fastForward(8 * 3600000 - 290000);
  assert.equal(await page.getByText(/校内登录即将过期/).count(), 0);
  await tap(".explorer-search");
  const draft = current(".composer-input textarea");
  await draft.fill("想找东620");
  await page.clock.fastForward(291000);
  assert.equal(await draft.inputValue(), "想找东620");
  await page.clock.fastForward(7 * 3600000);
  await draft.pressSequentially("7");
  await page.clock.fastForward(3600000);
  assert.equal(await draft.inputValue(), "想找东6207");
  await shot("active");
  await page.clock.fastForward(7 * 3600000);
  await current(".login-notice")
    .filter({ hasText: "校内登录已过期，请重新登录。" })
    .waitFor();
  await current(".guest").waitFor();
  assert.equal(await field.nth(1).inputValue(), "");
  await page.clock.runFor(400);
  await shot("expired");
  await submit(student, renewed);
  await current(".explorer-search").waitFor();
  await profile();
  await exit();
  assert.equal(await page.locator(".login-notice").count(), 0);
  console.log("改密凭证失效、资料更新重试、持续输入保留草稿、闲置过期和主动退出通过");
  assert.deepEqual(errors, []);
  console.log("旧密码失效、两账号收藏与对话隔离、重新登录恢复、访客定位与个人页拦截通过");
} finally {
  await browser?.close();
  clearTimeout(timer);
  spring.kill();
}
