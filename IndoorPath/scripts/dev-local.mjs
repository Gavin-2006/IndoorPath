import { spawn } from "node:child_process";
import { watchFile } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { verifyBackend, backendJar } from "./local-backend.mjs";

// Keep each npm command and its descendants together on macOS/Linux.
const children = new Set();
let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) {
    if (!child.pid) continue;
    try {
      process.kill(-child.pid, "SIGTERM");
    } catch (error) {
      if (error.code !== "ESRCH") console.error(error.message);
    }
  }
}
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, () => stop(0));

function start(script) {
  const child = spawn("npm", ["run", script], {
    detached: true,
    stdio: ["ignore", "inherit", "inherit"],
  });
  children.add(child);
  child.once("error", (error) => {
    console.error(error.message);
    stop(1);
  });
  child.once("exit", () => {
    children.delete(child);
    if (stopping) return;
    console.error(`npm run ${script} 已退出，请检查上方日志。`);
    stop(1);
  });
}

async function springReady() {
  try {
    const response = await fetch("http://127.0.0.1:26122/api/indoorpath/v1/health", {
      signal: AbortSignal.timeout(1000),
    });
    return response.ok && (await response.json()).data?.status === "UP";
  } catch {
    return false;
  }
}

if (await springReady()) {
  console.error("本机 Spring 已在运行。请先关闭原来的开发服务，再统一启动。");
  process.exitCode = 1;
} else if (!stopping) {
  try {
    verifyBackend();
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
  // Reproducible JARs can have a fixed mtime. A rebuild may replace the inode.
  watchFile(backendJar, { persistent: false }, (current, previous) => {
    if (
      !stopping &&
      current.size &&
      (current.ino !== previous.ino || current.ctimeMs !== previous.ctimeMs)
    )
      console.warn(
        "后端已重新打包。当前 Spring 仍在使用旧版，请按 Ctrl+C 后重新运行 npm run dev:local。",
      );
  });
  start("start:backend:mysql");
  const deadline = Date.now() + 60000;
  while (!stopping && !(await springReady())) {
    if (Date.now() > deadline) {
      console.error("等待 Spring 启动超时，请检查数据库连接和后端日志。");
      stop(1);
      break;
    }
    await delay(500);
  }
  if (!stopping) {
    start("dev:admin");
    start("dev");
    start("dev:mp-weixin");
  }
}
