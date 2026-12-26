const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { randomBytes, randomUUID } = require("node:crypto");
const { mkdirSync, mkdtempSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { spawn } = require("node:child_process");
const { createInterface } = require("node:readline");
const { resolve } = require("node:path");
const { captchaTestServer, fillCaptcha } = require("./login-captcha.cjs");

// Run only against the newly spawned H2 backend. Never reuse the current dev database.
(async () => {
  const setup = randomBytes(32).toString("base64url"),
    password = randomUUID();
  const dir = mkdtempSync(resolve(tmpdir(), "indoorpath-admin-"));
  mkdirSync(resolve(dir, "config"));
  const setupFile = resolve(dir, "config/admin-setup.properties");
  writeFileSync(setupFile, `indoorpath.admin.setup-code=${setup}\n`, { mode: 0o600 });
  const api = spawn(
    "java",
    [
      ...captchaTestServer(
        resolve(__dirname, "../../IndoorPath-bac/target/indoorpath-api.jar"),
      ),
      "--server.address=127.0.0.1",
      "--server.port=0",
      "--spring.profiles.active=local,mysql",
      "--spring.config.location=classpath:/",
      "--spring.datasource.url=jdbc:h2:mem:admin_test;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_ON_EXIT=FALSE",
    ],
    {
      cwd: dir,
      env: {
        PATH: process.env.PATH,
        JAVA_HOME: process.env.JAVA_HOME,
        TMPDIR: process.env.TMPDIR,
      },
      stdio: ["ignore", "pipe", "inherit"],
    },
  );
  let browser, web;
  const timeout = setTimeout(() => api.kill(), 150000);
  try {
    const port = await new Promise((ok, fail) => {
      const lines = createInterface({ input: api.stdout });
      lines.on("line", (line) => {
        const port = line.match(/Tomcat started on port (\d+)/)?.[1];
        if (port) ok(port);
      });
      api.on("error", fail);
      api.on("exit", () => fail(Error("后端未能启动")));
    });
    const { preview } = await import("vite");
    web = await preview({
      root: resolve(__dirname, "../admin"),
      configFile: false,
      build: { outDir: "../dist/admin" },
      preview: {
        host: "127.0.0.1",
        port: 0,
        proxy: {
          "/api/indoorpath/v1/": {
            target: "http://127.0.0.1:" + port,
            changeOrigin: false,
          },
        },
      },
    });
    browser = await chromium.launch({
      executablePath:
        process.env.CHROME_PATH ||
        (process.platform === "darwin"
          ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
          : undefined),
      headless: true,
    });
    const context = await browser.newContext({ viewport: { width: 1370, height: 850 } });
    const page = await context.newPage();

    const click = (name, scope = page) =>
      scope.getByRole("button", { name, exact: true }).first().click();
    const dialog = page.locator("dialog");
    const field = (name) => dialog.getByLabel(name, { exact: true });
    const row = (name) => page.locator("tbody tr").filter({ hasText: name }).first();
    const errors = [];
    const layout = require("./admin-layout.cjs")(page, errors);
    const canvas = require("./admin-canvas.cjs")(page, click, layout);
    const complete = async () => {
      await dialog.locator("footer .primary").click();
      await page.waitForFunction(
        () =>
          !document.querySelector("dialog,.progress") ||
          document.querySelector("dialog .error"),
      );
      assert.equal(
        await dialog.locator(".error").count(),
        0,
        (await dialog.locator(".error").allTextContents()) + "",
      );
    };
    const logout = async () => {
      await click("退出登录");
      await click("确认退出", dialog);
      await page.getByPlaceholder("输入账号").waitFor();
    };
    const nav = (name) => click(name, page.locator("nav"));
    const selector = page.getByLabel("选择楼宇", { exact: true });
    const rolesChecked = new Set();
    const scope = dialog.locator(".permission-scope");
    async function checkScope(role) {
      if (role === "人事专员") {
        await scope.waitFor();
        assert.deepEqual(await scope.locator("dt").allTextContents(), [
          "校内人员管理",
          "个人账号",
        ]);
        return;
      }
      const sections = ["查看数据", "个人账号"];
      if (role !== "只读人员")
        sections.push("地图草稿", "地点资料", "漫游管理", "紧急封闭");
      if (role === "管理员")
        sections.push("版本管理", "楼栋管理", "账号管理", "校内人员管理");
      await scope.waitFor();
      assert.deepEqual(await scope.locator("dt").allTextContents(), sections);
      const details = await scope.innerText();
      assert.doesNotMatch(details, /管理员|采集员|只读人员/);
      assert.match(details, /历史版本/);
      if (role !== "只读人员") {
        assert.match(details, /导入楼层地图/);
        assert.match(details, /增删改导航点与连线/);
        assert.match(details, /单部电梯/);
      } else assert.doesNotMatch(details, /增删改导航点/);
      if (role === "管理员") assert.match(details, /恢复历史地图/);
    }
    async function checkHome() {
      await page.locator(".roomlist button").first().waitFor();
      assert.equal(await selector.inputValue(), "shuangli");
      assert.equal(await page.locator("nav button:disabled").count(), 0);
      assert.equal(await page.locator(".banner").count(), 0);
      const role = await page.locator("aside .account small").innerText();
      assert.equal(
        await page.getByText("账号管理", { exact: true }).count(),
        role === "管理员" ? 1 : 0,
      );
      rolesChecked.add(role);
    }
    const login = async (u, p, personnelOnly = false) => {
      await page.getByPlaceholder("输入账号").fill(u);
      await page.getByPlaceholder("输入密码").fill(p);
      await fillCaptcha(page);
      await page.locator(".credentials button.primary").click();
      if (personnelOnly) {
        await page.locator(".personnel tbody tr").first().waitFor();
        assert.deepEqual(
          (await page.locator("nav button").allInnerTexts()).map((s) => s.trim()),
          ["校内人员管理"],
        );
        rolesChecked.add(await page.locator("aside .account small").innerText());
        return;
      }
      await checkHome();
    };
    page.setDefaultTimeout(8000);
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("http://127.0.0.1:" + web.httpServer.address().port + "/");
    const readMap = async () => {
      const response = await page.request.get(
        new URL("/api/indoorpath/v1/public/buildings/shuangli/snapshot", page.url()).href,
      );
      assert.equal(response.status(), 200);
      return (await response.json()).data;
    };
    async function populate(floor, code) {
      await click("导入地图", row(floor + "F"));
      const upload = dialog.locator("input[type=file]");
      assert.equal(await dialog.locator("textarea").count(), 0);
      await upload.setInputFiles({
        name: "bad.json",
        mimeType: "application/json",
        buffer: Buffer.from("{}"),
      });
      await dialog.getByRole("alert").waitFor();
      assert.ok(await dialog.locator(".primary").isDisabled());
      const model = JSON.stringify({
        modelId: "check" + floor,
        bounds: { minX: -10, maxX: 20, minZ: -10, maxZ: 30 },
        zones: [{ id: "east", name: "东区", x: 6, z: 2, color: "#88bbcc" }],
        corridors: [{ x: 4, z: 0, width: 8, depth: 2 }],
        nodes: [
          {
            id: "lift",
            kind: "lift",
            name: "电梯",
            zone: "east",
            x: 0,
            z: 0,
            start: true,
            disabled: false,
          },
          {
            id: "hall",
            kind: "junction",
            name: "门厅",
            zone: "east",
            x: 5,
            z: 0,
            start: false,
            disabled: false,
          },
        ],
        edges: [{ from: "lift", to: "hall" }],
      });
      await upload.setInputFiles({
        name: "楼层地图.json",
        mimeType: "application/json",
        buffer: Buffer.from(model),
      });
      await dialog.getByText(/可从电梯出发/).waitFor();
      if (floor === 1) await layout("floor-file");
      await complete();
      await canvas.populate(floor, code);
      await nav("楼层管理");
      await click("编辑", row(floor + "F"));
      if (floor !== 1) await field("开放本层导航").check();
      assert.equal(await dialog.locator("select").first().inputValue(), "lift");
      assert.ok((await dialog.locator("select").last().inputValue()).startsWith("room-"));
      if (floor === 1) await layout("floor-edit");
      await complete();
    }
    const directory = async () => {
      const response = await page.request.get(
        new URL("/api/indoorpath/v1/public/buildings", page.url()).href,
      );
      assert.equal(response.status(), 200);
      return (await response.json()).data;
    };
    const original = await readMap();
    const code = page.getByLabel("初始化码", { exact: true });
    await code.waitFor();
    await layout("setup");
    await code.fill(setup.slice(0, 30));
    await page.getByLabel("账号", { exact: true }).fill("review");
    await page.getByLabel("密码", { exact: true }).fill(password);
    await page.getByLabel("确认密码", { exact: true }).fill(password);
    await click("创建账号并登录");
    await page.getByText(/只读到 30 个字符/).waitFor();
    await code.fill(`indoorpath.admin.setup-code=${randomUUID()}`);
    await page.getByText("已输入 36 个字符").waitFor();
    await fillCaptcha(page);
    await click("创建账号并登录");
    await page.getByText(/初始化码不正确/).waitFor();
    const upload = page.locator('input[type="file"]');
    await upload.setInputFiles({
      name: "application-mysql.properties",
      mimeType: "text/plain",
      buffer: Buffer.from("other=value"),
    });
    await page.getByText(/请选择安装人员提供的管理员开通文件。/).waitFor();
    await upload.setInputFiles(setupFile);
    await page.getByText("已输入 43 个字符").waitFor();
    await fillCaptcha(page);
    await click("创建账号并登录");
    await logout();
    await login("review", password);
    if (process.env.TEST_BATCH === "1") {
      await require("./admin-batches.cjs")({
        page,
        click,
        nav,
        row,
        dialog,
        field,
        complete,
        layout,
        password,
      });
      assert.deepEqual(errors, []);
      return;
    }
    if (process.env.TEST_XIAOZHU === "1") {
      await require("./admin-xiaozhu.cjs")(page, click, logout, login, password);
      assert.deepEqual(errors, []);
      return;
    }
    const originalWalkMap = await readMap();
    await nav("漫游管理");
    await page.locator(".roam canvas").waitFor();
    const roam = page.locator(".roam");
    const opening = roam.locator("select").first();
    const locations = roam.getByRole("combobox", { name: "切换漫游位置" });
    const waitFullscreen = () =>
      page.waitForFunction(() => {
        const canvas = document.querySelector(".roam canvas");
        return (
          document.fullscreenElement?.contains(canvas) &&
          canvas.clientWidth === innerWidth &&
          canvas.clientHeight === innerHeight &&
          document.activeElement === canvas
        );
      });
    const ride = async (link, floor) => {
      if (floor === 2) {
        await click("全屏", roam);
        await waitFullscreen();
        await locations.selectOption({ label: link + " → 2F" });
      } else await click(link + "试走到" + floor + "楼", roam);
      const scrub = roam.getByLabel("换层进度");
      await scrub.waitFor();
      await click("暂停", roam);
      await scrub.fill("0.54");
      await roam.getByText("54%", { exact: true }).waitFor();
      if (floor === 2) {
        await click("退出全屏", roam);
        await page.waitForFunction(() => !document.fullscreenElement);
        assert.equal(await scrub.inputValue(), "0.54");
        assert.ok(
          await roam.getByRole("button", { name: "继续", exact: true }).isVisible(),
        );
      }
      if (process.env.ROAM_CAPTURE) {
        await page.waitForTimeout(380);
        await roam.locator(".stage").screenshot({
          path: resolve(process.env.ROAM_CAPTURE, "trip-" + floor + ".png"),
        });
      }
      await scrub.fill("0.97");
      await click("继续", roam);
      await roam
        .locator(".floors button.active")
        .filter({ hasText: floor + "F" })
        .waitFor();
      await scrub.waitFor({ state: "hidden" });
    };
    await roam
      .getByText(`已发布地图 · 第 ${originalWalkMap.manifest.building.revision} 版`)
      .waitFor();
    await roam.getByText(/默认漫游设置/).waitFor();
    // Playwright sends one keydown without OS repeat. Continued motion must come
    // from the animation loop, and leaving the canvas must stop it without a keyup.
    const walkCanvas = roam.locator(".preview-frame canvas");
    await click("西区", roam);
    assert.ok(await walkCanvas.evaluate((el) => el === document.activeElement));
    await page.keyboard.down("w");
    const walkFrame = async () => {
      await page.evaluate(
        () =>
          new Promise((resolve) => {
            let remaining = 6;
            const tick = () => (--remaining ? requestAnimationFrame(tick) : resolve());
            requestAnimationFrame(tick);
          }),
      );
      return walkCanvas.screenshot();
    };
    const walking = await walkFrame();
    assert.ok(!walking.equals(await walkFrame()), "长按 W 时应连续行走");
    await walkCanvas.blur();
    const stopped = await walkFrame();
    assert.ok(stopped.equals(await walkFrame()), "画布失焦后应停止行走");
    await page.keyboard.up("w");
    await click("全屏", roam);
    await waitFullscreen();
    // Keep the toggle out of its hover state in both canvas screenshots.
    await page.mouse.move(0, 0);
    if (process.env.ROAM_CAPTURE)
      await page.screenshot({
        path: resolve(process.env.ROAM_CAPTURE, "fullscreen.png"),
      });
    await page.evaluate(() => document.exitFullscreen());
    await locations.waitFor({ state: "hidden" });
    await walkCanvas.blur();
    assert.ok(stopped.equals(await walkFrame()), "退出全屏应保留行走位置和朝向");
    // An embedded browser may deny the native fullscreen request.
    const viewport = roam.locator(".preview-frame");
    await viewport.evaluate((el) => {
      el.requestFullscreen = () => Promise.reject(new Error("fullscreen denied"));
    });
    await walkCanvas.press("f");
    await locations.waitFor();
    assert.equal(await page.evaluate(() => document.fullscreenElement), null);
    assert.deepEqual(await walkCanvas.boundingBox(), {
      x: 0,
      y: 0,
      ...page.viewportSize(),
    });
    await page.keyboard.press("Escape");
    await locations.waitFor({ state: "hidden" });
    await viewport.evaluate((el) => delete el.requestFullscreen);
    await click("主入口", roam);
    await ride("门厅弧形楼梯", 2);
    await opening.selectOption("西6216");
    await roam.locator(".evidence").getByText("西6216 · 用途待核实").waitFor();
    await roam.locator(".evidence").getByText("当前画面不挂门牌").waitFor();
    await roam.locator("select").nth(1).selectOption("named");
    assert.equal(await roam.getByLabel("门牌名称").inputValue(), "");
    await roam.locator("select").nth(1).selectOption("");
    await ride("中部楼梯", 3);
    await roam.getByLabel("查找本层门牌").fill("报告厅");
    await click("副门", roam);
    await click("下一扇", roam);
    assert.equal(await opening.inputValue(), "6316-2");
    await roam
      .locator(".evidence")
      .getByText(/IMG_2175/)
      .waitFor();
    if (process.env.ROAM_CAPTURE) {
      await page.waitForTimeout(450);
      await roam.screenshot({ path: resolve(process.env.ROAM_CAPTURE, "rooms.png") });
    }
    await click("5F", roam);
    await roam.getByLabel("查找本层门牌").fill("档案室");
    await roam.getByText("匹配 2 处", { exact: true }).waitFor();
    assert.equal(await opening.locator('option[value="西6502-2"]').count(), 0);
    for (const code of ["西6502", "西6504"]) {
      await opening.selectOption(code);
      await roam
        .locator(".evidence")
        .getByText(code + " · 档案室")
        .waitFor();
      assert.equal(
        await roam
          .locator(".evidence")
          .getByText(/不挂门牌/)
          .count(),
        0,
      );
    }
    await page.reload();
    await roam.locator(".evidence").getByText("西6504 · 档案室").waitFor();
    assert.equal(await roam.locator(".floors .active").innerText(), "5F");
    assert.equal(await roam.getByLabel("查找本层门牌").inputValue(), "档案室");
    assert.equal(await opening.inputValue(), "西6504");
    // Only the second archive is overridden in this disposable test database.
    await roam.locator("select").nth(1).selectOption("unused");
    await roam.getByLabel("查找本层门牌").clear();
    assert.equal(
      await roam.getByRole("button", { name: "西区楼梯试走到6楼" }).count(),
      0,
    );
    await ride("西区楼梯", 4);
    await ride("中央电梯 A", 8);
    await click("7F", roam);
    await roam.getByLabel("开放 7F 漫游").uncheck();
    assert.equal(await roam.locator(".route").count(), 0);
    await roam.getByLabel("开放 7F 漫游").check();
    await click("无牌", roam);
    await click("下一扇", roam);
    assert.equal(await opening.inputValue(), "6710-3");
    await click("全部", roam);
    await opening.selectOption("6714-2");
    await page.locator(".roam select").nth(1).selectOption("unused");
    await page.getByLabel("西区楼梯", { exact: false }).uncheck();
    await click("保存漫游设置");
    await page.getByText(/漫游设置第 1 版 · 只影响漫游/).waitFor();
    const config = await page.request.get(
      new URL("/api/indoorpath/v1/public/buildings/shuangli/roam", page.url()).href,
    );
    assert.equal(config.status(), 200);
    const { data: walk } = await config.json();
    assert.equal(walk.doors["7/6714-2"].mode, "unused");
    assert.equal(walk.doors["5/西6504"].mode, "unused");
    assert.equal(walk.doors["5/西6502"], undefined);
    assert.deepEqual(walk.closedLinks, ["west"]);
    assert.deepEqual(await readMap(), originalWalkMap);
    await nav("楼层地图");
    await nav("漫游管理");
    await page.locator(".roam canvas").waitFor();
    await click("5F", roam);
    await opening.selectOption("西6504");
    assert.equal(await roam.locator("select").nth(1).inputValue(), "unused");
    await opening.selectOption("西6502");
    await roam.locator(".evidence").getByText("西6502 · 档案室").waitFor();
    await click("6F", roam);
    for (const id of ["6612-2", "6614-2", "6617-2", "6619-2"]) {
      await opening.selectOption(id);
      assert.equal(
        await roam
          .locator(".evidence")
          .getByText(/不挂门牌/)
          .count(),
        0,
      );
    }
    await click("7F", page.locator(".roam"));
    await opening.selectOption("6714-2");
    assert.equal(await page.locator(".roam select").nth(1).inputValue(), "unused");
    assert.equal(await page.getByLabel("西区楼梯", { exact: false }).isChecked(), false);
    await click("电梯厅", page.locator(".presets"));
    await page.waitForTimeout(550);
    if (process.env.ROAM_CAPTURE)
      await page.screenshot({ path: resolve(process.env.ROAM_CAPTURE, "admin.png") });
    assert.deepEqual(errors, []);
    await nav("楼层地图");
    console.log("Roam preview, independent persistence and unchanged map OK");
    // Reproduce the old Spring build's missing directory endpoint and an independent
    // account service failure. Keep all map requests on the real H2-backed API.
    const buildingsUrl = "**/api/indoorpath/v1/admin/buildings";
    const accountsUrl = "**/api/indoorpath/v1/admin/accounts";
    const unavailable = (route) =>
      route.fulfill({
        status: 403,
        json: {
          requestId: "fixture",
          error: "forbidden",
          message: "你没有权限执行这项操作。",
        },
      });
    let accountRequests = 0;
    await page.route(buildingsUrl, unavailable);
    await page.route(accountsUrl, (route) => {
      accountRequests++;
      return unavailable(route);
    });
    await page.reload();
    await page.locator(".roomlist button").first().waitFor();
    assert.equal(await selector.inputValue(), "shuangli");
    assert.match(await page.locator(".banner").innerText(), /仅显示已公开楼栋/);
    assert.equal(accountRequests, 0);
    await layout("directory-limited");
    await nav("楼栋管理");
    await row("双理楼").waitFor();
    assert.equal(await page.getByText("新增楼栋").count(), 0);
    assert.equal(await row("双理楼").locator("button").count(), 1);
    await page.unroute(buildingsUrl);
    await click("重新加载");
    await page.getByText("新增楼栋").waitFor();
    await nav("楼层地图");
    await checkHome();
    assert.equal(accountRequests, 0);
    const statusUrl = "**/api/indoorpath/v1/public/buildings/shuangli/passages";
    await page.route(statusUrl, unavailable);
    await click("刷新数据");
    await page.getByText(/暂时无法核对紧急封闭情况/).waitFor();
    await page.unroute(statusUrl);
    await click("重新加载");
    await page.locator(".banner").waitFor({ state: "hidden" });
    await nav("账号管理");
    await page.getByText(/账号列表加载失败/).waitFor();
    assert.equal(accountRequests, 1);
    await nav("楼层地图");
    await checkHome();
    await nav("账号管理");
    await page.getByText(/账号列表加载失败/).waitFor();
    await page.unroute(accountsUrl);
    await click("重新加载");
    await row("review").waitFor();
    assert.equal(await page.locator(".banner").count(), 0);
    await page.getByLabel("按账号或角色搜索").fill("review");
    await page.reload();
    await row("review").waitFor();
    assert.equal(await page.getByLabel("按账号或角色搜索").inputValue(), "review");
    await nav("楼层地图");
    await checkHome();
    console.log("directory and accounts outage recovery OK");
    const publications = "**/api/indoorpath/v1/admin/publications/shuangli/";
    for (const suffix of ["draft", "versions?*"]) {
      const endpoint = publications + suffix;
      await page.route(endpoint, unavailable);
      await page.reload();
      await page.locator(".roomlist button").first().waitFor();
      assert.match(await page.locator(".banner").innerText(), /仅显示已发布地图/);
      assert.equal(await page.getByText("新建草稿").count(), 0);
      await nav("版本记录");
      await page.getByText("版本记录暂不可用").waitFor();
      await page.unroute(endpoint);
      await click("重新加载");
      await page.locator("tbody tr").first().waitFor();
      await nav("楼层地图");
      await checkHome();
    }
    // A directory failure never substitutes a public map for a denied admin map.
    const publishedUrl = publications + "versions/shuangli-8f-v7";
    await page.route(buildingsUrl, unavailable);
    await page.route(publishedUrl, unavailable);
    await page.reload();
    await page.getByText(/地图加载失败/).waitFor();
    assert.equal(await page.locator(".roomlist").count(), 0);
    await page.unroute(buildingsUrl);
    await page.unroute(publishedUrl);
    await click("重新加载");
    await checkHome();
    console.log("map metadata recovery and map access checks OK");
    await nav("楼栋管理");
    await click("新增楼栋");
    await field("楼栋名称").fill("图书馆");
    assert.equal(await field("楼栋编号").count(), 0);
    await field("楼层数").fill("2");
    await layout("new-building");
    await complete();
    await row("2F").waitFor();
    const library = await selector.inputValue();
    assert.match(library, /^building-/);
    await page.reload();
    await row("2F").waitFor();
    assert.equal(await selector.inputValue(), library);
    assert.equal(await page.locator("nav .on").innerText(), "楼层管理");
    await click("发布地图");
    await dialog.getByText(/还没有地图/).waitFor();
    assert.ok(await dialog.locator(".primary").isDisabled());
    await click("取消", dialog);
    assert.equal(
      (await directory()).some((b) => b.id === library),
      false,
    );
    await nav("楼栋管理");
    await layout("buildings-draft");
    await page.getByLabel("搜索楼栋").fill("图书");
    await page.reload();
    await row("图书馆").waitFor();
    assert.equal(await page.getByLabel("搜索楼栋").inputValue(), "图书");
    assert.equal(await row("双理楼").count(), 0);
    await click("查看草稿", row("图书馆"));
    await populate(1, "101");
    await click("发布地图");
    await field("修改说明").fill("LIB-1");
    await complete();
    assert.equal((await directory()).find((b) => b.id === library).name, "图书馆");
    await nav("楼栋管理");
    await click("改名", row("图书馆"));
    await field("楼栋名称").fill("中心图书馆");
    await complete();
    assert.equal((await directory()).find((b) => b.id === library).name, "图书馆");
    await click("发布地图");
    await dialog
      .locator(".differences")
      .getByText(/中心图书馆/)
      .waitFor();
    await field("修改说明").fill("LIB-2");
    // Exercise real pagination with the two releases in the test database.
    const libraryVersions = "**/admin/publications/" + library + "/versions?*";
    await page.route(libraryVersions, (route) => {
      const url = new URL(route.request().url());
      url.searchParams.set("size", "1");
      return route.continue({ url: url.href });
    });
    await complete();
    assert.equal((await directory()).find((b) => b.id === library).name, "中心图书馆");
    await nav("版本记录");
    await row("LIB-2").waitFor();
    await click("下一页");
    await row("LIB-1").waitFor();
    await page.reload();
    await row("LIB-1").waitFor();
    assert.equal(await row("LIB-2").count(), 0);
    assert.ok(await page.getByRole("button", { name: "下一页" }).isDisabled());
    await page.unroute(libraryVersions);
    await click("查看地图", page.locator("tbody tr").last());
    await page
      .locator(".board-heading strong")
      .getByText(/^图书馆/)
      .waitFor();
    await page.reload();
    await page.locator("header .past").waitFor();
    assert.equal(await selector.inputValue(), library);
    assert.match(await page.locator(".board-heading strong").innerText(), /^图书馆/);
    await click("刷新数据");
    await page.locator(".progress").waitFor({ state: "hidden" });
    assert.match(await page.locator("header .past").innerText(), /第 1 版/);
    const libraryMap = "**/admin/publications/" + library + "/versions/*";
    await page.route(libraryMap, unavailable);
    await page.reload();
    await page.getByText(/地图加载失败/).waitFor();
    await page.unroute(libraryMap);
    await click("重新加载");
    await page.locator("header .past").waitFor();
    assert.match(await page.locator("header .past").innerText(), /第 1 版/);
    await nav("楼栋管理");
    await click("停用", row("图书馆"));
    await complete();
    assert.equal(
      (await directory()).some((b) => b.id === library),
      false,
    );
    await click("启用", row("图书馆"));
    await complete();
    assert.equal((await directory()).find((b) => b.id === library).revision, 2);
    await layout("buildings");
    await click("新增楼栋");
    await field("楼栋名称").fill("教学楼");

    await complete();
    await click("新增楼层");
    await complete();
    const teaching = await selector.inputValue();
    assert.notEqual(teaching, library);
    await click("重置草稿");
    await complete();
    await row("2F").waitFor();
    await page.getByText(/草稿 · 第 2 版/).waitFor();
    assert.equal(
      (await directory()).some((b) => b.id === teaching),
      false,
    );
    await page.getByLabel("选择楼宇").selectOption("shuangli");
    await page.locator(".roomlist button").first().waitFor();
    assert.deepEqual(await readMap(), original);
    console.log("building lifecycle OK");
    await layout("map");
    await click("全部房间号");
    await page.locator(".room-badge").first().waitFor();
    await layout("numbers");
    await page.locator(".room-badge").filter({ hasText: "西6102" }).click();
    await page.locator(".picked").getByText("西6102").waitFor();
    await page.reload();
    await page.locator(".picked").getByText("西6102").waitFor();
    assert.equal(
      await page.locator(".number-toggle").getAttribute("aria-pressed"),
      "true",
    );
    await click("2F");
    await page.locator(".room-badge").filter({ hasText: "东6207" }).waitFor();
    const initialView = await page.locator(".diagram").getAttribute("viewBox");
    await click("向左旋转地图");
    await page.locator(".diagram").hover();
    await page.mouse.wheel(0, -90);
    await page.waitForFunction(
      (prev) =>
        document.querySelector(".diagram").getAttribute("viewBox").split(" ")[2] !==
        prev.split(" ")[2],
      initialView,
    );
    const aligned = await page.evaluate(() => {
      const badge = [...document.querySelectorAll(".room-badge text")].findIndex(
        (t) => t.textContent.trim() === "东6207",
      );
      const point = document
        .querySelectorAll(".leader circle")
        [badge].getBoundingClientRect();
      const block = [...document.querySelectorAll(".block.selectable")]
        .find((el) => el.querySelector("title").textContent.startsWith("东6207"))
        .querySelector(".top")
        .getBoundingClientRect();
      return (
        Math.abs(point.left + point.width / 2 - block.left - block.width / 2) < 2 &&
        Math.abs(point.top + point.height / 2 - block.top - block.height / 2) < 2
      );
    });
    assert.ok(aligned, "旋转缩放后编号与房间中心错位");
    await click("还原视图");
    assert.equal(await page.locator(".diagram").getAttribute("viewBox"), initialView);
    await layout("numbers2");
    await click("全部房间号");
    assert.equal(await page.locator(".room-badge").count(), 0);
    for (const [floor, code] of [
      [3, "东6316"],
      [4, "东6416"],
      [5, "东6516"],
      [6, "西6624"],
      [7, "东6713"],
      [8, "东6819"],
    ]) {
      await click(floor + "F");
      await page.locator(".roomlist button").filter({ hasText: code }).first().waitFor();
      assert.equal(await page.getByText("本层暂无地图").count(), 0);
    }
    await layout("eight");
    await click("1F");
    await nav("地点资料");
    await click("新增资料");
    await dialog.waitFor();
    await layout("place-form");
    await dialog.getByPlaceholder("输入房间号或名称查找").fill("东6207");
    await dialog.locator(".place-options button").filter({ hasText: "东6207" }).click();
    await dialog.locator("textarea").fill("演讲教室");
    await complete();
    await click("编辑", row("演讲教室"));
    await dialog.locator("textarea").fill("大讲堂");
    await complete();
    await row("大讲堂").waitFor();
    await layout("places");
    await layout("long-place", true);
    await nav("通道管理");
    const type = page.getByLabel("通道类型");
    const levelFilter = page.getByLabel("通道楼层");
    const condition = page.getByLabel("通行状态");
    await row("中央电梯 B").getByRole("button", { name: "紧急封闭" }).waitFor();
    const exit = page.locator('tr[data-passage="exit:1:central-stair-start"]');
    const exitLink = exit.getByRole("button", { name: "双理楼出口", exact: true });
    assert.equal(await exit.locator(".row-action button").count(), 0);
    assert.equal(await exit.locator('[data-label="类型"]').innerText(), "出口");
    assert.equal(await exit.locator('[data-label="楼层"]').innerText(), "1F");
    assert.equal(
      await page.locator('tr[data-passage="connector:central-stairs"]').count(),
      1,
    );
    assert.equal(await page.locator(".passage-table .locate-link").count(), 287);
    if (process.env.ADMIN_SCREENSHOTS)
      await page.locator(".toast").waitFor({ state: "hidden" });
    await layout("passages");
    const mapTip = page.getByRole("tooltip");
    const westLink = row("西端楼梯").locator(".locate-link").first();
    assert.equal(await westLink.getAttribute("title"), null);
    await westLink.hover();
    await mapTip.locator(".focus-marker").nth(1).waitFor();
    assert.deepEqual(await mapTip.locator(".mini-map b").allTextContents(), [
      "1F",
      "2F",
      "3F",
      "4F",
      "5F",
    ]);
    assert.equal(await mapTip.locator(".zoom").count(), 0);
    await exitLink.hover();
    await mapTip.getByText("长期封闭").waitFor();
    assert.deepEqual(await mapTip.locator(".mini-map b").allTextContents(), ["1F"]);
    assert.equal(await mapTip.locator(".focus-marker").count(), 1);
    if (process.env.ADMIN_SCREENSHOTS)
      await page.screenshot({ path: resolve(process.env.ADMIN_SCREENSHOTS, "exit.png") });
    await mapTip.hover();
    await page.keyboard.press("Escape");
    await mapTip.waitFor({ state: "hidden" });
    await page.getByRole("button", { name: "封闭记录", exact: true }).focus();
    await page.keyboard.press("Tab");
    assert.ok(
      await page
        .getByLabel("全选可操作项")
        .evaluate((el) => el === document.activeElement),
    );
    await page.keyboard.press("Tab");
    assert.ok(
      await row("西端楼梯")
        .getByRole("checkbox")
        .evaluate((el) => el === document.activeElement),
    );
    await page.keyboard.press("Tab");
    await mapTip.getByText("西端楼梯", { exact: true }).waitFor();
    await page.keyboard.press("Tab");
    await mapTip.waitFor({ state: "hidden" });
    await type.selectOption("stairs");
    assert.equal(await exit.count(), 0);
    await type.selectOption("exit");
    assert.equal(await page.locator(".passage-table tbody tr").count(), 1);
    await levelFilter.selectOption("2");
    assert.equal(await exit.count(), 0);
    await levelFilter.selectOption("");
    await exitLink.click();
    await page.locator(".focus-marker").waitFor();
    assert.equal(await page.locator(".floorbar .on").innerText(), "1F");
    assert.equal(await page.locator(".passage-focus .stops").count(), 0);
    await click("返回通道管理");
    await page
      .locator('tr[data-passage="exit:1:central-stair-start"] .locate-link:focus')
      .waitFor();
    await type.selectOption("");
    const operationsUrl = publications + "operations";
    await page.route(operationsUrl, unavailable);
    await click("刷新数据");
    await page.getByText(/暂时查不到最新通行状态/).waitFor();
    assert.equal(await page.locator(".row-action button").count(), 0);
    await page.unroute(operationsUrl);
    await click("重新加载");
    await row("中央电梯 B").getByRole("button", { name: "紧急封闭" }).waitFor();
    await page.getByLabel("搜索通道").fill("西端楼梯");
    assert.equal(await row("中央电梯 B").count(), 0);
    await page.getByLabel("搜索通道").fill("");
    await type.selectOption("lift");
    await levelFilter.selectOption("2");
    assert.equal(await page.locator("tbody tr").count(), 2);
    await row("中央电梯 B").locator(".locate-link").hover();
    await mapTip.getByText("中央电梯 B", { exact: true }).waitFor();
    await click("中央电梯 B", row("中央电梯 B"));
    await mapTip.waitFor({ state: "hidden" });
    await page.locator(".focus-marker").waitFor();
    assert.equal(await page.locator(".floorbar .on").innerText(), "2F");
    await click("定位到1楼");
    await click("定位到2楼");
    assert.equal(await page.locator(".floorbar .on").innerText(), "2F");
    await page.reload();
    await page.locator(".focus-marker").waitFor();
    assert.equal(await page.locator(".floorbar .on").innerText(), "2F");
    await layout("elevator");
    await click("返回通道管理");
    assert.equal(await type.inputValue(), "lift");
    assert.equal(await levelFilter.inputValue(), "2");
    await levelFilter.selectOption("");
    await type.selectOption("floor");
    await page.locator(".locate-link").first().hover();
    await mapTip.locator(".diagram").waitFor();
    assert.equal(await mapTip.locator(".focus-marker").count(), 0);
    await page.mouse.move(5, 5);
    await mapTip.waitFor({ state: "hidden" });
    await page.locator(".locate-link").first().click();
    await page.locator(".floor-focus").waitFor();
    await click("返回通道管理");
    assert.equal(await type.inputValue(), "floor");
    await type.selectOption("edge");
    const lastCorridor = page.locator(".passage-table .locate-link").last();
    const lastKey = await page.locator("tbody tr").last().getAttribute("data-passage");
    await lastCorridor.hover();
    await mapTip.locator(".focus-marker polyline").first().waitFor();
    const tipBox = await mapTip.boundingBox();
    assert.ok(tipBox.y >= 0 && tipBox.y + tipBox.height <= page.viewportSize().height);
    assert.ok(
      tipBox.x >= (await lastCorridor.evaluate((el) => el.getBoundingClientRect().right)),
    );
    console.log("通道悬停地图、键盘预览、双层定位和表尾走廊高亮通过");
    await lastCorridor.click();
    await page.locator(".focus-marker polyline").first().waitFor();
    await click("返回通道管理");
    await page.locator(".passage-table .locate-link:focus").waitFor();
    assert.equal(
      await page.locator("tbody tr:focus-within").getAttribute("data-passage"),
      lastKey,
    );
    assert.ok(
      await lastCorridor.evaluate(
        (el) => el.getBoundingClientRect().bottom <= innerHeight,
      ),
    );
    await type.selectOption("lift");
    await condition.selectOption("emergency");
    await page.getByText("暂无符合条件的通道").waitFor();
    await click("清空筛选");
    await type.selectOption("lift");
    await click("紧急封闭", row("中央电梯 B"));
    await click("设备检修", dialog);
    assert.equal(await field("操作原因").inputValue(), "设备检修");
    await field("操作原因").fill("例行检修");
    await layout("emergency-confirm");
    await complete();
    await row("例行检修").waitFor();
    await page.reload();
    await row("例行检修").waitFor();
    assert.equal(await type.inputValue(), "lift");
    await condition.selectOption("emergency");
    await type.selectOption("");
    assert.equal(await page.locator("tbody tr").count(), 1);
    await layout("temporary");
    await click("封闭记录");
    await dialog.getByText("例行检修", { exact: true }).waitFor();
    assert.doesNotMatch(await dialog.innerText(), /admin:|UTC|connector:/);
    await click("关闭", dialog);
    await dialog.waitFor({ state: "detached" });
    await row("例行检修").locator(".locate-link").click();
    await page
      .locator(".passage-focus")
      .getByText(/例行检修/)
      .waitFor();
    await click("返回通道管理");
    assert.equal(await condition.inputValue(), "emergency");
    await condition.selectOption("");
    await row("中央电梯 B").getByText("紧急封闭", { exact: true }).waitFor();
    await row("中央电梯 A").getByText("开放", { exact: true }).waitFor();
    await nav("楼层地图");
    await page.locator(".diagram .lift.blocked").filter({ hasText: "B" }).waitFor();
    assert.equal(await page.locator(".diagram .lift.blocked").count(), 1);
    await nav("漫游管理");
    await page.getByText("中央电梯 B 已被地图或通道管理封闭。").waitFor();
    await page.getByRole("button", { name: "中央电梯 A试走到8楼" }).waitFor();
    assert.equal(
      await page.getByRole("button", { name: "中央电梯 B试走到8楼" }).count(),
      0,
    );
    await nav("楼层地图");
    await page.locator(".roomlist button").filter({ hasText: "西6102" }).click();
    await click("在草稿中编辑");
    await complete();
    await page.locator(".room-inspector").waitFor();
    assert.equal(await page.getByText("批量编辑").count(), 0);
    assert.equal(await page.locator("input[name=code]").inputValue(), "西6102");
    await click("还原视图");
    await canvas.mapGestures();
    await page.locator('.floor-canvas [data-id="@exit:central-stair"]').click();
    const inspector = page.locator(".room-inspector");
    assert.equal(await inspector.locator("h2").innerText(), "出口");
    assert.equal(await inspector.locator("[name=objectName]").inputValue(), "双理楼出口");
    assert.equal(await inspector.locator("[name=nodeId]").count(), 0);
    assert.doesNotMatch(await inspector.innerText(), /上行朝向/);
    await click("旋转设施", inspector);
    await click("保存到草稿");
    await page.getByText("已同步草稿", { exact: true }).waitFor();
    await nav("通道管理");
    await exitLink.waitFor();
    assert.equal(await exit.locator(".row-action button").count(), 0);
    assert.equal(await exit.locator('[data-label="楼层"]').innerText(), "1F");
    await nav("楼层地图");
    await click("8F");
    await page.locator('.floor-canvas [data-id="@lift:lift-a"]').click();
    await inspector.getByText(/共用此点/).waitFor();
    await page.locator('.floor-canvas [data-point-id="lift-start"]').click();
    await click("解除B 梯的绑定");
    assert.equal(await page.getByRole("button", { name: "解除B 梯的绑定" }).count(), 0);
    await page.getByRole("button", { name: "解除A 梯的绑定" }).waitFor();
    await click("撤销");
    await page.getByRole("button", { name: "解除B 梯的绑定" }).waitFor();
    await page.locator('.floor-canvas [data-id="@lift:lift-a"]').click();
    await click("地图移点");
    await page
      .locator(".floor-canvas")
      .evaluate((el) => {
        const { x, y } = new DOMPoint(-3, 0).matrixTransform(el.getScreenCTM());
        return [x, y];
      })
      .then(([x, y]) => page.mouse.click(x, y));
    await click("保存到草稿");
    await page.getByText("已同步草稿", { exact: true }).waitFor();
    await page.reload();
    const moved = page.locator('.floor-canvas [data-node="lift-start"]');
    assert.ok(Math.abs(Number(await moved.getAttribute("cx")) + 3) < 0.2);
    await click("发布地图");
    await dialog.getByText(/移动8F 导航点/).waitFor();
    await click("取消", dialog);
    await click("导航点");
    const pointForm = page.locator(".point-inspector");
    await click("新增导航点", pointForm);
    const placePoint = async (x, z) => {
      const coords = await page.locator(".floor-canvas").evaluate(
        (el, [x, z]) => {
          const p = new DOMPoint(x, z).matrixTransform(el.getScreenCTM());
          return [p.x, p.y];
        },
        [x, z],
      );
      await page.mouse.click(...coords);
    };
    await placePoint(-4.6, 1.4);
    const pointName = pointForm.locator("[name=pointName]");
    await pointName.fill("八楼试验点");
    await pointName.blur();
    await layout("navigation-point");
    if (process.env.POINT_CAPTURE)
      await page.screenshot({ path: process.env.POINT_CAPTURE });
    const savePoints = async () => {
      await click("保存到草稿");
      await page.getByText("已同步草稿", { exact: true }).waitFor();
    };
    await savePoints();
    const findPoint = async (name) => {
      await page.reload();
      await click("导航点");
      await pointForm.getByRole("button").filter({ hasText: name }).click();
      assert.equal(await pointName.inputValue(), name);
    };
    await findPoint("八楼试验点");
    await click("地图连线", pointForm);
    await page.locator('.point-layer [data-point-id="lift-start"]').click();
    await pointForm.getByText("相连的点 · 2").waitFor();
    await click("断开与电梯厅的连接", pointForm);
    await pointForm.getByText("相连的点 · 1").waitFor();
    await pointName.fill("电梯厅南侧");
    await pointName.blur();
    await savePoints();
    await findPoint("电梯厅南侧");
    await click("删除导航点", pointForm);
    await click("撤销");
    assert.equal(await pointName.inputValue(), "电梯厅南侧");
    await click("重做");
    await savePoints();
    await page.reload();
    await click("导航点");
    await pointForm.getByLabel("搜索导航点").fill("电梯厅南侧");
    await pointForm.getByText("没有匹配的导航点").waitFor();
    await click("退出导航点", pointForm);
    await click("还原视图");
    const cabin = (letter) =>
      page.locator('.floor-canvas [data-id="@lift:lift-' + letter + '"]');
    await cabin("b").click();
    await click("新增并绑定", inspector);
    await placePoint(-2, 2);
    await pointName.fill("八楼 B 梯停靠点");
    await pointName.blur();
    assert(await pointForm.getByRole("button", { name: "删除导航点" }).isDisabled());
    await savePoints();
    await page.reload();
    await cabin("b").click();
    await inspector.getByText("导航点 · 八楼 B 梯停靠点", { exact: true }).waitFor();
    await cabin("a").click();
    await inspector.getByText("导航点 · 电梯厅", { exact: true }).waitFor();
    await cabin("b").click();
    await click("地图选点", inspector);
    await page.locator('.floor-canvas [data-start="lift-start"]').click();
    await inspector.getByText(/共用此点/).waitFor();
    await click("导航点");
    await pointForm.getByRole("button").filter({ hasText: "八楼 B 梯停靠点" }).click();
    await click("删除导航点", pointForm);
    await savePoints();
    await page.reload();
    await cabin("b").click();
    await inspector.getByText("导航点 · 电梯厅", { exact: true }).waitFor();
    await click("导航点");
    await pointForm.getByLabel("搜索导航点").fill("八楼 B 梯停靠点");
    await pointForm.getByText("没有匹配的导航点").waitFor();
    console.log(
      "导航点新增、连线、改名、删除、撤销、B 梯独立绑定、改绑后删除旧点及保存回读通过",
    );
    await click("放弃草稿");
    await complete();
    await click("新建草稿");
    await complete();
    await click("2F");
    await canvas.width();
    await canvas.sketch();
    await canvas.edit();
    await page.reload();
    await page.locator(".studio .room-inspector").waitFor();
    assert.equal(await page.locator(".floorbar .on").innerText(), "2F");
    assert.equal(
      await page.locator(".room-inspector input[name=name]").inputValue(),
      "报告厅联调验证",
    );
    await nav("楼层管理");
    await layout("floors");
    await click("新增楼层");
    await complete();
    await click("删除", row("9F"));
    await complete();
    await click("新增楼层");
    await complete();
    await populate(9, "东6901");
    await nav("通道管理");
    await click("添加楼梯或电梯");
    await dialog.waitFor();
    await field("通道类型").selectOption("lift");
    await field("从哪里上楼？").selectOption({ index: 2 });
    assert.match(
      await field("上楼后到哪里？").locator("option:checked").innerText(),
      /9F/,
    );
    await field("通道名称").fill("测试电梯二至九楼");
    assert.doesNotMatch(await dialog.innerText(), /权重|通道编号|换层点/);
    await layout("connector");
    await complete();
    await type.selectOption("lift");
    assert.equal(await page.getByRole("button", { name: "紧急封闭" }).count(), 0);
    await click("发布后封闭", row("中央电梯 B"));
    await field("封闭原因").fill("维修");
    await layout("draft-confirm");
    await complete();
    await row("中央电梯 B").getByText("已设为封闭").waitFor();
    await click("查看发布版");
    await row("例行检修").waitFor();
    await row("中央电梯 B").locator(".locate-link").click();
    await page.getByText(/已发布 · 第 /).waitFor();
    await page
      .locator(".passage-focus")
      .getByText(/例行检修/)
      .waitFor();
    await click("返回通道管理");
    await click("编辑草稿");
    await type.selectOption("edge");
    await page.getByText(/草稿 · 第 /).waitFor();
    await layout("corridors");
    await page.locator("tbody tr").first().locator(".locate-link").click();
    await page.locator(".focus-marker polyline").first().waitFor();
    await page.getByText(/草稿 · 第 /).waitFor();
    await layout("corridor-focus");
    await click("返回通道管理");
    await levelFilter.selectOption("1");
    await click("发布后封闭", page.locator("tbody tr").first());
    await field("封闭原因").fill("施工");
    await complete();
    await nav("房间目录");
    await page.locator(".tools select").first().selectOption("2");
    await page.getByLabel("现场核对情况").selectOption("purpose");
    const roomQuery = page.getByLabel("搜索房间", { exact: true });
    await roomQuery.fill("6216");
    await page.reload();
    await row("西6216").waitFor();
    assert.equal(await roomQuery.inputValue(), "6216");
    assert.equal(await page.getByLabel("现场核对情况").inputValue(), "purpose");
    assert.equal(await page.locator(".tools select").first().inputValue(), "2");
    await roomQuery.clear();
    await row("西6216").waitFor();
    assert.equal(await row("东6209").count(), 0);
    await click("编辑", row("西6216"));
    await field("清楚").check();
    assert.equal(await field("房间用途").inputValue(), "");
    await field("名称").fill("第一会议室");
    await field("房间用途").fill("教师开会、学生答辩");
    await layout("purpose");
    await complete();
    assert.equal(await row("西6216").count(), 0);
    await page.getByLabel("现场核对情况").selectOption("");
    await click("编辑", row("西6203"));
    assert.ok(await field("核对过").isChecked());
    await field("还没有").check();
    await complete();
    await page.getByLabel("现场核对情况").selectOption("visit");
    await click("编辑", row("西6203"));
    await field("核对过").check();
    await field("清楚").check();
    await click("办公", dialog);
    await complete();
    assert.equal(await row("西6203").count(), 0);
    await page.getByLabel("现场核对情况").selectOption("");
    await roomQuery.fill("学生答辩");
    await click("编辑", row("西6216"));
    assert.equal(await field("房间用途").inputValue(), "教师开会、学生答辩");
    await click("取消", dialog);
    await roomQuery.clear();
    await layout("rooms");
    await layout("long-table", true);
    await click("删除", row("东6209"));
    await complete();
    assert.deepEqual(await readMap(), original);
    await click("发布地图");
    await dialog
      .locator(".differences")
      .getByText(/东6207/)
      .waitFor();
    const changes = await dialog.locator(".differences").innerText();
    await layout("publish");
    for (const change of [
      "移除2F 东6209",
      "新增9F 东6901",
      "报告厅联调验证",
      "教师开会、学生答辩",
      "中央电梯 B（封闭）",
      "（封闭，施工）",
    ])
      assert.ok(changes.includes(change), change);
    await field("修改说明").fill("现场核对了二楼门牌");
    await complete();
    const published = await readMap();
    assert.equal(published.floors.length, 9);
    assert.equal(
      published.floors[8].facilities.find((f) => f.kind === "stairs").facing,
      "east",
    );
    assert.equal(
      published.floors[8].facilities.find((f) => f.kind === "lift").nodeId,
      "lift",
    );
    assert.deepEqual(
      published.floors[8].building.furniture.map((f) => f.kind),
      ["water-dispenser", "bin"],
    );
    assert.equal(
      published.floors[1].rooms.find((r) => r.code === "东6207").name,
      "报告厅联调验证",
    );
    const changed = published.floors[1].rooms.find((r) => r.code === "东6207");
    assert.equal(changed.verified, true);
    assert.equal(changed.numbered, true);
    assert.equal(changed.purposeUncertain, true);
    assert.equal(changed.purpose, undefined);
    const confirmed = published.floors[1].rooms.find((r) => r.code === "西6216");
    assert.equal(confirmed.name, "第一会议室");
    assert.equal(confirmed.purpose, "教师开会、学生答辩");
    assert.ok(!confirmed.purposeUncertain && !confirmed.displayName);
    const office = published.floors[1].rooms.find((r) => r.code === "西6203");
    assert.equal(office.name, "办公室");
    assert.equal(office.purpose, "办公");
    assert.ok(!office.displayName);
    assert.equal(
      changed.doorX,
      original.floors[1].rooms.find((r) => r.code === "东6207").doorX,
    );
    const added = published.floors[8].rooms.find((r) => r.code === "东6901");
    assert.equal(added.anchor, "hall");
    assert.equal(added.doorSide, "north");
    assert.ok(Math.abs(added.width - 4) < 0.1 && Math.abs(added.depth - 6) < 0.1);
    assert.ok(!added.purposeUncertain);
    assert.equal(added.purpose, "实验教学");
    assert.ok(!published.floors[1].rooms.some((r) => r.code === "东6209"));
    assert.equal(
      published.connections.find((c) => c.id === "central-lift-b").locked,
      true,
    );
    assert.equal(published.closedPassages[0].reason, "施工");
    await nav("通道管理");
    await click("解除封闭", row("中央电梯 B"));
    await dialog.getByText(/仍不可通行/).waitFor();
    await click("取消", dialog);
    await dialog.waitFor({ state: "detached" });
    await nav("版本记录");
    await page.locator("tbody tr").first().waitFor();
    await page.getByText("系统导入", { exact: true }).first().waitFor();
    assert.doesNotMatch(
      await page.locator("tbody").innerText(),
      /admin:|flyway|UTC|IndoorPath\//,
    );
    const displayed = await page.locator('td[data-label="发布时间"]').first().innerText();
    assert.ok(Math.abs(Date.now() - Date.parse(displayed)) < 120000, displayed);
    await layout("history");
    await click("查看地图", page.locator("tbody tr").last());
    await page.getByText(/历史版本 · 第 /).waitFor();
    await nav("版本记录");
    await click("恢复此版", row(`第 ${original.manifest.building.revision} 版`));
    await dialog
      .locator(".differences")
      .getByText(/新增2F 东6209/)
      .waitFor();
    await field("修改说明").fill("RESTORE-TEST");
    await complete();
    const restored = await readMap();
    assert.deepEqual(restored.floors, original.floors);
    assert.deepEqual(restored.connections, original.connections);
    assert.deepEqual(restored.closedPassages, original.closedPassages);
    await nav("通道管理");
    await click("恢复通行", row("例行检修"));
    await field("操作原因").fill("检修结束");
    await complete();
    await row("中央电梯 B").getByText("开放", { exact: true }).waitFor();
    await nav("地点资料");
    await click("删除", row("大讲堂"));
    await complete();
    // The dialog closes before the refreshed list replaces the previous rows.
    await row("大讲堂").waitFor({ state: "detached" });
    await row("饮水机").waitFor();
    assert.equal(
      (await row("大讲堂").count()) + (await row("采集员修改别名").count()),
      0,
    );
    await nav("账号管理");
    await page.locator("tbody tr").first().waitFor();
    await click("添加管理员");
    await checkScope("管理员");
    const adminPassword = randomUUID(),
      changedPassword = randomUUID();
    await field("账号").fill("second_admin");
    await field("初始密码").fill(adminPassword);
    await field("确认初始密码").fill(adminPassword);
    await complete();
    assert.match(await row("second_admin").innerText(), /管理员/);
    await layout("accounts");
    const temp = "test" + Date.now();
    const pass = randomUUID();
    await click("添加账号");
    const roleOptions = dialog.locator("select option");
    assert.deepEqual(await roleOptions.allTextContents(), [
      "只读人员",
      "采集员",
      "人事专员",
      "管理员",
    ]);
    assert.equal(await dialog.locator("select").inputValue(), "VIEWER");
    await checkScope("只读人员");
    await field("账号").fill(temp);
    await field("初始密码").fill(pass);
    await field("确认初始密码").fill(pass);
    await dialog.locator("select").selectOption("EDITOR");
    await checkScope("采集员");
    await complete();
    assert.match(await row(temp).innerText(), /采集员/);
    await click("修改权限", row(temp));
    await checkScope("采集员");
    assert.deepEqual(await roleOptions.allTextContents(), [
      "只读人员",
      "采集员",
      "人事专员",
      "管理员",
    ]);
    assert.equal(await dialog.locator("footer .primary").isDisabled(), true);
    await field("允许登录").uncheck();
    await layout("disable-account");
    await complete();
    assert.match(await row(temp).innerText(), /已停用/);
    await click("修改权限", row(temp));
    await field("允许登录").check();
    await complete();
    assert.match(await row(temp).innerText(), /正常/);
    await page.getByLabel("按账号或角色搜索").fill(temp);
    assert.equal(await page.locator("tbody tr").count(), 1);
    await page.getByLabel("按账号或角色搜索").fill("采集员");
    assert.equal(await page.locator("tbody tr").count(), 1);
    assert.ok(await row(temp).isVisible());
    await page.getByLabel("按账号或角色搜索").fill("");
    await logout();
    await login(temp, pass);
    await click("我的账号", page.locator("aside"));
    await checkScope("采集员");
    await layout("collector-profile");
    await click("关闭", dialog);
    await nav("楼栋管理");
    assert.equal(await page.getByText("新增楼栋").count(), 0);
    assert.equal(await page.getByText("改名", { exact: true }).count(), 0);
    await nav("版本记录");
    await page.locator("tbody tr").first().waitFor();
    assert.equal(await page.getByText("恢复此版").count(), 0);
    await nav("地点资料");
    await click("新增资料");
    await dialog.getByPlaceholder("输入房间号或名称查找").fill("东6207");
    await dialog.locator(".place-options button").filter({ hasText: "东6207" }).click();
    await dialog.locator("textarea").fill("采集员测试别名");
    await complete();
    await click("编辑", row("采集员测试别名"));
    await dialog.locator("textarea").fill("采集员修改别名");
    await complete();
    await click("删除", row("采集员修改别名"));
    await complete();
    await row("采集员修改别名").waitFor({ state: "detached" });
    await row("饮水机").waitFor();
    assert.equal(
      (await row("大讲堂").count()) + (await row("采集员修改别名").count()),
      0,
    );
    await nav("通道管理");
    await click("紧急封闭", row("中央电梯 B"));
    await field("操作原因").fill("采集员检修");
    await complete();
    await click("紧急封闭", row("1F 整层"));
    await field("操作原因").fill("楼层检修");
    await complete();
    await row("西端楼梯").getByText("部分开放", { exact: true }).waitFor();
    await row("西端楼梯").getByRole("button", { name: "紧急封闭" }).waitFor();
    await row("门厅弧形楼梯").getByText("楼层封闭", { exact: true }).waitFor();
    await click("恢复通行", row("中央电梯 B"));
    await field("操作原因").fill("电梯检修结束");
    await complete();
    await row("中央电梯 B").getByText("部分开放", { exact: true }).waitFor();
    await click("恢复通行", row("1F 整层"));
    await field("操作原因").fill("检修结束");
    await complete();
    await row("中央电梯 B").getByText("开放", { exact: true }).waitFor();
    await row("西端楼梯").getByText("开放", { exact: true }).waitFor();
    await row("门厅弧形楼梯").getByText("开放", { exact: true }).waitFor();
    await nav("房间目录");
    await page.getByLabel("现场核对情况").selectOption("visit");
    await page.getByLabel("搜索房间", { exact: true }).fill("西6104");
    await click("在草稿中编辑", row("西6104"));
    await click("新建草稿", dialog);
    await field("核对过").check();
    await complete();
    await row("西6106").waitFor();
    assert.equal(await row("西6102").count(), 0);
    assert.equal(await row("西6104").count(), 0);
    assert.equal(await page.getByLabel("现场核对情况").inputValue(), "visit");
    await nav("楼层地图");
    await page.getByText(/草稿 · 第 /).waitFor();
    assert.equal(await page.getByText("发布地图").count(), 0);
    assert.equal(await page.getByText("放弃草稿").count(), 0);
    await layout("editor-draft");
    await nav("房间目录");
    await page.getByLabel("现场核对情况").selectOption("");
    await click("在地图编辑", row("西6102"));
    await canvas.door();
    await logout();
    await login("review", password);
    await click("编辑草稿");
    await page.getByText("发布地图").waitFor();
    await click("放弃草稿");
    await complete();
    await nav("账号管理");
    await click("修改权限", row(temp));
    await dialog.locator("select").selectOption("VIEWER");
    await complete();
    await logout();
    await login("second_admin", adminPassword);
    await nav("账号管理");
    await row("review").waitFor();
    await click("退出登录");
    await dialog.waitFor();
    await layout("sign-out");
    await click("取消", dialog);
    await row("review").waitFor();
    await click("我的账号", page.locator("aside"));
    await dialog.locator(".profile").getByText("second_admin").waitFor();
    await checkScope("管理员");
    await layout("admin-profile");
    await click("修改密码", dialog);
    await dialog.locator("footer .primary").click();
    await dialog.getByRole("alert").filter({ hasText: "请输入当前密码" }).waitFor();
    await field("当前密码").fill(adminPassword);
    await field("新密码").fill(changedPassword);
    await field("确认新密码").fill(changedPassword);
    await complete();
    await page.getByText("密码已修改，请重新登录。").waitFor();
    await login("second_admin", changedPassword);
    await nav("账号管理");
    await row("review").waitFor();
    await click("添加账号");
    const hrPassword = randomUUID();
    await field("账号").fill("office");
    await field("初始密码").fill(hrPassword);
    await field("确认初始密码").fill(hrPassword);
    await dialog.locator("select").selectOption("HR");
    await checkScope("人事专员");
    await complete();
    await row("office").waitFor();
    await logout();
    await login("office", hrPassword, true);
    await click("批量导入");
    await dialog.locator("input[type=file]").setInputFiles({
      name: "people.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("学号,工号\n00123456,T008899\n00123456,T100001"),
    });
    await dialog.locator("input[readonly]").waitFor();
    await layout("personnel-import");
    await complete();
    await page.getByText(/新增 2 人，跳过 2 条/).waitFor();
    await page.getByText("查看重复编号").click();
    await page
      .locator(".receipt")
      .getByText(/T100001/)
      .waitFor();
    await page.getByLabel("搜索学号或工号").fill("00123456");
    await page.getByText("共 1 人", { exact: true }).waitFor();
    await page.reload();
    await page.getByText("共 1 人", { exact: true }).waitFor();
    assert.equal(await page.getByLabel("搜索学号或工号").inputValue(), "00123456");
    assert.equal(await page.locator("nav button").count(), 1);
    await layout("personnel");
    await click("重置密码", row("00123456"));
    await layout("personnel-reset");
    await complete();
    await row("00123456").getByText("重置后待改密").waitFor();
    await click("批量导入");
    await dialog
      .locator("textarea")
      .fill(Array.from({ length: 21 }, (_, i) => "73000" + (10 + i)).join("\n"));
    await complete();
    await page.getByText(/新增 21 人/).waitFor();
    await page.getByLabel("筛选人员类型").selectOption("STUDENT");
    await page.getByLabel("搜索学号或工号").fill("73000");
    await page.getByText("共 21 人", { exact: true }).waitFor();
    await click("下一页");
    await page.getByText("第 2 / 2 页").waitFor();
    const lastPerson = await page.locator("tbody tr").innerText();
    await page.reload();
    await page.getByText("第 2 / 2 页").waitFor();
    assert.equal(await page.getByLabel("筛选人员类型").inputValue(), "STUDENT");
    assert.equal(await page.getByLabel("搜索学号或工号").inputValue(), "73000");
    assert.equal(await page.locator("tbody tr").innerText(), lastPerson);
    console.log("按楼栋、版本和房间筛选刷新及人员名册第二页恢复通过");
    await logout();
    await login(temp, pass);
    await click("我的账号", page.locator("aside"));
    await checkScope("只读人员");
    await layout("viewer-profile");
    await click("关闭", dialog);
    assert.equal(await page.getByText("账号管理").count(), 0);
    assert.equal(await page.getByText("新建草稿").count(), 0);
    await layout("viewer");
    await nav("地点资料");
    await row("饮水机").waitFor();
    await page.getByLabel("搜索地点资料").fill("饮水");
    await page.reload();
    await row("饮水机").waitFor();
    assert.equal(await page.getByLabel("搜索地点资料").inputValue(), "饮水");
    await page.getByLabel("搜索地点资料").clear();
    assert.equal(
      (await row("大讲堂").count()) + (await row("采集员修改别名").count()),
      0,
    );
    assert.equal(await page.getByText("新增资料").count(), 0);
    await nav("通道管理");
    await row("中央电梯 B").waitFor();
    assert.equal(await page.locator("tbody button:not(.locate-link)").count(), 0);
    await row("中央电梯 B").getByText("开放", { exact: true }).waitFor();
    assert.equal(await page.locator(".batch-bar, tbody input[type=checkbox]").count(), 0);
    await layout("viewer-closures", true);
    await logout();
    await page.getByText("登录管理后台").waitFor();
    await layout("login");
    const nativeInvalid = await page.evaluate(() => {
      let count = 0;
      const form = document.querySelector(".credentials form");
      form.addEventListener("invalid", () => count++, true);
      form.requestSubmit();
      return count;
    });
    assert.equal(nativeInvalid, 0);
    await page.locator("#username-error").filter({ hasText: "请输入账号。" }).waitFor();
    await layout("login-hint");
    await page.getByPlaceholder("输入账号").fill("BAD");
    await click("登录");
    await page.locator("#username-error").filter({ hasText: "小写字母" }).waitFor();
    await page.getByPlaceholder("输入账号").fill(temp);
    await click("登录");
    await page.locator("#password-error").waitFor();
    await page.getByPlaceholder("输入密码").fill(pass);
    await click("登录");
    await page
      .locator("#captcha-error")
      .filter({ hasText: "请输入图形验证码" })
      .waitFor();
    const picture = page.locator(".captcha-picture img");
    const before = await picture.getAttribute("src");
    await page.locator("#login-captcha").fill("9999");
    await click("登录");
    await page.locator("#captcha-error").filter({ hasText: "验证码不正确" }).waitFor();
    assert.ok(before !== (await picture.getAttribute("src")));
    assert.equal(await page.locator("#login-captcha").inputValue(), "");
    assert.equal(await page.getByPlaceholder("输入密码").inputValue(), pass);
    await layout("captcha-invalid");
    await page.getByPlaceholder("输入密码").fill("");
    await click("显示密码");
    assert.equal(await page.getByPlaceholder("输入密码").getAttribute("type"), "text");
    await click("隐藏密码");
    assert.equal(
      await page.getByPlaceholder("输入密码").getAttribute("type"),
      "password",
    );
    assert.deepEqual(rolesChecked, new Set(["管理员", "采集员", "只读人员", "人事专员"]));
    assert.equal(await page.locator(".login-notice").count(), 0);
    await login(temp, pass);
    await page.context().clearCookies();
    await page.reload();
    await page.locator(".login-notice").filter({ hasText: "请重新登录" }).waitFor();
    await login(temp, pass);
    await page.context().clearCookies();
    await click("刷新数据");
    await page.locator(".login-notice").filter({ hasText: "请重新登录" }).waitFor();
    await page.clock.install();
    await page.reload();
    await page.getByPlaceholder("输入账号").waitFor();
    assert.equal(await page.locator(".login-notice").count(), 0);
    const refresh = (r) => r.url().endsWith("/admin/auth/refresh");
    let renewals = 0;
    context.on("request", (r) => {
      if (refresh(r)) renewals++;
    });
    const credential = async () =>
      (await context.cookies()).find((c) => c.name === "indoorpath_admin");
    await login(temp, pass);
    const initialCookie = await credential();
    const peer = await context.newPage();
    await peer.goto(page.url());
    await peer.locator(".workspace").waitFor();
    await page.bringToFront();
    await click("我的账号", page.locator("aside"));
    await click("修改密码", dialog);
    const draft = field("当前密码");
    await draft.focus();
    const idle = 8 * 3600000;
    await page.clock.fastForward(idle - 290000);
    assert.equal(renewals, 0);
    assert.equal(await page.locator(".session-warning").count(), 0);
    const renewed = page.waitForResponse(refresh);
    await draft.pressSequentially("typing");
    assert.equal((await renewed).status(), 200);
    const replacement = await credential();
    assert.ok(replacement.httpOnly && replacement.value !== initialCookie.value);
    const synchronized = peer.waitForResponse((r) => r.url().endsWith("/admin/auth/me"), {
      timeout: 5000,
    });
    await page.clock.fastForward(291000);
    assert.equal((await synchronized).status(), 200);
    await peer.locator(".workspace").waitFor();
    await peer.close();
    assert.equal(await draft.inputValue(), "typing");
    assert.equal(renewals, 1);
    assert.equal(await page.locator(".session-warning").count(), 0);
    await layout("session-active");
    await page.route(
      "**/admin/auth/refresh",
      (route) => route.abort("internetdisconnected"),
      { times: 1 },
    );
    await page.clock.fastForward(10 * 60000);
    await draft.pressSequentially("a");
    await dialog.locator(".session-warning").waitFor();
    assert.equal(await draft.inputValue(), "typinga");
    await page.clock.fastForward(16000);
    const retryRenewal = page.waitForResponse(refresh);
    await draft.pressSequentially("b");
    assert.equal((await retryRenewal).status(), 200);
    await dialog.locator(".session-warning").waitFor({ state: "hidden" });
    assert.equal(await draft.inputValue(), "typingab");
    // The browser's simulated clock doesn't expire cookies or advance Spring's clock.
    await page.context().clearCookies();
    await page.clock.fastForward(idle);
    await page
      .locator(".login-notice")
      .filter({ hasText: /登录已过期.*重新登录/ })
      .waitFor();
    assert.equal(renewals, 3);
    assert.equal(await page.locator("dialog,.workspace").count(), 0);
    await layout("session-expired");
    console.log("静默续期、标签页同步、断网重试保留输入、闲置过期和主动退出区分通过");
    console.log("map and menus OK", [...rolesChecked]);
    assert.deepEqual(errors, []);
    console.log("browser admin flow OK");
  } finally {
    clearTimeout(timeout);
    await browser?.close();
    web?.httpServer.close();
    api.kill();
    rmSync(dir, { recursive: true, force: true });
  }
})();
