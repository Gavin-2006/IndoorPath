import survey from "../data/wifiSurvey.js";
import { buildingId } from "../data/catalogSnapshot.js";
import { accessPoints, getFloor } from "../data/building.js";

// Keep the original error in exported samples, but show the visitor a next step.
export function wifiErrorText(message = "") {
  if (/浏览器读不到/.test(message)) return message;
  if (/privacy|隐私/i.test(message))
    return "请先在微信中同意小程序的隐私保护指引，再重试。";
  if (/wifi not turned on|12005/i.test(message))
    return "请打开手机的 Wi-Fi 并连接 jxnu_stu。";
  if (/gps not turned on|12006/i.test(message)) return "请打开手机的定位服务，再重试。";
  if (/12011|in background/i.test(message))
    return "请保持小程序在前台，再点一次 Wi-Fi 定位。";
  if (/disconnect|not connected|未连接|断开/i.test(message))
    return "Wi-Fi 断开了。连上后再点「开始记录」。";
  if (/permission|auth deny|denied|权限不足|拒绝/i.test(message))
    return "微信没有读取 Wi-Fi 的权限。请检查手机和小程序的权限设置。";
  if (/time[ -]?out|timed out|超时/i.test(message))
    return "读取 Wi-Fi 超时了。请检查连接，再试一次。";
  return "没读到 Wi-Fi 信息。请检查网络连接和微信权限，再试一次。";
}

export function normalizeBssid(value = "") {
  if (typeof value !== "string") return "";
  const raw = value.trim().toLowerCase();
  const parts = /^[\da-f]{12}$/.test(raw) ? raw.match(/../g) : raw.split(/[:-]/);
  return parts.length === 6 && parts.every((p) => /^[0-9a-f]{1,2}$/.test(p))
    ? parts.map((p) => p.padStart(2, "0")).join(":")
    : "";
}
export function matchAccessPoint(bssid, entries = accessPoints) {
  const key = usableBssid(bssid);
  return key
    ? entries.find((ap) => ap.bssids.some((id) => normalizeBssid(id) === key)) || null
    : null;
}
export function usableBssid(value) {
  const key = normalizeBssid(value);
  return ["00:00:00:00:00:00", "02:00:00:00:00:00", "ff:ff:ff:ff:ff:ff"].includes(key)
    ? ""
    : key;
}

// Keep Wi-Fi initialization within this reader, with bounded waits for native callbacks.
export function createConnectedWifiReader(api, timeoutMs = 8000) {
  let ready = false;
  function request(method, options = {}) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const finish = (callback, value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        callback(value);
      };
      const timer = setTimeout(
        () => finish(reject, { errMsg: "Wi-Fi 读取超时，请检查连接与权限后重试。" }),
        timeoutMs,
      );
      try {
        api[method]({
          ...options,
          success: (value) => finish(resolve, value),
          fail: (error) => finish(reject, error),
        });
      } catch (error) {
        finish(reject, error);
      }
    });
  }
  function settings(method) {
    try {
      return api[method]?.() || {};
    } catch {
      return {};
    }
  }
  const scope = "scope.userLocation";
  const miniDenied = {
    action: "mini",
    hint: "请在小程序设置中允许使用位置信息，以读取当前热点编号。",
  };
  const appDenied = {
    action: "app",
    hint: "请在手机设置里允许微信使用位置，并开启精确位置，再返回重试。",
  };
  async function connected(partialInfo, active) {
    if (!ready) {
      await request("startWifi");
      ready = true;
    }
    if (!active()) return {};
    const result = await request("getConnectedWifi", { partialInfo });
    const info = result?.wifi || result?.wifiInfo || result || {};
    const name = String(info.SSID ?? info.ssid ?? "")
      .trim()
      .replace(/^"(.+)"$/, "$1");
    return {
      ...info,
      SSID: /^<unknown ssid>$/i.test(name) ? "" : name,
      BSSID: usableBssid(info.BSSID) || usableBssid(info.bssid),
      rawBSSID: info.BSSID || info.bssid || "",
    };
  }
  async function readForLocation(active) {
    const platform = String(
      settings("getDeviceInfo").platform || settings("getSystemInfoSync").platform,
    ).toLowerCase();
    let lastError, latest;
    async function attempt(partial) {
      try {
        const info = await connected(partial, active);
        if (info.BSSID || info.SSID) latest = info;
        return info.BSSID ? info : null;
      } catch (error) {
        const code = Number(error?.errCode);
        const message = error?.errMsg || "";
        if (
          code === 12005 ||
          code === 12011 ||
          /disconnect|not connected|privacy|隐私|超时/i.test(message)
        )
          throw error;
        if (
          ![12006, 12007, 12010].includes(code) &&
          !/auth|permission|denied|权限/i.test(message)
        )
          throw error;
        lastError = error;
        return null;
      }
    }
    async function read() {
      const full = await attempt(false);
      // Only the current connection is relevant. Never combine radios from two reads.
      if (
        full ||
        !ready ||
        platform !== "ios" ||
        !active() ||
        (latest?.SSID && latest.SSID !== "jxnu_stu")
      )
        return full;
      return attempt(true);
    }
    let info = await read();
    if (info || !active()) return info;
    if (latest?.SSID && latest.SSID !== "jxnu_stu") return latest;
    const system = settings("getSystemSetting");
    if (system.wifiEnabled === false) throw { errCode: 12005 };
    if (system.locationEnabled === false) {
      throw { hint: "手机的定位服务已关闭。请在系统设置中打开定位服务，再返回重试。" };
    }
    const auth = settings("getAppAuthorizeSetting");
    if (auth.locationAuthorized === "denied" || auth.locationReducedAccuracy === true)
      throw appDenied;
    if (api.getSetting) {
      const permissions = (await request("getSetting")).authSetting || {};
      if (!active()) return;
      if (permissions[scope] === false) throw miniDenied;
      if (permissions[scope] !== true && api.authorize) {
        try {
          await request("authorize", { scope });
        } catch (error) {
          if (/deny|denied|拒绝/i.test(error?.errMsg)) throw miniDenied;
          throw error;
        }
        if (!active()) return;
        info = await read();
        if (info) return info;
      }
    }
    if (latest?.SSID && latest.SSID !== "jxnu_stu") return latest;
    if (
      !latest &&
      Number(lastError?.errCode) === 12006 &&
      !/auth|permission/i.test(lastError?.errMsg || "")
    )
      throw { hint: "请开启手机定位服务，并允许微信在使用期间获取位置。", action: "app" };
    throw {
      action: "app",
      hint:
        (latest?.SSID
          ? "已连接 jxnu_stu，但微信未返回热点编号。"
          : "微信未返回当前热点编号。") +
        "请检查微信的位置和精确位置权限，重新连接 jxnu_stu 后重试。",
    };
  }
  return async ({ interactive = false, active = () => true } = {}) => {
    try {
      if (!active()) return;
      if (!interactive) return await connected(false, active);
      try {
        return await readForLocation(active);
      } catch (error) {
        if (Number(error?.errCode) !== 12000 || !active()) throw error;
        ready = false;
        return await readForLocation(active);
      }
    } catch (error) {
      ready = false;
      throw error;
    }
  };
}
let nativeReader;
export function readConnectedWifi(options) {
  // #ifdef MP-WEIXIN
  nativeReader ||= createConnectedWifiReader(wx);
  return nativeReader(options);
  // #endif
  // #ifndef MP-WEIXIN
  return Promise.reject({
    errMsg: "浏览器读不到 Wi-Fi，请用微信小程序。",
  });
  // #endif
}

const sceneNames = {
  hall: "入口大厅",
  lift: "电梯厅",
  east: "东区走廊入口",
  corridor: "东区走廊",
  central: "中部走廊",
  west: "西区走廊",
  middle: "东区走廊中段",
  end: "东区走廊尽头",
  steps: "中部楼梯",
};
const groundPoints = {
  hall: "main-entry",
  lift: "lift-start",
  east: "hall-east",
  end: "east-entry",
};
const upperPoints = {
  lift: "lift-start",
  east: "hall-east",
  middle: "east-mid",
  end: "east-end",
};

// The index contains no timestamps, device identifiers or verbatim radio addresses.
export function surveyKey(id) {
  let hash = 2166136261;
  for (const c of id) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619);
  return (hash >>> 0).toString(16);
}

// A survey on the stairs can be seen from either landing. Keep the admin
// coverage report and the visitor's candidate set on the same rule.
export function candidateFloors(floor, zone) {
  return zone === "steps" && floor > 1 ? [floor - 1, floor] : [floor];
}

export function estimateWifi(info, observations = survey, { includeHints = false } = {}) {
  const id = usableBssid(info?.BSSID);
  if (!id || buildingId !== "shuangli" || (info.SSID && info.SSID !== "jxnu_stu"))
    return [];
  const rows = observations[surveyKey(id)];
  if (!rows?.length) return [];
  const single = rows.reduce((n, r) => n + r[2], 0) === 1;
  if (single && !includeHints) return [];
  const power = info.signalStrength;
  // Do not penalize just the older observations when only those have a
  // comparable strength range. Mixed surveys rely on location evidence.
  const compareSignal =
    Number.isFinite(power) &&
    power > 1 &&
    power <= 100 &&
    rows.every(([, , , low, high]) => Number.isFinite(low) && Number.isFinite(high));
  const byFloor = new Map();
  for (const [floor, zone, count, low, high, landmark] of rows) {
    const gap = compareSignal ? Math.max(low - power, power - high, 0) : 0;
    // Signal strength varies by phone. Use it only to rank overlapping observations.
    const score = Math.sqrt(count) / (1 + (gap / 10) ** 2);
    for (const n of candidateFloors(floor, zone)) {
      if (!byFloor.has(n)) byFloor.set(n, []);
      byFloor
        .get(n)
        .push({ zone, landmark, score: zone === "steps" ? score * 0.4 : score });
    }
  }
  return Array.from(byFloor, ([floor, values]) => {
    values.sort((a, b) => b.score - a.score);
    const { zone, score, landmark } = values[0];
    const areas = values.filter((v) => v.zone !== "steps" && v.score >= score * 0.58);
    const ambiguous = byFloor.size > 1;
    const canSuggest = !single && !ambiguous && areas.length === 1 && zone !== "steps";
    // A recorded doorway is a reference within the coverage area. Resolve it
    // against the current map, which may no longer contain that room.
    const room =
      canSuggest && landmark
        ? getFloor(floor).rooms.find(
            (r) => r.floor === floor && "room:" + r.id === landmark,
          )
        : null;
    const nearby = floor === 1 ? groundPoints : upperPoints;
    const description =
      areas.length > 2
        ? areas.some((a) => a.zone === "lift")
          ? "电梯厅至东区"
          : "东区走廊"
        : areas.length
          ? areas.map((v) => sceneNames[v.zone]).join("或")
          : sceneNames.steps;
    return {
      floor,
      zone,
      score,
      single,
      ambiguous,
      label: floor + "F · " + description + (room ? "（" + room.code + "附近）" : ""),
      point: canSuggest ? (room ? landmark : nearby[zone] || null) : null,
    };
    // Repeated readings on one floor reflect time spent there, not the
    // probability that a different phone is standing on that floor.
  }).sort((a, b) => (compareSignal ? b.score - a.score : 0) || a.floor - b.floor);
}
