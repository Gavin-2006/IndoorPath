import { checkGuide } from "./guide-browser.mjs";
import { preview } from "vite";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { encodeAssistantEvent } from "../src/services/assistantWire.js";
import { resolve } from "node:path";

async function checkComposer(page) {
  const original = page.viewportSize();
  const field = page.locator(".composer-input textarea");
  const hint = page.locator(".composer-input .uni-textarea-placeholder", {
    hasText: "输入房间号或问路",
  });
  const waitForLines = (lines) =>
    page.waitForFunction((n) => {
      const input = document.querySelector(".composer-input textarea");
      return input.clientHeight === n * parseFloat(getComputedStyle(input).lineHeight);
    }, lines);
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [430, 932],
  ]) {
    await page.setViewportSize({ width, height });
    await hint.waitFor();
    assert.equal(await hint.innerText(), "输入房间号或问路");
    const offsets = await page.locator(".composer").evaluate((composer) => {
      const center = (el) => {
        const box = el.getBoundingClientRect();
        return box.top + box.height / 2;
      };
      return [
        ".attachment-button .guide-icon",
        ".uni-textarea-placeholder",
        "textarea",
        ".send-button .guide-icon",
      ].map((selector) => center(composer.querySelector(selector)) - center(composer));
    });
    assert.ok(
      offsets.every((v) => Math.abs(v) <= 1),
      `${width}px 问路框偏移 ${offsets}`,
    );
    await field.tap();
    await page.locator(".composer-focused").waitFor();
    await hint.waitFor({ state: "hidden" });
    await field.dispatchEvent("compositionstart");
    await field.dispatchEvent("compositionupdate", { data: "ni" });
    assert.equal(await hint.isVisible(), false);
    await field.dispatchEvent("compositionend", { data: "你" });
    await field.fill("从主入口");
    await field.blur();
    await page.locator(".composer-focused").waitFor({ state: "hidden" });
    assert.equal(await hint.isVisible(), false);
    await field.tap();
    await field.dispatchEvent("keydown", {
      key: "Enter",
      code: "Enter",
      isComposing: true,
    });
    await field.dispatchEvent("keyup", { key: "Enter", code: "Enter" });
    assert.ok(await field.evaluate((el) => document.activeElement === el));
    await field.press("Shift+Enter");
    assert.equal(await field.inputValue(), "从主入口\n");
    await page.keyboard.insertText("到二楼\n怎么走");
    await waitForLines(3);
    await field.fill("东6207怎么走？".repeat(20));
    await waitForLines(4);
    assert.ok(
      await field.evaluate(
        (input) =>
          input.scrollHeight > input.clientHeight &&
          getComputedStyle(input).overflowY === "auto" &&
          input.getBoundingClientRect().bottom <=
            input.closest(".composer").getBoundingClientRect().bottom,
      ),
    );
    await field.fill("");
    assert.equal(await hint.isVisible(), false);
    await waitForLines(1);
    await field.blur();
    await hint.waitFor();
  }
  await page.setViewportSize(original);
}

const server = process.env.TEST_H5
  ? null
  : await preview({
      configFile: false,
      build: { outDir: resolve("dist/build/h5") },
      preview: {
        host: "127.0.0.1",
        port: 0,
        proxy: {
          "/api/indoorpath/v1/public/": process.env.TEST_BASE || "http://127.0.0.1:26122",
        },
      },
    });
let browser;
try {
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
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(7000);
  const base =
    process.env.TEST_H5 || "http://127.0.0.1:" + server.httpServer.address().port;
  const url = "/api/indoorpath/v1/public/buildings/shuangli";
  const map = (await (await page.request.get(base + url + "/snapshot")).json()).data;
  const status = (await (await page.request.get(base + url + "/passages")).json()).data;
  assert.ok(status?.snapshotId);
  const version = {
    snapshotId: status.snapshotId,
    buildingId: status.buildingId,
    passageRevision: status.passageRevision,
  };
  await checkGuide(
    browser,
    base,
    version,
    map.floors.find((f) => f.building.floor === 1),
    status.closed,
    map.connections,
  );
  const fixture = {
    ...version,
    type: "done",
    route: { from: "2:6207", to: "1:@main-entry", mode: "lift" },
    roomKeys: [],
    reply: "目的地是主入口。",
  };
  let calls = 0;
  await page.route("**/api/indoorpath/assistant", async (r) => {
    ++calls;
    const query = r.request().postDataJSON();
    assert.equal(query.buildingId, "shuangli");
    await r.fulfill({
      status: 200,
      contentType: "application/x-ndjson",
      body: [{ type: "thinking" }, { type: "delta", text: fixture.reply }, fixture]
        .map(encodeAssistantEvent)
        .join(""),
    });
  });
  await page.goto(base + "/#/pages/search/search");
  // Exercise the actual compiled H5 storage adapter, without injecting a test store.
  await page.waitForFunction(
    (id) => localStorage.getItem("indoorpath-catalog-shuangli-v1")?.includes(id),
    version.snapshotId,
  );
  await page.reload();
  const enterGuest = async () => {
    await page.locator(".guest").click();
    await page.locator(".highlight").waitFor();
    assert.equal(await page.locator(".nav-item").count(), 3);
    assert.equal(await page.locator(".nav-item").filter({ hasText: "我的" }).count(), 0);
  };
  await enterGuest();
  // Only the outlined control is interactive. Other controls and the native
  // map remain behind the mask, including on a short screen after a resize.
  await page.setViewportSize({ width: 320, height: 568 });
  await page.waitForFunction(() => {
    const button = document.querySelector(".guide-locate")?.getBoundingClientRect();
    const target = document.querySelector(".guide-target")?.getBoundingClientRect();
    return target && Math.abs(target.top - button.top) < 1;
  });
  const search = await page.locator(".explorer-search").boundingBox();
  await page.touchscreen.tap(search.x + 12, search.y + 12);
  await page.locator(".guide-title").filter({ hasText: "位置" }).waitFor();
  await page.locator(".next").tap();
  await page.locator('.guide-target[aria-label="找房间"]').tap();
  await page.getByText("AI 问路", { exact: true }).first().waitFor();
  await checkComposer(page);
  await page.locator(".composer-input textarea").fill("你好，我不会用，你能教教我吗");
  await page.locator(".send-button").tap();
  await page.locator(".highlight").waitFor();
  await page.locator(".skip").tap();
  await page.locator(".explorer-search").tap();
  await page.locator(".example").first().waitFor();
  assert.equal(await page.locator('[aria-label="新对话"],.history-link').count(), 0);
  assert.equal(calls, 0);
  await page.locator(".example").first().click();
  await page.getByText("查看路线", { exact: true }).first().waitFor();
  assert.equal(calls, 1);
  assert.equal(await page.locator('[aria-label="新对话"],.history-link').count(), 0);
  await page.reload();
  await enterGuest();
  await page.locator(".skip").tap();
  await page.locator(".explorer-search").tap();
  await page.locator(".guide-route").waitFor();
  assert.equal(calls, 1);
  console.log("访客重开仅恢复临时对话，求助直接打开定位指引，无模型请求");
  assert.match(await page.locator(".guide-route").innerText(), /中央电梯/);
  await page.getByText("查看路线", { exact: true }).first().click();
  await page.getByText("要去这里吗？", { exact: true }).waitFor();
  assert.equal(await page.locator(".room-page:visible").count(), 0);
  await page.getByText("确认", { exact: true }).last().click();
  await page.getByText("开始导航", { exact: true }).first().waitFor();
  await page.getByText("开始导航", { exact: true }).first().click();
  await page.locator(".step-action,.step-secondary").first().waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "手机尺寸 · Spring 地图、模拟流式回答、主入口卡片、确认及导航通过",
    map.manifest.building.snapshotId,
  );

  // Simulate a launch with yesterday's cache. Release the network response only
  // after the old directory is on screen, without another reload or page change.
  await page.goto("about:blank");
  const next = structuredClone(map);
  const building = next.manifest.building;
  building.revision++;
  building.snapshotId = "browser-update-" + building.revision;
  const room = next.floors[0].rooms.find((r) => r.code === "东6102");
  room.name = "更新后的配电间";
  let release;
  const ready = new Promise((resolve) => {
    release = resolve;
  });
  await page.route("**" + url + "/manifest", (route) =>
    route.fulfill({ json: { data: next.manifest } }),
  );
  await page.route("**" + url + "/passages", (route) =>
    route.fulfill({ json: { data: { ...status, snapshotId: building.snapshotId } } }),
  );
  await page.route("**" + url + "/snapshot?*", async (route) => {
    await ready;
    await route.fulfill({ json: { data: next } });
  });
  await page.goto(base + "/#/pages/search/search?entry=directory&q=6102");
  await enterGuest();
  await page.locator(".skip").tap();
  await page.locator(".nav-item").filter({ hasText: "找房间" }).tap();
  await page.locator(".search-modes uni-button").last().tap();
  const input = page.locator(".search-input input");
  await input.fill("6102");
  assert.equal(await page.locator(".favorite-toggle").count(), 0);
  const result = page.locator(".room-result").filter({ hasText: "东6102" });
  try {
    await result.waitFor();
    assert.equal(await input.inputValue(), "6102");
    assert.doesNotMatch(await result.innerText(), /更新后的配电间/);
  } finally {
    release();
  }
  await result.filter({ hasText: room.name }).waitFor();
  assert.equal(await input.inputValue(), "6102");
  assert.deepEqual(errors, []);
  console.log("旧缓存启动后收到新版，当前目录自动更新并保留查询条件");

  // Exercise the compiled foreground hook in the same JS context.
  const visibility = (state) =>
    page.evaluate((value) => {
      Object.defineProperty(document, "visibilityState", { configurable: true, value });
      document.dispatchEvent(new Event("visibilitychange"));
    }, state);
  for (let i = 1; i <= 4; i++) {
    await visibility("hidden");
    building.snapshotId = "browser-update-" + ++building.revision;
    room.name = "配电间第" + i + "版";
    await visibility("visible");
    await result.filter({ hasText: room.name }).waitFor();
    assert.equal(await input.inputValue(), "6102");
    assert.equal(await result.count(), 1);
  }
  assert.deepEqual(errors, []);
  console.log("同一页面模拟 4 次后台返回，东6102 每轮只显示新名称");
} finally {
  await browser?.close();
  server?.httpServer.close();
}
