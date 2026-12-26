import assert from "node:assert/strict";
import { paintAtlas } from "../src/scene/buildingAtlas.js";
import { edgeKey } from "../src/services/passages.js";
import { getFloor } from "../src/data/building.js";
import { equipment } from "../src/services/mapObjects.js";

export async function checkGuide(browser, base, version, ground, closed, links) {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(5500);
  let calls = 0;
  await page.route("**/api/indoorpath/assistant", (r) => {
    calls++;
    return r.abort();
  });
  const shot = async (name) => {
    if (process.env.GUIDE_SCREENSHOTS)
      await page.screenshot({
        path: process.env.GUIDE_SCREENSHOTS + "/" + name + ".png",
      });
  };
  const tapTag = async (selector, text) => {
    const tag = page.locator(selector + ' .atlas-tag[aria-label="' + text + '"]');
    await tag.waitFor();
    const b = await tag.boundingBox();
    await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
  };
  try {
    await page.goto(base);
    await page.waitForFunction(
      (id) => localStorage.getItem("indoorpath-catalog-shuangli-v1")?.includes(id),
      version.snapshotId,
    );
    await page.reload();
    await page.locator(".guest").click();
    await page.locator(".skip").tap();
    await page
      .locator(".stack-instructions")
      .filter({ hasText: "点楼层看整层" })
      .waitFor();
    await page.waitForTimeout(600);
    await shot("split");
    await tapTag("", "1F");
    await page.locator(".floor-instructions").filter({ hasText: "显示房间号" }).waitFor();
    await page.waitForTimeout(650);
    await shot("floor");
    await page.locator(".numbers-toggle").tap();
    await tapTag("", "东6107");
    await page.locator(".room-code").filter({ hasText: "东6107" }).waitFor();
    await page.locator(".detail-hint").filter({ hasText: "点房间切换" }).waitFor();
    await page.waitForTimeout(600);
    assert.match(await page.locator(".room-facts").innerText(), /面积 38.76 m²/);
    assert.doesNotMatch(
      await page.locator(".room-sheet").innerText(),
      /图上面积|教务处使用/,
    );
    const nearby = page.locator(".room-model .atlas-tag");
    assert.deepEqual((await nearby.allTextContents()).sort(), [
      "东6104",
      "东6105",
      "东6106",
      "东6107",
      "东6108",
      "东6109",
    ]);
    await tapTag(".room-model", "东6109");
    await tapTag(".room-model", "东6111");
    await page.locator(".room-code").filter({ hasText: "东6111" }).waitFor();
    await page.waitForTimeout(650);
    assert.deepEqual((await nearby.allTextContents()).sort(), [
      "东6107",
      "东6108",
      "东6109",
      "东6110",
      "东6111",
      "东6113",
    ]);
    await shot("east-6111");
    for (let i = 0; i < 6; i++)
      await page.locator('.detail-tools [aria-label="放大"]').tap();
    assert.equal(
      await page.locator(".room-model .atlas-tag.large").innerText(),
      "东6111",
    );
    await page.locator('.detail-tools [aria-label="重置视角"]').tap();
    await page.waitForTimeout(650);
    assert.equal(await nearby.count(), 6);
    await tapTag(".room-model", "东6107");
    await page.waitForTimeout(650);
    await shot("detail");
    const box = await page.locator(".room-model .atlas").boundingBox();
    const { targets } = paintAtlas(
      new Proxy({}, { get: () => () => {} }),
      box.width,
      box.height,
      {
        mode: "detail",
        floor: 1,
        anchor: 1,
        offset: 0,
        wing: "",
        rotation: 0,
        tilt: 0,
        zoom: 1,
        panX: 0,
        panY: 0,
        selected: getFloor(1).rooms.find((r) => r.id === "6107"),
      },
    );
    const { polygon } = targets.find((t) => t.action.room === "6102");
    assert.equal(
      await page.locator('.room-model .atlas-tag[aria-label="东6102"]').count(),
      0,
    );
    const center = (i) => polygon.reduce((sum, p) => sum + p[i], 0) / polygon.length;
    await page.touchscreen.tap(box.x + center(0), box.y + center(1));
    await page.locator(".room-code").filter({ hasText: "东6102" }).waitFor();
    await page.locator(".detail-toggle").tap();
    for (const [width, height] of [
      [390, 844],
      [320, 568],
      [430, 932],
    ]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(600);
      const tags = page.locator(".room-model .atlas-tag");
      const labels = await tags.allTextContents();
      // The numbers view can also fit public fixtures and the ground-floor exit.
      const codes = ground.rooms.map((r) => r.code);
      const fixtures = [...ground.facilities, ...equipment(ground)].map((f) => {
        if (["lift-a", "lift-b"].includes(f.id)) {
          const key = "central-" + f.id;
          const c = links.find((c) => c.id === key);
          const unavailable =
            closed["connector:" + key] ||
            c?.locked ||
            !c?.stops.some((s) => s.floor === 1);
          return (f.id === "lift-a" ? "A" : "B") + " 梯" + (unavailable ? " · 封闭" : "");
        }
        const name = f.name || "公共设施";
        return name.length > 9 ? name.slice(0, 8) + "…" : name;
      });
      assert.deepEqual(
        labels.filter((label) => codes.includes(label)).sort(),
        codes.sort(),
      );
      for (const label of labels.filter((label) => !codes.includes(label)))
        assert.ok(fixtures.includes(label), "地图出现未知标注 " + label);
      await shot("numbers-" + width);
    }
    await tapTag(".room-model", "东6107");
    await page.locator(".room-code").filter({ hasText: "东6107" }).waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goBack();
    await page.locator(".explorer-search").tap();
    const question = "你好，你好我要去厕所，请问在哪里";
    await page.locator(".composer-input textarea").fill(question);
    await page.locator(".send-button").tap();
    await page.locator(".guide-route").getByText("确认当前位置").tap();
    await page.locator(".locate-row").filter({ hasText: "从列表里选" }).tap();
    await page.locator(".point-search input").fill("东6107");
    await page.locator(".point-list .landmark").tap();
    await page.locator(".selection-footer .confirm").tap();
    const last = page.locator(".turn").last();
    const action = last.getByText("去女厕", { exact: true });
    await action.waitFor();
    await page.waitForTimeout(500);
    assert.equal(await page.locator(".recommendation").count(), 1);
    assert.equal(await page.locator(".route-action").count(), 2);
    assert.match(await page.locator("body").innerText(), /背对东6107，右转/);
    await shot("recommendation");
    await action.tap();
    await page.getByText("取消", { exact: true }).last().tap();
    await page.locator(".composer-input textarea").fill("从主入口到卫生间怎么走");
    await page.locator(".send-button").tap();
    await last.locator(".route-cue").filter({ hasText: "右转" }).waitFor();
    assert.match(await last.locator(".route-cue").last().innerText(), /左转/);
    await page.waitForTimeout(450);
    await shot("different-directions");
    // An explicit departure for one trip must not overwrite the saved location.
    await page.locator(".composer-input textarea").fill(question);
    await page.locator(".send-button").tap();
    await last.filter({ hasText: "背对东6107，右转" }).waitFor();
    assert.equal(await last.locator(".route-action").count(), 2);
    assert.equal(await page.locator(".turn").count(), 3);
    await action.tap();
    await page.getByText("要去这里吗？", { exact: true }).waitFor();
    await page.route("**/shuangli/passages", (r) =>
      r.fulfill({
        json: {
          data: {
            ...version,
            passageRevision: version.passageRevision + 1,
            targets: {},
            closed: { [edgeKey(1, "6110-approach", "wc-east-men-approach")]: "临时检修" },
          },
        },
      }),
    );
    await page.getByText("确认", { exact: true }).last().tap();
    // The east corridor closes while the confirmation dialog is open.
    await last.locator(".place-link").filter({ hasText: "西女厕" }).waitFor();
    assert.equal(await page.getByText("开始导航", { exact: true }).count(), 0);
    await action.tap();
    await page.getByText("确认", { exact: true }).last().tap();
    await page.getByText("开始导航", { exact: true }).first().waitFor();
    assert.equal(calls, 0);
    assert.deepEqual(errors, []);
    console.log(
      "三级地图、免缩放选房、整层门牌、问路补定位、取消、临时封路重选和确认路线通过，模型请求为零",
    );
  } catch (error) {
    console.error(errors, (await page.locator("body").innerText()).slice(-450));
    await shot("failure");
    throw error;
  } finally {
    await page.close();
  }
}
