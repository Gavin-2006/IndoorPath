// Local acceptance only. Serve compiled visitor assets, never the project root or admin API.
import { createServer, request } from "node:http";
import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  createReadStream,
  existsSync,
  statSync,
} from "node:fs";
import { resolve, extname, sep } from "node:path";
import { randomBytes } from "node:crypto";
import { networkInterfaces } from "node:os";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const QRCode = require("qrcode-terminal/vendor/QRCode");
const host = process.argv[2],
  port = 26125;
if (
  !Object.values(networkInterfaces())
    .flat()
    .some((i) => i.family === "IPv4" && i.address === host && !i.internal) ||
  !/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)
)
  throw Error("请指定本机局域网 IPv4 地址");
const prefix = "/" + randomBytes(18).toString("hex");
const base = "http://" + host + ":" + port;
const root = resolve("dist/build/h5");
const work = resolve("work/phone");
mkdirSync(work, { recursive: true });
const mini = resolve("dist/phone/mp-weixin");
function build(name, env = {}) {
  const result = spawnSync("npm", ["run", name], {
    env: { ...process.env, ...env },
    stdio: "inherit",
  });
  if (result.status !== 0) process.exit(result.status || 1);
}
build("build:h5", { VITE_INDOORPATH_API_ORIGIN: "" });
build("build:mp-weixin", {
  VITE_INDOORPATH_API_ORIGIN: base + prefix,
  UNI_OUTPUT_DIR: mini,
});
const config = mini + "/project.config.json";
const project = JSON.parse(readFileSync(config, "utf8"));
project.setting.urlCheck = false;
writeFileSync(config, JSON.stringify(project, null, 2));
const url = base + prefix + "/";
const qr = new QRCode(-1, 1);
qr.addData(url);
qr.make();
const n = qr.getModuleCount();
let path = "";
for (let y = 0; y < n; y++)
  for (let x = 0; x < n; x++)
    if (qr.isDark(y, x)) path += "M" + (x + 4) + " " + (y + 4) + "h1v1h-1z";
writeFileSync(
  work + "/phone.svg",
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' +
    (n + 8) +
    " " +
    (n + 8) +
    '" width="492" height="492" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="white"/><path d="' +
    path +
    '"/></svg>',
);
const mime = {
  ".js": "application/javascript",
  ".css": "text/css",
  ".html": "text/html; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".wasm": "application/wasm",
  ".json": "application/json",
};
const app = createServer((req, res) => {
  const reject = () => {
    res.writeHead(404);
    res.end();
  };
  if (
    req.headers.host !== host + ":" + port ||
    !req.url.startsWith("/") ||
    req.url.startsWith("//")
  )
    return reject();
  const authorized = (req.headers.cookie || "")
    .split("; ")
    .includes("preview=" + prefix.slice(1));
  const direct = req.url.startsWith(prefix + "/");
  if (!direct && !authorized) return reject();
  const address = direct ? req.url.slice(prefix.length) : req.url;
  if (address === "/" && direct) {
    res.writeHead(302, {
      "set-cookie":
        "preview=" +
        prefix.slice(1) +
        "; HttpOnly; SameSite=Strict; Path=/; Max-Age=14400",
      location: "/",
      "cache-control": "no-store",
    });
    return res.end();
  }
  if (
    (req.method === "GET" &&
      /^\/api\/indoorpath\/v1\/public\/buildings\/[a-zA-Z0-9_-]+\/(manifest|snapshot|passages)(\?[^#]*)?$/.test(
        address,
      )) ||
    (req.method === "POST" && address === "/api/indoorpath/assistant")
  ) {
    const upstream = request(
      {
        host: "127.0.0.1",
        port: 26122,
        method: req.method,
        path: address,
        headers: { "content-type": "application/json" },
      },
      (r) => {
        res.writeHead(r.statusCode, {
          "content-type": r.headers["content-type"] || "application/json",
          "cache-control": "no-store",
        });
        r.pipe(res);
      },
    );
    upstream.on("error", () => {
      if (!res.headersSent) res.writeHead(502);
      res.end();
    });
    res.on("close", () => upstream.destroy());
    return req.pipe(upstream);
  }
  if (req.method !== "GET" || !authorized) return reject();
  const file = resolve(
    root,
    "." + (address === "/" ? "/index.html" : address.split("?")[0]),
  );
  if (
    !file.startsWith(root + sep) ||
    !mime[extname(file)] ||
    !existsSync(file) ||
    !statSync(file).isFile()
  )
    return reject();
  res.writeHead(200, {
    "Content-Type": mime[extname(file)],
    "Cache-Control": "no-store",
  });
  createReadStream(file).pipe(res);
});
app.listen(port, host, () => console.log("手机预览已启动，有效期 4 小时", url));
setTimeout(() => app.close(), 4 * 60 * 60 * 1000).unref();
