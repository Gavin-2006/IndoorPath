const assert = require("node:assert/strict");

// Shares the isolated H2 and browser setup in admin-browser.cjs.
module.exports = async function batches({
  page,
  click,
  nav,
  row,
  dialog,
  field,
  complete,
  layout,
  password,
}) {
  const select = (name) => row(name).getByRole("checkbox").check();
  const bar = page.locator(".batch-bar");
  const marked = page.locator("tbody .batch-checked");
  const review = dialog.locator(".batch-review");
  const countSelected = async (n) => {
    await bar.getByText(new RegExp("已选 " + n + " [人项]")).waitFor();
  };
  await nav("校内人员管理");
  await click("批量导入");
  const ids = Array.from({ length: 43 }, (_, i) => "88800" + (10 + i));
  await dialog.locator("textarea").fill(ids.join("\n"));
  await complete();
  await page.getByText(/新增 43 人/).waitFor();
  await page.getByLabel("搜索学号或工号").fill("88800");
  await page.getByLabel("筛选登录状态").selectOption("NEW");
  await page.getByText("共 43 人", { exact: true }).waitFor();
  await click("按名单勾选");
  await field("学号或工号").fill(
    ["学号", ids[2], ids[3], ids[2], "00000000", "非编号"].join("\n"),
  );
  await click("匹配编号", dialog);
  await dialog.getByText("已匹配 2 人，未找到 1 个编号").waitFor();
  await dialog.getByText(/已合并重复编号.*8880012/).waitFor();
  await dialog.getByText(/未找到.*00000000/).waitFor();
  await dialog.getByText(/已排除.*非编号/).waitFor();
  await layout("batch-match");
  await click("勾选 2 人", dialog);
  await countSelected(2);
  assert.equal(await marked.count(), 2);
  await click("批量重置密码");
  assert.equal(await review.innerText(), ids[2] + "、" + ids[3]);
  await click("取消", dialog);
  await click("按名单勾选");
  await dialog.locator('input[type="file"]').setInputFiles({
    name: "学号.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("学号\r\n" + ids[4]),
  });
  await click("匹配编号", dialog);
  await dialog.getByLabel("保留之前勾选的 2 人").check();
  await click("勾选 3 人", dialog);
  await countSelected(3);
  await click("清空选择");
  await select(ids[0]);
  await click("下一页");
  await select(ids[21]);
  await countSelected(2);
  await click("批量重置密码");
  assert.match(await review.innerText(), new RegExp(ids[0] + "、" + ids[21]));
  await click("取消", dialog);
  await countSelected(2);
  await click("全选匹配的 43 人");
  await countSelected(43);
  assert.equal(await marked.count(), 20);
  await bar.getByLabel("全选本页").uncheck();
  await countSelected(23);
  await layout("batch-personnel");
  await click("批量重置密码");
  assert.equal((await review.innerText()).split("、").length, 23);
  assert.ok(!(await review.innerText()).includes(ids[21]));
  await layout("batch-reset");
  const result = page.waitForResponse((r) => r.url().endsWith("/personnel/reset-batch"));
  await complete();
  assert.equal((await (await result).json()).data, 23);
  await page.getByText("共 20 人", { exact: true }).waitFor();
  assert.equal(await marked.count(), 0);
  await page.getByLabel("筛选登录状态").selectOption("RESET");
  await page.getByText("共 23 人", { exact: true }).waitFor();
  await page.reload();
  await page.getByText("共 23 人", { exact: true }).waitFor();
  assert.equal(await page.getByLabel("筛选登录状态").inputValue(), "RESET");
  console.log("粘贴和上传名单、跨页勾选、全选后排除一页、批量重置密码通过");
  await click("批量导入");
  const large = Array.from(
    { length: 5000 },
    (_, i) => "990" + String(i).padStart(4, "0"),
  );
  await dialog.locator('input[type="file"]').setInputFiles({
    name: "学号.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(large.join("\n")),
  });
  await dialog.getByText(/已识别学生 5000 人/).waitFor();
  await complete();
  await page.getByText(/新增 5000 人/).waitFor();
  await page.getByLabel("搜索学号或工号").fill("990");
  await page.getByText("共 5000 人", { exact: true }).waitFor();
  await click("全选匹配的 5000 人");
  await countSelected(5000);
  await click("批量重置密码");
  assert.deepEqual((await review.textContent()).split("、"), large);
  await complete();
  await page.getByLabel("筛选登录状态").selectOption("RESET");
  await page.getByLabel("搜索学号或工号").clear();
  await page.getByText("共 5023 人", { exact: true }).waitFor();
  await page.getByLabel("搜索学号或工号").fill("990");
  await page.getByText("共 5000 人", { exact: true }).waitFor();
  await click("按名单勾选");
  const picker = field("学号或工号");
  await picker.fill("学号\n旧编号");
  await picker.evaluate((el, text) => {
    el.setSelectionRange(3, el.value.length);
    const data = new DataTransfer();
    data.setData("text/plain", text);
    el.dispatchEvent(
      new ClipboardEvent("paste", {
        clipboardData: data,
        bubbles: true,
        cancelable: true,
      }),
    );
  }, large.join("\r\n"));
  assert.equal(await picker.inputValue(), "学号\n" + large.join("\n"));
  await click("匹配编号", dialog);
  await dialog.getByText("已匹配 5000 人，未找到 0 个编号").waitFor();
  await click("勾选 5000 人", dialog);
  await countSelected(5000);
  await click("清空选择");
  console.log("5000 人整批密码重置、状态核对和粘贴匹配通过");
  await nav("通道管理");
  const type = page.getByLabel("通道类型"),
    condition = page.getByLabel("通行状态");
  const selectPassages = () => bar.getByLabel("全选可操作项").check();
  await row("中央电梯 B").getByRole("checkbox").waitFor();
  assert.equal(await row("双理楼出口").getByRole("checkbox").count(), 0);
  await type.selectOption("floor");
  await select("3F 整层");
  await type.selectOption("lift");
  await select("中央电梯 B");
  await countSelected(2);
  await layout("batch-passages");
  await click("批量封闭 (2)");
  await dialog.getByText(/涉及整层导航/).waitFor();
  assert.equal(await review.locator("li").count(), 2);
  assert.ok(await dialog.locator(".primary").isDisabled());
  await click("施工封路", dialog);
  await layout("batch-emergency");
  await complete();
  await row("中央电梯 B").getByText("紧急封闭", { exact: true }).waitFor();
  await condition.selectOption("emergency");
  await type.selectOption("");
  await page.reload();
  await row("3F 整层").getByText("紧急封闭", { exact: true }).waitFor();
  assert.equal(await page.locator("tbody tr").count(), 2);
  await click("封闭记录");
  assert.equal(await dialog.locator(".event").count(), 2);
  await click("关闭", dialog);
  await selectPassages();
  await click("批量解除 (2)");
  await click("施工结束", dialog);
  await complete();
  await page.getByText("暂无符合条件的通道").waitFor();
  await click("清空筛选");
  await row("中央电梯 B").getByText("开放", { exact: true }).waitFor();
  await click("新建草稿");
  await complete();
  await row("中央电梯 B").getByRole("button", { name: "发布后封闭" }).waitFor();
  await select("中央电梯 B");
  await type.selectOption("edge");
  await page.locator("tbody input[type=checkbox]").first().check();
  await click("批量封闭 (2)");
  await field("封闭原因").fill("批量检修");
  await complete();
  await row("批量检修").waitFor();
  await type.selectOption("");
  await condition.selectOption("closed");
  await page.getByLabel("搜索通道").fill("批量检修");
  assert.equal(await page.locator("tbody tr").count(), 2);
  await selectPassages();
  await click("批量开放 (2)");
  assert.equal(await dialog.locator("input").count(), 0);
  await complete();
  await page.getByText("暂无符合条件的通道").waitFor();
  console.log("即时批量封闭和解除、历史记录、草稿混合通道封闭和开放通过");
  await nav("地点资料");
  for (const text of ["批量清理别名甲", "批量清理别名乙"]) {
    await click("新增资料");
    await dialog.getByPlaceholder("输入房间号或名称查找").fill("东6207");
    await dialog.locator(".place-options button").filter({ hasText: "东6207" }).click();
    await dialog.locator("textarea").fill(text);
    await complete();
    await row(text).waitFor();
  }
  await page.getByLabel("搜索地点资料").fill("批量清理");
  await bar.getByLabel("全选筛选结果").check();
  await click("批量删除");
  assert.equal(await review.locator("li").count(), 2);
  await complete();
  await page.getByText("没有匹配的记录").waitFor();
  await page.getByLabel("搜索地点资料").clear();
  await row("饮水机").waitFor();
  await nav("账号管理");
  await row("review").waitFor();
  assert.equal(await row("review").getByRole("checkbox").count(), 0);
  for (const name of ["batch_a", "batch_b"]) {
    await click("添加账号");
    await field("账号").fill(name);
    await field("初始密码").fill(password);
    await field("确认初始密码").fill(password);
    await complete();
    await row(name).waitFor();
  }
  await bar.getByLabel("全选筛选结果").check();
  await countSelected(2);
  await click("批量停用");
  await layout("batch-accounts");
  await complete();
  await row("batch_a").getByText("已停用").waitFor();
  await row("batch_b").getByText("已停用").waitFor();
  await bar.getByLabel("全选筛选结果").check();
  await click("批量启用");
  await complete();
  await row("batch_a").getByText("正常").waitFor();
  await row("batch_b").getByText("正常").waitFor();
  console.log("资料批量删除、账号批量启停与本人保护通过");
};
