import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import { createDestinationAssistant, validAssistantContext } from "./assistant.js";
import {
  encodeAssistantEvent,
  maxAssistantImageBytes,
  maxAssistantImageChars,
} from "../src/services/assistantWire.js";

try {
  process.loadEnvFile?.(".env.local");
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
const apiKey = (
  process.env.DEEPSEEK_API_KEY ||
  process.env.INDOORPATH_MODEL_API_KEY ||
  ""
).trim();
const baseUrl = process.env.INDOORPATH_MODEL_BASE_URL || "https://api.deepseek.com";
const ask = apiKey ? createDestinationAssistant({ apiKey, baseUrl }) : null;
const cloudbase = process.env.INDOORPATH_ASSISTANT_CLOUDBASE === "1";
const port = cloudbase ? 9000 : Number(process.env.INDOORPATH_ASSISTANT_PORT || 26121);
const host = cloudbase ? "0.0.0.0" : "127.0.0.1";
const assistantPath = "/api/indoorpath/assistant";
const maxBodyBytes = maxAssistantImageChars + 16384;
let inFlight = 0;

function localPreviewEndpoint() {
  const configured = process.env.VITE_INDOORPATH_AI_PREVIEW_URL?.trim();
  if (!configured) return null;
  const url = URL.canParse(configured) ? new URL(configured) : null;
  const lanAddress = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;
  if (
    !url ||
    url.protocol !== "http:" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    Number(url.port || 80) !== port ||
    !/^\/api\/indoorpath\/assistant\/preview\/[0-9a-f]{32}$/.test(url.pathname) ||
    !lanAddress.test(url.hostname) ||
    !Object.values(networkInterfaces()).some((addresses) =>
      addresses?.some(
        (address) => address.family === "IPv4" && address.address === url.hostname,
      ),
    )
  ) {
    console.warn("知楼局域网预览地址需要更新为本机当前的 IPv4 地址和预览路径。");
    return null;
  }
  return url;
}

function send(response, status, data) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  response.end(JSON.stringify(data));
}

function validImage(image) {
  if (typeof image !== "string" || image.length > maxAssistantImageChars) return false;
  const base64 = image.match(
    /^data:image\/(?:jpeg|png|gif|webp);base64,([A-Za-z0-9+/]+={0,2})$/,
  )?.[1];
  return Boolean(
    base64 &&
      base64.length % 4 === 0 &&
      Buffer.byteLength(base64, "base64") <= maxAssistantImageBytes,
  );
}

async function handleAssistant(request, response, path) {
  if (request.method !== "POST" || request.url !== path) {
    send(response, 404, { error: "not_found" });
    return;
  }
  if (cloudbase && !request.headers["x-wx-openid"]) {
    send(response, 403, { error: "wechat_login_required" });
    return;
  }
  if (!ask || inFlight >= 2) {
    send(response, ask ? 429 : 503, { error: ask ? "busy" : "not_configured" });
    return;
  }

  let payload;
  try {
    let bytes = 0;
    const chunks = [];
    for await (const chunk of request.iterator({ destroyOnReturn: false })) {
      bytes += chunk.length;
      if (bytes > maxBodyBytes) {
        send(response, 413, { error: "too_large" });
        request.resume();
        return;
      }
      chunks.push(chunk);
    }
    const {
      questions,
      effort = "low",
      image,
      context,
      stream,
    } = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (
      !Array.isArray(questions) ||
      questions.length < 1 ||
      questions.length > 4 ||
      !questions.every(
        (item) => typeof item === "string" && item.trim() && item.length <= 180,
      ) ||
      !["low", "high"].includes(effort) ||
      !validAssistantContext(context) ||
      (context?.sample && image !== undefined) ||
      (image !== undefined && !validImage(image))
    ) {
      send(response, 400, { error: "invalid_request" });
      return;
    }
    payload = { questions, effort, image, context, stream: stream === true };
  } catch {
    if (!response.destroyed) send(response, 400, { error: "invalid_request" });
    return;
  }
  if (inFlight >= 2) {
    send(response, 429, { error: "busy" });
    return;
  }
  if (response.destroyed) return;

  const controller = new AbortController();
  response.once("close", () => controller.abort());
  const emit = (event) => {
    if (response.destroyed) return;
    const line = encodeAssistantEvent(event);
    response.write(cloudbase ? `data: ${line}\n` : line);
  };
  try {
    inFlight++;
    if (payload.stream) {
      response.writeHead(200, {
        "Content-Type": cloudbase
          ? "text/event-stream; charset=utf-8"
          : "application/x-ndjson; charset=utf-8",
        "Cache-Control": "no-store, no-transform",
        "X-Accel-Buffering": "no",
      });
      response.flushHeaders();
      if (cloudbase) response.write(": connected\n\n");
    }
    const result = await ask(payload, {
      emit: payload.stream ? emit : undefined,
      signal: controller.signal,
    });
    if (response.destroyed) return;
    if (payload.stream) {
      emit({ type: "done", ...result });
      response.end();
    } else {
      send(response, 200, result);
    }
  } catch (error) {
    if (response.destroyed) return;
    const code = error.code === "invalid_key" ? "invalid_key" : "upstream_unavailable";
    if (payload.stream) {
      emit({ type: "error", error: code });
      response.end();
    } else {
      send(response, 502, { error: code });
    }
  } finally {
    inFlight--;
  }
}

const server = createServer((request, response) =>
  handleAssistant(request, response, assistantPath),
);
server.listen(port, host, () => {
  console.log(
    "知楼 AI 服务 http://" +
      host +
      ":" +
      port +
      (ask ? "（DeepSeek Flash）" : "（未配置 API Key）"),
  );
});

const preview = cloudbase ? null : localPreviewEndpoint();
if (preview && ask) {
  const lan = createServer((request, response) =>
    handleAssistant(request, response, preview.pathname),
  );
  lan.on("error", (error) => console.warn("知楼局域网预览启动失败", error.code));
  lan.listen(port, preview.hostname, () => {
    console.log("知楼微信局域网预览已启动 " + preview.origin);
  });
}
