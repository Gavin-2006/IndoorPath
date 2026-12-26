import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const backend = new URL("../../IndoorPath-bac/", import.meta.url);
export const backendJar = fileURLToPath(new URL("target/indoorpath-api.jar", backend));

export function verifyBackend(jar = backendJar) {
  let files;
  try {
    files = new Set(
      execFileSync("jar", ["tf", jar], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      }).split(/\r?\n/),
    );
  } catch {
    throw Error("无法读取后端 JAR，请确认已安装 JDK 21 并运行 npm run build:backend。");
  }
  const migrations = readdirSync(
    new URL("src/main/resources/db/migration/", backend),
  ).filter((name) => /^V\d+.*\.sql$/.test(name));
  const javaMigrations = readdirSync(new URL("src/main/java/db/migration/", backend))
    .filter((name) => /^V\d+.*\.java$/.test(name))
    .map((name) => name.replace(/\.java$/, ".class"));
  const surveys = readdirSync(new URL("src/main/resources/db/survey/", backend)).filter(
    (name) => name.endsWith(".sql"),
  );
  const required = [
    "com/indoorpath/catalog/BuildingController.class",
    "com/indoorpath/catalog/FloorObjects$NodeMove.class",
    "com/indoorpath/catalog/RoutePoints.class",
    "com/indoorpath/catalog/LiftCars.class",
    "com/indoorpath/catalog/RoamSettings.class",
    "com/indoorpath/catalog/RoamController.class",
    "com/indoorpath/catalog/XiaozhuActions.class",
    "com/indoorpath/assistant/XiaozhuChat.class",
    "roam-doors.txt",
    ...[...migrations, ...javaMigrations].map((name) => "db/migration/" + name),
    ...surveys.map((name) => "db/survey/" + name),
  ];
  const missing = required.filter((item) => !files.has("BOOT-INF/classes/" + item));
  if (missing.length)
    throw Error(
      "后端包缺少 " + missing.join("、") + "，请先运行 npm run build:backend。",
    );
}
