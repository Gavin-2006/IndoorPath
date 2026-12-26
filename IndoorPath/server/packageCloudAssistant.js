import { execFileSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const output = join(root, "dist", "cloudbase");
const name = "indoorpath-assistant.zip";
const files = [
  "server/index.js",
  "server/assistant.js",
  "src/data/building.js",
  "src/data/catalogSnapshot.js",
  "src/data/navigationRestrictions.js",
  "src/data/floors/floor1.js",
  "src/data/floors/floor2.js",
  "src/services/assistantWire.js",
];

mkdirSync(output, { recursive: true });
const staging = mkdtempSync(join(output, ".pack-"));
try {
  const code = join(staging, "code");
  for (const file of files) {
    const target = join(code, file);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(join(root, file), target);
  }
  const bootstrap = join(code, "scf_bootstrap");
  copyFileSync(join(root, "server", "scf_bootstrap"), bootstrap);
  chmodSync(bootstrap, 0o755);
  writeFileSync(join(code, "package.json"), '{"type":"module","private":true}\n');

  const archive = join(staging, name);
  execFileSync("zip", ["-q", "-r", archive, "."], { cwd: code });
  renameSync(archive, join(output, name));
  console.log(`微信 HTTP 云函数包已生成 dist/cloudbase/${name}`);
} finally {
  rmSync(staging, { recursive: true, force: true });
}
