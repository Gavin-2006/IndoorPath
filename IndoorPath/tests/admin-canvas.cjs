const assert = require("node:assert/strict");

// Use real pointer events and screen coordinates from the SVG so zoom and panning
// cannot accidentally change which wall the test manipulates.
module.exports = function canvasChecks(page, click, layout) {
  const svg = page.locator(".floor-canvas");
  const panel = page.locator(".room-inspector");
  const property = (name) => panel.getByLabel(name, { exact: true });
  const coord = async ([x, z]) =>
    svg.evaluate(
      (el, [x, z]) => {
        const p = new DOMPoint(x, z).matrixTransform(el.getScreenCTM());
        return { x: p.x, y: p.y };
      },
      [x, z],
    );
  const pointer = async (pos) => {
    const { x, y } = await coord(pos);
    await page.mouse.click(x, y);
  };
  async function drag(from, to) {
    const a = await coord(from),
      b = await coord(to);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 10 });
    await page.mouse.up();
  }
  async function save() {
    const saved = page.waitForResponse(
      (r) => r.request().method() === "PATCH" && r.url().includes("/rooms?edit="),
    );
    await click("保存到草稿");
    const response = await saved;
    const result = await response.json();
    assert.equal(response.status(), 200, result.message);
    await page.getByText("已同步草稿", { exact: true }).waitFor();
    return result.data.rooms;
  }
  async function populate(floor, code) {
    await svg.waitFor();
    await page
      .locator(".studio-board .floorbar .on")
      .getByText(floor + "F")
      .waitFor();
    assert.equal(await page.locator("dialog[open]").count(), 0);
    await click("画房间");
    await drag([3, 1], [7, 1]);
    await page.getByText(/按住并拖出/).waitFor();
    await drag([3, 1], [7, 7]);
    await property("房间号").fill(code);
    await property("名称").fill("测试室");
    await panel.locator("summary").click();
    await click("现场查看", panel);
    assert.equal(await property("资料来源").inputValue(), "现场查看");
    await property("用途待确认").uncheck();
    await property("房间用途").fill("   ");
    await click("保存到草稿");
    await page.getByText(/请填写房间用途/).waitFor();
    await property("房间用途").fill("  实验教学  ");
    await click("房门");
    await pointer([5, 1]);
    assert.equal(await panel.locator("[name=anchor]").inputValue(), "hall");
    const [room] = await save();
    assert.equal(room.doorSide, "north");
    assert.ok(Math.abs(room.width - 4) < 0.1 && Math.abs(room.depth - 6) < 0.1);
    assert.equal(room.purpose, "实验教学");
    assert.equal(room.code, code);
    if (floor === 9) await facilities(floor);
    console.log(floor + "F 画房、用途校验和房门连接通过");
  }
  async function mapGestures() {
    const view = () => svg.getAttribute("viewBox");
    const initial = await view();
    const point = svg.locator('[data-point-id="西6104-approach"]');
    const room = svg.locator(".piece polygon").filter({ hasText: "西6104" });
    const form = page.locator(".point-inspector");
    await point.click();
    assert.equal(await form.locator("[name=pointName]").inputValue(), "西6104前走廊");
    await room.click();
    assert.equal(await property("房间号").inputValue(), "西6104");
    await point.click();
    await click("改绑西6104", form);
    await pointer([-55.52, -8]);
    const candidates = page.getByRole("group", { name: "选择重叠的导航点" });
    await candidates.getByText("西6103前走廊").waitFor();
    await click("西6102前走廊", candidates);
    assert.equal(await panel.locator("[name=anchor]").inputValue(), "西6102-approach");
    await click("撤销");
    assert.equal(await panel.locator("[name=anchor]").inputValue(), "西6104-approach");
    await click("还原视图");
    const center = async (el) => {
      const b = await el.boundingBox();
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    };
    const before = await center(point);
    await page.mouse.move(before.x, before.y);
    await page.mouse.wheel(0, -100);
    await page.waitForFunction(
      (initial) =>
        document.querySelector(".floor-canvas").getAttribute("viewBox") !== initial,
      initial,
    );
    const after = await center(point);
    assert.ok(Math.hypot(after.x - before.x, after.y - before.y) < 1.5, "缩放偏离指针");
    await page.mouse.down({ button: "right" });
    await page.mouse.move(before.x + 50, before.y, { steps: 4 });
    await page.mouse.up({ button: "right" });
    const content = svg.locator(".floor-content");
    assert.doesNotMatch(await content.getAttribute("transform"), /^rotate\(0 /);
    const rotated = await center(point);
    await page.mouse.move(rotated.x, rotated.y);
    await page.mouse.down();
    await page.mouse.move(rotated.x + 10, rotated.y + 14, { steps: 4 });
    await page.mouse.up();
    const moved = await center(point);
    assert.ok(
      Math.hypot(moved.x - rotated.x - 10, moved.y - rotated.y - 14) < 1.5,
      "旋转后移点偏离指针",
    );
    await click("撤销");
    await click("还原视图");
    assert.equal(await view(), initial);
    assert.match(await content.getAttribute("transform"), /^rotate\(0 /);
    assert.equal(await page.locator(".save-strip button").isDisabled(), true);
    console.log("房间与导航点直接切换、改绑撤销、指针缩放及旋转移点通过");
  }
  async function width() {
    const item = svg.locator(".piece polygon").filter({ hasText: "东6210" });
    await item.click();
    const before = await property("宽度").inputValue();
    const depth = await property("进深").inputValue();
    for (const side of ["e", "w"]) {
      const rect = await svg.locator("[data-handle=" + side + "]").boundingBox();
      const x = rect.x + rect.width / 2,
        y = rect.y + rect.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + (side === "e" ? -13 : 13), y, { steps: 6 });
      await page.mouse.up();
      assert.ok(+(await property("宽度").inputValue()) < +before);
      assert.equal(await property("进深").inputValue(), depth);
      await click("撤销");
      assert.equal(await property("宽度").inputValue(), before);
    }
    await click("本层房间");
  }
  async function facilities(floor) {
    const place = async (name, a, b) => {
      await click("设施", page.locator(".drawing-tools"));
      await click(name, page.locator(".object-menu"));
      if (b) await drag(a, b);
      else await pointer(a);
      assert.equal(await property("名称").inputValue(), name);
    };
    await place("楼梯", [10, 1], [14, 10]);
    await click("→ 东", panel);
    const w = Number(await property("宽度").inputValue());
    assert.ok(w > 8);
    await layout("canvas-stairs");
    await place("电梯", [-5, -5], [-1, 0]);
    await click("解除绑定", panel);
    await click("地图选点", panel);
    await svg.locator('[data-start="lift"]').click();
    const node = svg.locator('[data-node="lift"]');
    await drag([0, 0], [1, 0]);
    assert.ok(Math.abs(Number(await node.getAttribute("cx")) - 1) < 0.1);
    await click("撤销");
    assert.equal(Number(await node.getAttribute("cx")), 0);
    await click("重做");
    await place("饮水机", [6, 12]);
    await click("还原视图");
    await place("垃圾桶", [11, 16]);
    await click("还原视图");
    await click("复制设施");
    await click("删除设施");
    await click("撤销");
    await click("重做");
    await click("还原视图");
    await save();
    await page.reload();
    await svg.waitFor();
    assert.equal(await page.locator(".floorbar .on").innerText(), floor + "F");
    await svg.locator('[data-kind="stairs"][data-facing="east"]').waitFor();
    for (const kind of ["lift", "stairs", "water-dispenser", "bin"])
      assert.equal(await svg.locator('[data-kind="' + kind + '"]').count(), 1, kind);
    await svg.locator('[data-id^="@lift:"]').click();
    assert.ok(Math.abs(Number(await node.getAttribute("cx")) - 1) < 0.1);
    await svg.locator('[data-id^="@stairs:"]').click();
    assert.equal(Number(await property("宽度").inputValue()), w);
    await click("旋转设施");
    await svg.locator('[data-kind="stairs"][data-facing="south"]').waitFor();
    await click("撤销");
    await click("本层设施");
    await layout("canvas-facilities");
    console.log(floor + "F 新增设施、朝向、复制删除、撤销重做和保存回读通过");
  }
  async function sketch() {
    // Draw inside the shorter 2F plan and leave room below for resizing.
    await click("折线");
    for (const pos of [
      [12, 20],
      [24, 20],
      [24, 24],
      [32, 24],
      [32, 29],
      [12, 29],
    ])
      await pointer(pos);
    await click("闭合");
    await property("房间号").fill("东6298");
    await property("名称").fill("转角教室");
    await panel.getByText(/门外连线穿过/).waitFor();
    await click("定位房间");
    await layout("canvas-corner");
    await click("还原视图");
    await drag([16, 23], [18, 25]);
    await click("定位房间");
    const handle = page.locator("[data-handle=se]");
    const sizeBefore = Number(await property("宽度").inputValue());
    const box = await handle.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 18, box.y + box.height / 2 + 12, {
      steps: 4,
    });
    await page.mouse.up();
    assert.ok(Number(await property("宽度").inputValue()) > sizeBefore);
    await click("撤销");
    assert.equal(Number(await property("宽度").inputValue()), sizeBefore);
    await click("重做");
    assert.ok(Number(await property("宽度").inputValue()) > sizeBefore);
    await click("房门");
    await pointer([19, 22]);
    await click("复制房间");
    await property("房间号").fill("东6297");
    await click("删除房间");
    await click("撤销");
    assert.equal(await property("房间号").inputValue(), "东6297");
    await click("重做");
    await click("1F");
    await click("继续编辑");
    await page.locator(".floorbar .on").getByText("2F").waitFor();
    await click("立体预览");
    assert.equal(
      await page
        .locator(".studio .block.selectable title")
        .filter({ hasText: "东6298" })
        .count(),
      2,
    );
    await layout("canvas-preview");
    await click("返回编辑");
    const result = await save();
    const l = result.find((r) => r.code === "东6298");
    assert.ok(l && l.outline.length === 6 && l.parts.length === 2);
    assert.ok(Math.abs(l.doorX - 19) < 0.3);
    assert.equal(l.doorSide, "north");
    assert.ok(!result.some((r) => r.code === "东6297"));
    await page.reload();
    await svg.waitFor();
    assert.equal(await page.locator(".floorbar .on").innerText(), "2F");
    const reread = page.locator(".piece polygon").filter({ hasText: "东6298" });
    assert.equal((await reread.getAttribute("points")).split(" ").length, 6);
    await page.locator(".roomlist button").filter({ hasText: "东6298" }).click();
    assert.equal(await property("名称").inputValue(), "转角教室");
    await click("删除房间");
    const remaining = await save();
    assert.ok(!remaining.some((r) => r.code === "东6298"));
    console.log(
      "转角绘制、拖动、缩放、移门、复制删除、撤销重做、离开提醒、立体预览及重载回读通过",
    );
  }
  async function edit() {
    await page.getByPlaceholder("搜索房间号、名称或用途").fill("东6207");
    await page.locator(".roomlist button").first().click();
    await layout("canvas-selected");
    assert.ok(await property("有房间号").isChecked());
    await property("有房间号").uncheck();
    assert.equal(await property("地图简称").inputValue(), "东6207");
    await property("有房间号").check();
    await panel.locator("summary").click();
    await property("已到现场核对").check();
    assert.equal(await property("房间用途").inputValue(), "报告厅");
    await property("用途待确认").check();
    assert.ok(await property("房间用途").isDisabled());
    await panel.getByText(/保存后将清除原用途/).waitFor();
    await property("名称").fill("报告厅联调验证");
    await property("房间号").fill("东6209");
    await click("保存到草稿");
    await page.getByText(/本层已用过/).waitFor();
    await property("房间号").fill("东6207");
    await page.route(
      "**/rooms?edit=*",
      (route) =>
        route.fulfill({
          status: 409,
          contentType: "application/json",
          body: JSON.stringify({ error: "conflict" }),
        }),
      { times: 1 },
    );
    await click("保存到草稿");
    await page.getByText(/其他人已更新/).waitFor();
    assert.equal(await property("名称").inputValue(), "报告厅联调验证");
    await save();
    console.log("画布修改、房间号查重、版本冲突保留输入通过");
  }
  async function door() {
    await svg.waitFor();
    await layout("canvas-door");
    await click("房门");
    assert.equal(await page.locator("[data-handle]").count(), 0);
    assert.match(await page.locator(".drawing-hint").innerText(), /西6102前走廊/);
    await pointer([-46, -9.8]);
    await page.getByText(/请在选中房间的墙边/).waitFor();
    assert.equal(await property("房间号").inputValue(), "西6102");
    assert.equal(await page.locator(".save-strip button").isDisabled(), true);
    await pointer([-54, -9.7]);
    assert.equal(
      await panel.locator("select[name=anchor]").inputValue(),
      "西6102-approach",
    );
    assert.equal(await page.locator("[data-door]").count(), 0);
    await drag([-54, -9.7], [-54, -10.8]);
    assert.ok(Number(await property("进深").inputValue()) < 7.5);
    await click("撤销");
    assert.equal(Number(await property("进深").inputValue()), 8);
    await click("撤销");
    assert.equal(await page.locator(".save-strip button").isDisabled(), true);
    await click("重做");
    const rooms = await save();
    const changed = rooms.find((r) => r.code === "西6102");
    assert.ok(Math.abs(changed.doorX + 54) < 0.1);
    assert.equal(changed.doorZ, -9.7);
    assert.equal(changed.anchor, "西6102-approach");
    await page.reload();
    await svg.waitFor();
    assert.equal(await property("房间号").inputValue(), "西6102");
    const door = await page.locator(".selection line").first().getAttribute("x1");
    assert.ok(Math.abs(Number(door) + 54) < 0.1);
    console.log("采集员画布调门、保存和回读通过");
  }
  return { populate, sketch, edit, door, width, mapGestures };
};
