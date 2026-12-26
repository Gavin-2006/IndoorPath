import { serviceUrl } from "./indoorApi.js";
import { roomsByKey } from "../data/building.js";
import { assistantChunkText, readAssistantEvents } from "./assistantWire.js";

function assistantUrl() {
  return serviceUrl("/api/indoorpath/assistant");
}

function assistantCloudEnv() {
  // #ifdef MP-WEIXIN
  return import.meta.env?.VITE_INDOORPATH_AI_CLOUD_ENV?.trim() || "";
  // #endif
  return "";
}

function assistantError(code, status) {
  if (code === "not_configured")
    return new Error("向导还没开通，可以先用「房间目录」找房间。");
  if (code === "invalid_key") return new Error("向导暂时用不了，请稍后再试。");
  if (code === "wechat_login_required")
    return new Error("没能确认微信登录状态，请重新打开小程序。");
  if (code === "conflict" || status === 409)
    return new Error("地点或通行信息已更新，请点「重试」获取最新回答。");
  if (code === "upstream_unavailable" || status === 502)
    return new Error("回答中断了，请点「重试」。");
  if (code === "image_too_large" || status === 413)
    return new Error("照片太大了，只保留房间号和名称再试。");
  if (code === "invalid_request" || status === 400)
    return new Error("请检查问题或照片格式，再试一次。");
  if (status === 401 || status === 403)
    return new Error("暂时无法使用向导，可以先用「房间目录」找房间。");
  if (code === "rate_limited" || status === 429)
    return new Error("向导正忙，请稍后再试。");
  if (code === "unavailable" || status === 503)
    return new Error("向导服务暂时不可用，请稍后重试。");
  if (status === 408 || status === 504)
    return new Error("等了太久还没收到回答，请重试。");
  if (status === 404) return new Error("暂时找不到向导服务，请稍后再试。");
  return new Error("暂时连不上向导，请检查网络后重试。");
}

function httpError(status, data) {
  if (typeof data?.error === "string") return assistantError(data.error, status);
  try {
    return assistantError(JSON.parse(assistantChunkText(data)).error, status);
  } catch {
    return assistantError(undefined, status);
  }
}

// #ifdef H5
function openBrowserStream(url, data, { chunk, end, fail }) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 85_000);
  void (async () => {
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
        signal: controller.signal,
      });
      if (!response.ok) throw httpError(response.status, await response.text());
      const reader = response.body?.getReader();
      if (reader) {
        let packet = await reader.read();
        while (!packet.done) {
          chunk(packet.value);
          packet = await reader.read();
        }
      } else {
        chunk(await response.text());
      }
      end();
    } catch (error) {
      fail(
        error.name === "AbortError"
          ? assistantError(undefined, 408)
          : error instanceof TypeError
            ? assistantError()
            : error,
      );
    } finally {
      clearTimeout(timeout);
    }
  })();
  return () => controller.abort();
}
// #endif

// #ifdef MP-WEIXIN
let cloudInitialized = false;

function weChatRequestError(error, url) {
  const reason = error?.errMsg || "";
  const loopback = url.startsWith("http://127.0.0.1:");
  const lanPreview = url.includes("/api/indoorpath/assistant/preview/");
  if (/domain list|域名校验/i.test(reason)) {
    if (loopback)
      return new Error("微信拦截了本机 AI 请求。请检查开发者工具的本地域名校验设置。");
    if (lanPreview) return new Error("请把手机和电脑连到同一个 Wi-Fi，再试一次。");
    return new Error("微信暂时连不上向导，请稍后再试。");
  }
  if (/timeout|timed out/i.test(reason))
    return new Error("等了太久还没收到回答，请重试。");
  if (loopback)
    return new Error("微信模拟器未能连到本机 AI 服务。请确认开发服务已启动。");
  if (lanPreview)
    return new Error("手机连不上电脑里的向导，请检查两台设备是否连着同一个 Wi-Fi。");
  return assistantError();
}

function openWeChatStream(url, env, data, { chunk, end, fail }) {
  let receivedChunks = false;
  let cancelled = false;
  let task;

  function cancel(error = new Error("已停止回答")) {
    if (cancelled) return;
    cancelled = true;
    fail(error);
    task?.abort?.();
  }

  function receive({ data: received }) {
    if (cancelled) return;
    try {
      receivedChunks = true;
      chunk(received);
    } catch (error) {
      cancel(error);
    }
  }

  const callbacks = {
    header: { "Content-Type": "application/json" },
    data,
    enableChunked: true,
    success(response) {
      if (cancelled) return;
      if (response.statusCode !== 200) {
        fail(httpError(response.statusCode, response.data));
        return;
      }
      try {
        if (!receivedChunks && response.data) chunk(response.data);
        end();
      } catch (error) {
        fail(error);
      }
    },
    fail(error) {
      if (cancelled) return;
      fail(
        env ? new Error("暂时连不上向导，请稍后重试。") : weChatRequestError(error, url),
      );
    },
  };

  if (env) {
    if (!wx.cloud?.callHTTPFunction) throw new Error("请更新微信后再试。");
    if (!cloudInitialized) {
      wx.cloud.init({ env });
      cloudInitialized = true;
    }
    task = wx.cloud.callHTTPFunction({
      ...callbacks,
      config: { env },
      name: "indoorpath-assistant",
      path: "/api/indoorpath/assistant",
      method: "post",
      onChunkedReceived: receive,
    });
  } else {
    task = wx.request({
      ...callbacks,
      url,
      method: "POST",
      responseType: "arraybuffer",
      dataType: "text",
      timeout: 85_000,
    });
    task.onChunkReceived?.(receive);
  }
  return cancel;
}
// #endif

export function askDestinationAssistant(payload, onUpdate) {
  const url = assistantUrl();
  const env = "";
  let abort = () => {};
  const result = new Promise((resolve, reject) => {
    if (!url && !env) {
      reject(new Error("向导还没开通，可以先用「房间目录」找房间。"));
      return;
    }
    let answer;
    let streamError;
    const chunk = readAssistantEvents(
      (event) => {
        if (event.type === "done") answer = event;
        else if (event.type === "error") streamError = assistantError(event.error);
        else onUpdate(event);
      },
      { sse: Boolean(env) },
    );
    const callbacks = {
      chunk,
      end() {
        if (streamError) {
          reject(streamError);
        } else if (Array.isArray(answer?.roomKeys)) {
          const rooms = [...new Set(answer.roomKeys)]
            .map((key) => roomsByKey.get(key))
            .filter(Boolean);
          resolve({
            ...answer,
            rooms: answer.updateRequired ? answer.cards || [] : rooms,
          });
        } else {
          reject(new Error("回答中断了，请点「重试」。"));
        }
      },
      fail: reject,
    };
    const data = { ...payload, stream: true };
    // #ifdef H5
    abort = openBrowserStream(url, data, callbacks);
    // #endif
    // #ifdef MP-WEIXIN
    abort = openWeChatStream(url, env, data, callbacks);
    // #endif
  });
  return { result, abort };
}

export function hasDestinationAssistant() {
  return Boolean(assistantUrl());
}
