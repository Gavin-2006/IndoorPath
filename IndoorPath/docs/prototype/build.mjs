// Regenerate the portable Canvas board from current surveyed data and routing.
// Run from the repository root: node docs/prototype/build.mjs
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { floors } from "../../src/data/building.js";
import { routeBetweenFloors } from "../../src/services/routing.js";
const data = {
  floors: floors.map(({ building, rooms, facilities, startPoints }) => ({
    building,
    rooms,
    facilities,
    startPoints,
  })),
  route: routeBetweenFloors(1, "main-entry", 2, "6207", "stairs"),
  lift: routeBetweenFloors(1, "main-entry", 2, "6207", "lift"),
  local: routeBetweenFloors(2, "hall-center", 2, "6207", "stairs"),
};
const dataScript = `window.INDOORPATH_PROTOTYPE_DATA = ${JSON.stringify(data)};\n`;
writeFileSync(new URL("./data.js", import.meta.url), dataScript);
const html = readFileSync(new URL("./index.html", import.meta.url), "utf8")
  .replace('<script src="./data.js"></script>', () => `<script>${dataScript}</script>`)
  .replace(
    '<script src="./renderer.js"></script>',
    () =>
      `<script>${readFileSync(new URL("./renderer.js", import.meta.url), "utf8")}</script>`,
  );
mkdirSync(new URL("../交付物/离线原型/prototype/", import.meta.url), { recursive: true });
writeFileSync(
  new URL("../交付物/离线原型/prototype/知楼-Canvas情景原型.html", import.meta.url),
  html,
);
