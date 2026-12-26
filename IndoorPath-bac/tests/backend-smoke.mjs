// Run the packaged local profile on an ephemeral loopback port. No external services.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const jar = new URL("../target/indoorpath-api.jar", import.meta.url);
assert.ok(existsSync(jar), "请先运行 mvn clean verify");
const child = spawn(
  "java",
  [
    "-jar",
    fileURLToPath(jar),
    "--server.address=127.0.0.1",
    "--server.port=0",
    "--spring.profiles.active=local",
    "--spring.config.location=classpath:/",
  ],
  {
    env: {
      PATH: process.env.PATH,
      JAVA_HOME: process.env.JAVA_HOME,
      TMPDIR: process.env.TMPDIR,
      TEMP: process.env.TEMP,
      TMP: process.env.TMP,
      SystemRoot: process.env.SystemRoot,
    },
    stdio: ["ignore", "pipe", "inherit"],
  },
);
const timeout = setTimeout(() => child.kill(), 30000);
try {
  let port;
  for await (const line of createInterface({ input: child.stdout })) {
    if (/ERROR|Caused by/.test(line)) console.error(line);
    port = line.match(/Tomcat started on port (\d+)/)?.[1];
    if (port) break;
  }
  assert.ok(port, "后端未能启动");
  const base = "http://127.0.0.1:" + port;
  const path = "/api/indoorpath/v1/health";
  const response = await fetch(base + path);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.data.status, "UP");
  assert.ok(body.requestId);
  assert.equal(response.headers.get("x-request-id"), body.requestId);
  const docs = await (await fetch(base + "/v3/api-docs")).json();
  assert.ok(docs.paths[path].get);
  const restricted = await fetch(base + "/api/indoorpath/v1/admin/publications");
  assert.equal(restricted.status, 401);
  assert.equal((await restricted.json()).error, "unauthorized");
  console.log("Spring Boot · 数据库连接、请求编号、接口文档和权限检查均通过");
} finally {
  clearTimeout(timeout);
  child.kill();
}
