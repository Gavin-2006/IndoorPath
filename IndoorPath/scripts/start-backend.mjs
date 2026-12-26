import { spawn } from "node:child_process";
import { once } from "node:events";
import { copyFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { backendJar, verifyBackend } from "./local-backend.mjs";

// Spring loads nested JAR entries lazily. A Maven rebuild can replace them mid-run.
const directory = mkdtempSync(join(tmpdir(), "indoorpath-spring-"));
const runtimeJar = join(directory, "indoorpath-api.jar");
const args = process.argv.slice(2);
const mysql = args[0] === "--mysql";
try {
  copyFileSync(backendJar, runtimeJar);
  verifyBackend(runtimeJar);
  if (mysql) {
    args.splice(
      0,
      1,
      "--spring.profiles.active=local,mysql",
      "--spring.config.additional-location=file:./config/application-mysql.properties,optional:file:../IndoorPath/.env.local[.properties]",
    );
  }
  const child = spawn("java", ["-jar", runtimeJar, ...args], {
    cwd: mysql ? new URL("../../IndoorPath-bac/", import.meta.url) : process.cwd(),
    stdio: "inherit",
  });
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"])
    process.once(signal, () => child.kill(signal));
  const [code, signal] = await once(child, "exit");
  process.exitCode = code ?? (signal === "SIGINT" || signal === "SIGTERM" ? 0 : 1);
} finally {
  rmSync(directory, { recursive: true, force: true });
}
