import { examplesIndex } from "./scenes.js";
// node docs/prototype-v2/build.mjs — no network or application build required.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build, transform } from "esbuild";
import { destinationFor, floors, totalFloors } from "../../src/data/building.js";
import { floorConnections } from "../../src/data/floorConnections.js";
const root = fileURLToPath(new URL("./", import.meta.url));
const out = root + "../交付物/离线原型/prototype-v2/",
  work = root + "../../work/prototype-v2/";
mkdirSync(out, { recursive: true });
mkdirSync(work, { recursive: true });
// Include only prototype fields. Reuse the real pathfinder with a compact two-floor catalog.
const minimal = floors.map(
  ({ building, rooms, facilities, startPoints, nodes, edges }) => ({
    building: { floor: building.floor, corridors: building.corridors },
    rooms: rooms.map(
      ({
        id,
        floor,
        code,
        area,
        tags,
        name,
        zone,
        zoneName,
        x,
        z,
        width,
        depth,
        doorX,
        doorZ,
        anchor,
        parts,
        outline,
      }) => ({
        id,
        floor,
        code,
        area,
        tags,
        name,
        zone,
        zoneName,
        x,
        z,
        width,
        depth,
        doorX,
        doorZ,
        anchor,
        parts,
        outline,
      }),
    ),
    facilities: facilities.map(
      ({ id, x, z, width, depth, kind, navigationDisabled }) => ({
        id,
        x,
        z,
        width,
        depth,
        kind,
        navigationDisabled,
      }),
    ),
    startPoints,
    nodes: nodes.map(({ id, x, z, name, kind, zone, navigationDisabled }) => ({
      id,
      x,
      z,
      name,
      kind,
      zone,
      navigationDisabled,
    })),
    edges,
  }),
);
const defs =
  "export const totalFloors=" +
  totalFloors +
  ",floors=" +
  JSON.stringify(minimal) +
  ", {rooms,nodes,edges}=floors[0],floorConnections=" +
  JSON.stringify(floorConnections.map(({ disabledReason, ...c }) => c)) +
  `;\nexport ${destinationFor.toString()}`;
const js = (
  await build({
    entryPoints: [root + "app.js"],
    write: false,
    format: "iife",
    define: { "import.meta.env": "{}" },
    bundle: true,
    minify: true,
    charset: "utf8",
    target: "es2020",
    plugins: [
      {
        name: "catalog",
        setup(b) {
          b.onResolve({ filter: /data\/(building|floorConnections)\.js$/ }, () => ({
            path: "catalog",
            namespace: "v2",
          }));
          b.onLoad({ filter: /.*/, namespace: "v2" }, () => ({ contents: defs }));
        },
      },
    ],
  })
).outputFiles[0].text;
const css = (
  await transform(readFileSync(root + "style.css", "utf8"), {
    loader: "css",
    minify: true,
    charset: "utf8",
  })
).code;
const template =
  '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#fbfaf7"><title>知楼 2.0 · 双理楼移动导览</title><style>' +
  css +
  '</style></head><body data-start="home"><main id="app"><div id="scene"><canvas id="map" aria-label="双理楼模型，分层时上下滑动查看楼层，左右拖动旋转，双指缩放"></canvas></div><div id="ui"></div><div class="toast" role="status" id="toast"></div></main><script>' +
  js.replaceAll("</script", "<\\/script") +
  "</script></body></html>";
writeFileSync(out + "知楼2.0-双理楼移动导览.html", template);
writeFileSync(work + "index.html", template);
mkdirSync(work + "preview/", { recursive: true });
writeFileSync(work + "preview/index.html", template);
writeFileSync(work + "preview/Modao.txt", "\uFEFF" + template);
const gallery = template
  .replace('data-start="home"', 'data-start="gallery"')
  .replace(
    "<title>知楼 2.0 · 双理楼移动导览</title>",
    "<title>知楼 2.0 · 功能索引</title>",
  );
writeFileSync(out + "知楼2.0-功能索引.html", gallery);
writeFileSync(work + "preview/gallery.html", gallery);
for (const [page] of examplesIndex.slice(1)) {
  if (page === "offline") {
    writeFileSync(
      out + "知楼2.0-恢复导航.html",
      template
        .replace('data-start="home"', 'data-start="offline"')
        .replace(
          "<title>知楼 2.0 · 双理楼移动导览</title>",
          "<title>知楼 2.0 · 恢复导航</title>",
        ),
    );
  }
  writeFileSync(
    work + "preview/" + page + ".html",
    template.replace('data-start="home"', 'data-start="' + page + '"'),
  );
}
console.log("单文件", Buffer.byteLength(template), "bytes ·", template.length, "chars");
