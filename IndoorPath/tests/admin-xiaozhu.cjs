const assert = require("node:assert/strict");
const { resolve } = require("node:path");

module.exports = async function checkAssistant(page, click, logout, login, password) {
  const base = "/api/indoorpath/v1";
  const root = "/admin/publications/shuangli";
  const get = async (path) => {
    const response = await page.request.get(new URL(base + path, page.url()).href, {
      headers: { "X-Admin-Request": "1" },
    });
    if (response.status() === 404) return null;
    assert.equal(response.status(), 200);
    return (await response.json()).data;
  };
  const panel = page.locator(".xz-panel");
  const toggle = panel.getByRole("switch");
  const prompt = panel.locator("textarea");
  const latest = panel.locator(".xz-turn").last();
  const open = async () => {
    await page.locator(".xz-launch").click();
    await prompt.waitFor();
    assert.equal(await toggle.getAttribute("aria-checked"), "false");
  };
  const enable = async () => {
    await toggle.click();
    await panel.locator("[role=switch][aria-checked=true]").waitFor();
  };
  const ready = async () => {
    await panel.locator("[role=switch]:enabled").waitFor();
    assert.equal(
      await panel.locator(".xz-error").count(),
      0,
      (await panel.locator(".xz-error").allInnerTexts()) + "",
    );
  };
  const send = async (text) => {
    await prompt.fill(text);
    await click("发送", panel);
    await ready();
    console.log("小筑", text, (await latest.innerText()).slice(0, 85));
  };
  const undo = async () => {
    await click("撤销", latest);
    await ready();
    await latest.getByText("已撤销本次操作").waitFor();
  };
  const capture = async (name) => {
    if (!process.env.XIAOZHU_CAPTURE) return;
    await page.waitForTimeout(370);
    await page.screenshot({ path: resolve(process.env.XIAOZHU_CAPTURE, name + ".png") });
  };
  const draft = () => get(root + "/draft");
  const roam = () => get(root + "/roam");
  const roomName = async () =>
    (await draft()).map.floors.flatMap((f) => f.rooms).find((r) => r.code === "西6102")
      .name;
  const pasteImage = async (picture) => {
    await prompt.evaluate(async (el, encoded) => {
      const transfer = new DataTransfer();
      const blob = encoded
        ? Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))
        : await new Promise((resolve) =>
            document.createElement("canvas").toBlob(resolve),
          );
      transfer.items.add(new File([blob], "image.png", { type: "image/png" }));
      el.dispatchEvent(
        new ClipboardEvent("paste", {
          clipboardData: transfer,
          bubbles: true,
          cancelable: true,
        }),
      );
    }, picture?.toString("base64"));
    await panel.locator(".xz-attachment").getByText("image.png").waitFor();
  };
  let writes = 0,
    asks = 0;
  page.on("request", (r) => {
    if (r.url().endsWith("/xiaozhu/actions") && r.method() === "POST") writes++;
    if (r.url().endsWith("/xiaozhu/ask")) asks++;
  });
  try {
    await open();
    await prompt.fill("识别楼层图");
    await pasteImage();
    assert.equal(await prompt.inputValue(), "识别楼层图");
    await click("移除附件", panel);
    await prompt.fill("");
    await capture("desktop");
    assert.equal(await draft(), null);
    await send("巡检七楼");
    assert.match(await latest.innerText(), /7F|7 楼|7楼/);
    await capture("inspect");
    await send("巡检双理楼1-8楼的地图、导航、漫游和Wi-Fi定位");
    const summary = await latest.innerText();
    assert.match(summary, /1F、2F、3F、4F、5F、6F、7F、8F/);
    assert.match(summary, /162 个目的地/);
    assert.match(summary, /2430\/2430/);
    assert.match(summary, /134 个换层方向/);
    assert.match(summary, /优先补采 2F、5F/);
    await capture("all-floors");
    await send("检查跨楼层通道");
    assert.match(await latest.innerText(), /跨层通道 5\/5 条可用/);
    assert.equal(await toggle.getAttribute("aria-checked"), "false");
    await send("新建草稿");
    assert.equal(await draft(), null);
    assert.equal(writes, 0);
    await enable();
    await click("执行这项操作", latest);
    await ready();
    assert.ok(await draft());
    await undo();
    assert.equal(await draft(), null);
    await send("新建草稿");
    assert.ok(await draft());
    const receiptIndex = (await panel.locator(".xz-receipt").count()) - 1;
    const original = await roomName();
    await send("把西6102的名称改为小筑会议室");
    assert.equal(await roomName(), "小筑会议室");
    await capture("written");
    await undo();
    assert.equal(await roomName(), original);
    await click("撤销", panel.locator(".xz-receipt").nth(receiptIndex));
    await ready();
    assert.equal(await draft(), null);
    await send("新建草稿");
    const beforeImport = writes;
    await panel.locator("input[type=file]").setInputFiles({
      name: "门牌.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("门牌号,名称\n西6102,示例咨询室\n6102,不可写入"),
    });
    await send("把西6102的名称改为不应写入");
    assert.equal(writes, beforeImport);
    assert.equal(await roomName(), original);
    await click("写入草稿", latest);
    await ready();
    assert.equal(await roomName(), "示例咨询室");
    await undo();
    assert.equal(await roomName(), original);
    await send("关闭三楼漫游");
    assert.deepEqual((await roam()).closedFloors, [3]);
    await undo();
    assert.deepEqual((await roam()).closedFloors, []);
    await send("关闭 B 梯漫游");
    assert.deepEqual((await roam()).closedLinks, ["lift-b"]);
    await undo();
    assert.deepEqual((await roam()).closedLinks, []);
    await send("临时封闭中央电梯 B，原因是检修");
    const closures = async () =>
      (await get("/public/buildings/shuangli/passages")).closed;
    assert.equal((await closures())["connector:central-lift-b"], "检修");
    await undo();
    assert.equal((await closures())["connector:central-lift-b"], undefined);
    const n = writes;
    await send("打开七楼地图");
    await panel.locator(".xz-context").filter({ hasText: "7F" }).waitFor();
    await click("撤销", latest);
    await panel.locator(".xz-context").filter({ hasText: "1F" }).waitFor();
    assert.equal(writes, n);
    await click("新对话", panel);
    await send("打开漫游管理");
    await page.locator(".roam canvas").waitFor();
    const preview = page.locator(".roam");
    const stairImage = async (id, label) => {
      await click("查看 1F " + label + "落点", preview);
      await panel.locator(".xz-selection").filter({ hasText: label }).waitFor();
      return preview.locator("canvas").screenshot({
        path:
          process.env.XIAOZHU_CAPTURE &&
          resolve(process.env.XIAOZHU_CAPTURE, id + ".png"),
      });
    };
    const hallImage = await stairImage("hall", "门厅弧形楼梯");
    const fullHallImage = await page.screenshot({
      path:
        process.env.XIAOZHU_CAPTURE &&
        resolve(process.env.XIAOZHU_CAPTURE, "full-hall.png"),
    });
    const canvas = preview.locator("canvas");
    await canvas.press("ArrowLeft");
    await canvas.press("ArrowLeft");
    const turned = await canvas.screenshot({
      path:
        process.env.XIAOZHU_CAPTURE && resolve(process.env.XIAOZHU_CAPTURE, "turned.png"),
    });
    assert.ok(!hallImage.equals(turned));
    for (let i = 0; i < 5; i++) await canvas.press("ArrowLeft");
    const sideView = await canvas.screenshot({
      path:
        process.env.XIAOZHU_CAPTURE &&
        resolve(process.env.XIAOZHU_CAPTURE, "side-view.png"),
    });
    const westImage = await stairImage("west", "西区楼梯");
    assert.ok(!hallImage.equals(westImage));
    const both = await page.evaluate(
      async (images) => {
        const frames = await Promise.all(
          images.map(async (encoded) => {
            const img = new Image();
            img.src = "data:image/png;base64," + encoded;
            await img.decode();
            return img;
          }),
        );
        const canvas = document.createElement("canvas");
        canvas.width = frames[0].width + frames[1].width;
        canvas.height = frames[0].height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(frames[0], 0, 0);
        ctx.drawImage(frames[1], frames[0].width, 0);
        return canvas.toDataURL().split(",")[1];
      },
      [hallImage.toString("base64"), westImage.toString("base64")],
    );
    const example = "这个楼梯的落点往后挪一米";
    await page.setViewportSize({ width: 390, height: 844 });
    // The current view is deliberately the other stair, and both files have the same name.
    await pasteImage(hallImage);
    await send(example);
    assert.match(await latest.innerText(), /图中是 1F 门厅弧形楼梯/);
    await latest.locator(".xz-question img").waitFor();
    assert.equal(await latest.locator(".xz-option").count(), 0);
    assert.equal(asks, 0);
    assert.doesNotMatch(await latest.innerText(), /只读/);
    await latest.getByText(/落点已后移 1 米/).waitFor();
    assert.equal(writes, n + 1);
    const publicWalk = () => get("/public/buildings/shuangli/roam");
    const published = await publicWalk();
    assert.deepEqual(published.landingOffsetsCm, { "1/hall": 100 });
    const version = "漫游设置第 " + published.revision + " 版";
    assert.ok((await latest.innerText()).includes(version));
    assert.ok((await page.locator(".roam .bar").innerText()).includes(version));
    await panel.locator(".xz-selection").filter({ hasText: "门厅弧形楼梯" }).waitFor();
    await capture("landing-done");
    await page.setViewportSize({ width: 1370, height: 850 });
    await page.locator(".roam").getByText("查看落点 · 后移 1 米").waitFor();
    await capture("landing-preview");
    await undo();
    assert.deepEqual((await publicWalk()).landingOffsetsCm, {});
    await pasteImage(westImage);
    await send(example);
    assert.match(await latest.innerText(), /图中是 1F 西区楼梯/);
    assert.equal(writes, n + 2);
    assert.deepEqual((await publicWalk()).landingOffsetsCm, { "1/west": 100 });
    await capture("west-done");
    await undo();
    await toggle.click();
    await pasteImage(fullHallImage);
    await send(example);
    assert.match(await latest.innerText(), /图中是 1F 门厅弧形楼梯/);
    await latest.getByText(/仅预览/).waitFor();
    await capture("whole-page-preview");
    await pasteImage(turned);
    await send("把截图里这处楼梯的落点向后调1米");
    assert.match(await latest.innerText(), /图中是 1F 门厅弧形楼梯/);
    await latest.getByText(/仅预览/).waitFor();
    await capture("turned-preview");
    assert.equal(writes, n + 2);
    assert.equal(asks, 0);
    assert.doesNotMatch(
      await page.evaluate(
        () => sessionStorage.getItem("indoorpath-xiaozhu-conversations-v1") || "",
      ),
      /data:image|thumbnail|blob:/,
    );
    assert.deepEqual((await publicWalk()).landingOffsetsCm, {});
    await enable();
    await pasteImage(Buffer.from(both, "base64"));
    await send(example);
    assert.equal(asks, 0);
    assert.equal(writes, n + 2);
    assert.equal(await latest.locator(".xz-option img").count(), 2);
    await capture("ambiguous");
    await click("调整 1F 西区楼梯", latest);
    await ready();
    assert.deepEqual((await publicWalk()).landingOffsetsCm, { "1/west": 100 });
    await undo();
    assert.deepEqual((await publicWalk()).landingOffsetsCm, {});
    await pasteImage();
    await send(example);
    assert.equal(asks, 0);
    assert.equal(writes, n + 3);
    const visionUrl = "**/admin/xiaozhu/ask";
    let recognized = "";
    const classify = async (route) => {
      const body = route.request().postDataJSON();
      assert.equal(body.stairFloor, 1);
      assert.equal(body.stairReferences, true);
      assert.match(body.image, /^data:image\/jpeg;base64,/);
      assert.equal(body.history, undefined);
      assert.equal(body.permit, undefined);
      await route.fulfill({
        json: {
          requestId: "stub",
          data: {
            stair: recognized,
            command: { kind: "DRAFT" },
            offsetCm: -25,
            reply: "关闭七楼漫游",
          },
        },
      });
    };
    await page.route(visionUrl, classify);
    await pasteImage(sideView);
    await send(example);
    assert.equal(asks, 1);
    assert.equal(writes, n + 3);
    await latest.getByRole("button", { name: "调整 1F 西区楼梯" }).waitFor();
    await capture("landing-pick");
    recognized = "hall";
    await pasteImage(sideView);
    await send(example);
    assert.equal(asks, 2);
    assert.equal(writes, n + 4);
    assert.deepEqual((await publicWalk()).landingOffsetsCm, { "1/hall": 100 });
    await undo();
    await page.unroute(visionUrl, classify);
    await send("打开楼层地图");
    await click("新对话", panel);
    console.log("同名不同图的楼梯识别、识图回退、未授权只预览、访客回读与撤销通过");
    await page.route("**/admin/xiaozhu/ask", async (route) => {
      assert.equal(route.request().postDataJSON().actionsEnabled, true);
      await new Promise((resolve) => setTimeout(resolve, 950));
      await route
        .fulfill({
          json: {
            requestId: "stub",
            data: {
              reply: "我可以帮你核对门牌和查看楼层。",
              suggestion: "关闭三楼漫游",
              tool: "",
              rows: [],
              command: { kind: "DRAFT" },
            },
          },
        })
        .catch(() => {});
    });
    await prompt.fill("你能帮我做什么");
    await prompt.press("Enter");
    await panel.locator(".xz-thinking").waitFor();
    await capture("thinking");
    await click("停止回答", panel);
    await ready();
    assert.match(await latest.innerText(), /已停止/);
    await send("你能帮我做什么");
    await click("填入建议操作", panel);
    assert.equal(await prompt.inputValue(), "关闭三楼漫游");
    assert.equal(writes, n + 4);
    await click("关闭小筑", panel);
    await panel.waitFor({ state: "detached" });
    await open();
    await click("新对话", panel);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('.xz-panel[role="dialog"]').waitFor();
    await capture("phone");
    assert.ok(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
    assert.equal(await panel.getAttribute("role"), "dialog");
    await page.setViewportSize({ width: 1370, height: 850 });
    await enable();
    await page.reload();
    await page.locator(".xz-launch").waitFor();
    await open();
    await send("这个页面怎么用");
    await enable();
    await send("关闭四楼漫游");
    assert.deepEqual((await roam()).closedFloors, [4]);
    await click("关闭小筑", panel);
    await panel.waitFor({ state: "detached" });
    await open();
    await click("历史对话", panel);
    await click("查看我的操作记录", panel);
    const record = panel
      .locator(".xz-log article")
      .filter({ hasText: "已关闭漫游 · 4F" })
      .first();
    await record.waitFor();
    assert.equal(await record.getByRole("button", { name: "撤销" }).isDisabled(), true);
    await enable();
    await click("撤销", record);
    await ready();
    assert.deepEqual((await roam()).closedFloors, []);
    await click("关闭小筑", panel);
    await logout();
    await login("review", password);
    await open();
    assert.equal(await panel.locator(".xz-turn").count(), 0);
    console.log(
      "小筑权限、执行、撤销、页面恢复、停止回答、建议隔离、移动端及登录隔离通过",
    );
  } catch (e) {
    await capture("failure");
    console.log("Assistant state", (await panel.allInnerTexts()).join(" ").slice(-450));
    throw e;
  }
};
