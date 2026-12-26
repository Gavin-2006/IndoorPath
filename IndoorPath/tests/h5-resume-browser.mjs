// Run with the local H5 development server and API running.
// Touching the catalog triggers a real Vite update without rewriting source.
import assert from "node:assert/strict";
import { stat, utimes } from "node:fs/promises";
import { chromium } from "playwright";

const base = process.env.TEST_H5 || "http://127.0.0.1:26120";
assert.match(base, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME_PATH ||
    (process.platform === "darwin"
      ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
      : undefined),
});
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const visible = (selector) => page.locator(selector).filter({ visible: true });
  const tap = (selector, label) => visible(selector).filter({ hasText: label }).tap();
  async function updateCatalog() {
    const file = new URL("../src/data/catalogSnapshot.js", import.meta.url);
    const update = page.waitForEvent("console", (message) =>
      message.text().includes("[vite] hot updated: /src/App.vue"),
    );
    const { atime } = await stat(file);
    await utimes(file, atime, new Date());
    await update;
  }

  // Load the lazy navigation page before logging in, like refreshing a route.
  await page.goto(base + "/#/pages/navigation/navigation");
  await visible(".guest").waitFor();
  assert.match(await visible(".login-notice").innerText(), /请先登录或选择访客/);
  const initialDocument = await page.evaluateHandle(() => document);
  const redirects = [];
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame() && frame.url().endsWith("#/"))
      redirects.push(frame.url());
  });
  await updateCatalog();
  await visible(".guest").tap();
  await visible(".skip").tap();
  await tap(".bottom-nav .nav-item", "当前位置");
  await tap(".landmark", "二楼门厅");
  await visible(".selection-footer .confirm").tap();
  await tap(".bottom-nav .nav-item", "找房间");
  await tap(".search-modes uni-button", "房间目录");
  await visible(".search-input input").fill("6102");
  await tap(".room-result", "西6102");
  await tap(".room-page uni-button", "去这里");
  await visible(".uni-modal__btn_primary").tap();
  await visible(".plan-actions").waitFor();
  assert.match(await visible(".route-pair").innerText(), /西6102/);

  async function resume(step) {
    await tap(".resume-trip uni-button", "继续导航");
    await visible(".step-count")
      .filter({ hasText: "第 " + step + " 步" })
      .waitFor();
    assert.match(await visible(".guide-head").innerText(), /西6102/);
    assert.match(page.url(), /navigation\?view=steps$/);
    assert.deepEqual(redirects, []);
    assert.ok(await initialDocument.evaluate((original) => original === document));
  }
  await page.goBack();
  await resume(1);
  await visible(".step-panel .primary-button").tap();
  await visible(".step-count").filter({ hasText: "第 2 步" }).waitFor();
  await page.goBack();
  await visible(".resume-trip").waitFor();
  await updateCatalog();
  await resume(2);
  await page.goBack();
  await visible('[aria-label="校内登录"]').tap();
  await tap(".account-prompt uni-button", "退出访客");
  await visible(".guest").waitFor();
  await page.goto(base + "/#/pages/navigation/navigation");
  await visible(".login-notice").waitFor();
  assert.equal(await visible(".step-panel").count(), 0);
  assert.deepEqual(errors, []);
  console.log("H5 热更新后继续导航、保留步数、退出后拦截导航均通过");
} finally {
  await browser.close();
}
