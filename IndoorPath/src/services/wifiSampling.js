import { personalStorage } from "./personalStorage.js";
import { usableBssid, readConnectedWifi } from "./wifi.js";
import { buildingId } from "../data/catalogSnapshot.js";
import { getFloor } from "../data/building.js";
import { getOrigin } from "./navigationOrigin.js";

export const WIFI_SAMPLE_LIMIT = 300;
const STORAGE_KEY = "indoorpath-wifi-samples-v1";

// Read serially. A stopped or replaced run must never publish a late native response.
export function createWifiMonitor({
  read = readConnectedWifi,
  interval = 3000,
  schedule = setTimeout,
  cancel = clearTimeout,
  onReading = () => {},
  onResult = () => {},
  onError = () => {},
} = {}) {
  let running = false,
    generation = 0,
    timer,
    pending = null;
  async function poll(version) {
    if (!running || version !== generation) return;
    // Restarting while an old native call completes waits for that call first.
    if (pending) await pending;
    if (!running || version !== generation) return;
    onReading();
    const operation = Promise.resolve().then(read);
    pending = operation.catch(() => {});
    try {
      const info = await operation;
      if (running && version === generation) onResult(info);
    } catch (error) {
      if (running && version === generation) onError(error);
    } finally {
      pending = null;
      if (running && version === generation)
        timer = schedule(() => poll(version), interval);
    }
  }
  return {
    start() {
      if (running) return;
      running = true;
      void poll(++generation);
    },
    stop() {
      running = false;
      generation++;
      cancel(timer);
    },
  };
}

export function createWifiSample(
  info = {},
  annotation = {},
  time = Date.now(),
  error = "",
) {
  const floor = Number(annotation.floor);
  return {
    capturedAt: new Date(time).toISOString(),
    floor: Number.isInteger(floor) && floor >= 1 && floor <= 8 ? floor : null,
    zone: ["east", "west", "central"].includes(annotation.zone) ? annotation.zone : "",
    landmark: String(annotation.landmark || "")
      .trim()
      .slice(0, 80),
    SSID: String(info.SSID || ""),
    BSSID: usableBssid(info.BSSID),
    rawBSSID: String(info.rawBSSID ?? info.BSSID ?? ""),
    signalStrength: Number.isFinite(info.signalStrength) ? info.signalStrength : null,
    frequency: Number.isFinite(info.frequency) ? info.frequency : null,
    error: String(error),
  };
}

export function readWifiSamples(storage, onFailure) {
  try {
    const saved = storage
      ? storage.getStorageSync(STORAGE_KEY)
      : personalStorage.getStorageSync(STORAGE_KEY);
    return Array.isArray(saved)
      ? saved
          .filter((s) => s && typeof s.capturedAt === "string")
          .slice(-WIFI_SAMPLE_LIMIT)
      : [];
  } catch {
    onFailure?.();
    return [];
  }
}
export function saveWifiSamples(samples, storage) {
  try {
    const recent = samples.slice(-WIFI_SAMPLE_LIMIT);
    if (storage) storage.setStorageSync(STORAGE_KEY, recent);
    else personalStorage.setStorageSync(STORAGE_KEY, recent);
    return true;
  } catch {
    return false;
  }
}

// Only explicitly tagged readings can suggest a doorway. An AP may be
// heard at several of them, even across floors. Never replace a survey fix.
export function wifiMark(info, floor, point) {
  const data = getFloor(floor);
  const origin = getOrigin(data, point);
  if (
    info?.SSID !== "jxnu_stu" ||
    !usableBssid(info.BSSID) ||
    data.building.floor !== floor ||
    !origin
  )
    return null;
  return {
    ...createWifiSample(info, {
      floor,
      zone: origin.zone === "link" ? "central" : origin.zone,
      landmark: origin.name,
    }),
    buildingId,
    point,
  };
}

export function markedWifiPoints(info, samples) {
  const id = usableBssid(info?.BSSID);
  if (!id || info.SSID !== "jxnu_stu") return [];
  const result = new Map();
  for (const row of samples.slice().reverse()) {
    if (
      row?.buildingId !== buildingId ||
      row.error ||
      row.SSID !== info.SSID ||
      !row.point ||
      usableBssid(row.BSSID) !== id
    )
      continue;
    const data = getFloor(row.floor);
    const origin = getOrigin(data, row.point);
    if (data.building.floor !== row.floor || !origin || origin.name !== row.landmark)
      continue;
    const key = row.floor + "/" + row.point;
    if (!result.has(key))
      result.set(key, {
        key,
        id: row.point,
        floor: row.floor,
        label: row.floor + "F · " + origin.name,
      });
  }
  return [...result.values()];
}
export function sampleLocation(sample) {
  const zone = { east: "东区", west: "西区", central: "中央区域" }[sample.zone];
  return [
    sample.floor ? `${sample.floor}楼` : "没选楼层",
    zone || "没选区域",
    sample.landmark,
  ]
    .filter(Boolean)
    .join(" · ");
}
export function formatWifiSampleReport(samples) {
  return JSON.stringify(
    {
      project: "知楼 IndoorPath",
      description:
        "楼层、区域和附近地点由记录人手动填写，表示记录时人所在的位置。热点实际装在哪里还要现场确认。记录时间用 UTC，换算成北京时间需加 8 小时。信号强度保留原始读数，不能直接当作 dBm 或距离。",
      samples,
    },
    null,
    2,
  );
}
