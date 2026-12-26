import assert from "node:assert/strict";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createServer } from "vite";
import admin from "../admin/vite.config.js";

test("管理端运行期间能导入新建的共享地图模块", async (t) => {
  const base = await mkdtemp(join(await realpath(tmpdir()), "indoorpath-vite-"));
  t.after(() => rm(base, { recursive: true, force: true }));
  const root = join(base, "admin");
  const data = join(base, "src", "data");
  await mkdir(root);
  await mkdir(data, { recursive: true });
  await writeFile(join(base, "package.json"), "{}");
  await writeFile(join(data, "building.js"), "export const building = 1;");
  await writeFile(join(root, "main.js"), 'import "../src/data/building.js";');
  await writeFile(join(root, "api.js"), 'import "../src/data/shuangliExit.js";');

  const server = await createServer({
    ...admin,
    configFile: false,
    root,
    server: { ...admin.server, hmr: false },
    css: { postcss: { plugins: [] } },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  try {
    // Resolve a sibling first to exercise a directory already read by Vite.
    await server.transformRequest("/main.js");
    await writeFile(join(data, "shuangliExit.js"), "export const exit = 1;");
    const result = await server.transformRequest("/api.js");
    assert.match(result.code, /src\/data\/shuangliExit\.js/);
  } finally {
    await server.close();
  }
});
