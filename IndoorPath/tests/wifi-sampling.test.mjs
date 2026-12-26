import test from "node:test";
import assert from "node:assert/strict";
import {
  createConnectedWifiReader,
  matchAccessPoint,
  usableBssid,
  wifiErrorText,
} from "../src/services/wifi.js";
import {
  createWifiMonitor,
  createWifiSample,
  readWifiSamples,
  saveWifiSamples,
  formatWifiSampleReport,
  sampleLocation,
  WIFI_SAMPLE_LIMIT,
} from "../src/services/wifiSampling.js";

test("Wi-Fi 采集失败时给出中文操作提示，不把接口报错显示给访客", () => {
  assert.match(wifiErrorText("Wi-Fi disconnected"), /断开/);
  assert.match(wifiErrorText("getConnectedWifi:fail auth deny"), /权限/);
  assert.match(wifiErrorText("startWifi:fail timeout"), /超时/);
  assert.match(
    wifiErrorText("浏览器读不到 Wi-Fi 信息，请用手机打开微信小程序。"),
    /微信小程序/,
  );
  assert.doesNotMatch(wifiErrorText("getConnectedWifi:fail -1"), /getConnectedWifi|fail/);
});

const settle = async () => {
  for (let i = 0; i < 16; i++) await Promise.resolve();
};
function scheduler() {
  const jobs = new Map();
  let id = 0;
  return {
    jobs,
    schedule(fn, delay) {
      jobs.set(++id, { fn, delay });
      return id;
    },
    cancel(key) {
      jobs.delete(key);
    },
    tick() {
      const [key, job] = jobs.entries().next().value;
      jobs.delete(key);
      job.fn();
    },
  };
}

test("native Wi-Fi reader initializes once, requests full information and retries after errors", async () => {
  let starts = 0,
    calls = 0;
  const read = createConnectedWifiReader({
    startWifi({ success }) {
      starts++;
      success({});
    },
    getConnectedWifi(options) {
      assert.equal(options.partialInfo, false);
      if (++calls === 2) options.fail({ errCode: 12000 });
      else
        options.success({
          wifi: { SSID: "test", BSSID: "48:7a:da:47:96:82", signalStrength: 0 },
        });
    },
  });
  assert.equal((await read()).signalStrength, 0);
  await assert.rejects(read(), { errCode: 12000 });
  assert.equal((await read()).SSID, "test");
  await read();
  assert.equal(starts, 2);
});

test("native reads time out, ignore late callbacks and can retry", async () => {
  let callback,
    calls = 0;
  const read = createConnectedWifiReader(
    {
      startWifi({ success }) {
        success({});
      },
      getConnectedWifi({ success }) {
        if (++calls === 1) callback = success;
        else success({ wifi: { SSID: "new" } });
      },
    },
    10,
  );
  await assert.rejects(read(), (e) => e.errMsg.includes("超时"));
  callback({ wifi: { SSID: "stale" } });
  assert.equal((await read()).SSID, "new");
});

test("monitor polls serially at 3 seconds, records roaming and clears its timer on stop", async () => {
  const clock = scheduler(),
    results = [];
  let finish,
    reads = 0;
  const monitor = createWifiMonitor({
    ...clock,
    read: () => {
      reads++;
      return new Promise((resolve) => {
        finish = resolve;
      });
    },
    onResult: (info) => results.push(info.BSSID),
  });
  monitor.start();
  monitor.start();
  await settle();
  assert.equal(reads, 1);
  assert.equal(clock.jobs.size, 0);
  finish({ BSSID: "48:7a:da:47:96:82" });
  await settle();
  assert.equal([...clock.jobs.values()][0].delay, 3000);
  clock.tick();
  await settle();
  assert.equal(reads, 2);
  finish({ BSSID: "38:91:d5:cb:75:42" });
  await settle();
  assert.deepEqual(results, ["48:7a:da:47:96:82", "38:91:d5:cb:75:42"]);
  monitor.stop();
  assert.equal(clock.jobs.size, 0);
});

test("stop and restart discard late results and never overlap reads", async () => {
  const clock = scheduler(),
    results = [],
    finishes = [];
  let active = 0;
  const monitor = createWifiMonitor({
    ...clock,
    read: () => {
      assert.equal(active++, 0);
      return new Promise((resolve) =>
        finishes.push((info) => {
          active--;
          resolve(info);
        }),
      );
    },
    onResult: (info) => results.push(info.SSID),
  });
  monitor.start();
  await settle();
  monitor.stop();
  monitor.start();
  await settle();
  assert.equal(finishes.length, 1);
  finishes[0]({ SSID: "old" });
  await settle();
  assert.equal(finishes.length, 2);
  assert.deepEqual(results, []);
  finishes[1]({ SSID: "new" });
  await settle();
  assert.deepEqual(results, ["new"]);
  clock.tick();
  await settle();
  monitor.stop();
  finishes[2]({ SSID: "hidden-page" });
  await settle();
  assert.deepEqual(results, ["new"]);
  assert.equal(clock.jobs.size, 0);
});

test("errors may stop a monitor without scheduling permission retries", async () => {
  const clock = scheduler(),
    errors = [];
  const monitor = createWifiMonitor({
    ...clock,
    read: () => Promise.reject({ errMsg: "permission denied" }),
    onError: (e) => {
      errors.push(e.errMsg);
      monitor.stop();
    },
  });
  monitor.start();
  await settle();
  assert.deepEqual(errors, ["permission denied"]);
  assert.equal(clock.jobs.size, 0);
});

test("seven-floor observations remain manual annotations, preserve raw zero signal and never become AP mappings", () => {
  const sample = createWifiSample(
    { SSID: "jxnu_stu", BSSID: "48-7A-DA-47-96-82", signalStrength: 0 },
    { floor: 7, zone: "east", landmark: " 教室门口 " },
    "2026-11-11T03:06:59Z",
  );
  assert.equal(sample.BSSID, "48:7a:da:47:96:82");
  assert.equal(sample.floor, 7);
  assert.equal(sample.signalStrength, 0);
  assert.equal(sample.frequency, null);
  assert.equal(sampleLocation(sample), "7楼 · 东区 · 教室门口");
  assert.equal(matchAccessPoint(sample.BSSID), null);
  const report = JSON.parse(formatWifiSampleReport([sample]));
  assert.match(report.description, /手动填写/);
  assert.deepEqual(report.samples[0], sample);
  assert.equal(createWifiSample({}, { floor: 9, zone: "guess" }).floor, null);
  assert.equal(createWifiSample({ signalStrength: null }).signalStrength, null);
  assert.equal(createWifiSample({ signalStrength: "50" }).signalStrength, null);
  for (const id of [
    "00:00:00:00:00:00",
    "02:00:00:00:00:00",
    "ff:ff:ff:ff:ff:ff",
    "bad",
  ]) {
    assert.equal(usableBssid(id), "");
    assert.equal(createWifiSample({ BSSID: id }).BSSID, "");
    assert.equal(matchAccessPoint(id, [{ bssids: [id] }]), null);
  }
});

test("local history has a separate bounded store and reports failed writes without dropping in-memory data", () => {
  const store = new Map(),
    storage = {
      getStorageSync: (k) => store.get(k),
      setStorageSync: (k, v) => store.set(k, v),
    };
  assert.deepEqual(readWifiSamples(storage), []);
  const samples = Array.from({ length: WIFI_SAMPLE_LIMIT + 20 }, (_, i) =>
    createWifiSample({}, {}, i),
  );
  assert.equal(saveWifiSamples(samples, storage), true);
  assert.deepEqual(readWifiSamples(storage), samples.slice(-WIFI_SAMPLE_LIMIT));
  assert.equal(store.has("indoorpath-shuangli-session-v2"), false);
  const failed = {
    getStorageSync() {
      throw Error();
    },
    setStorageSync() {
      throw Error();
    },
  };
  let readFailed = false;
  assert.deepEqual(
    readWifiSamples(failed, () => {
      readFailed = true;
    }),
    [],
  );
  assert.equal(readFailed, true);
  assert.equal(saveWifiSamples(samples, failed), false);
  assert.equal(samples.length, WIFI_SAMPLE_LIMIT + 20);
});

const interactive = { interactive: true };
const hidden = { SSID: "jxnu_stu", BSSID: "02:00:00:00:00:00" };
const radio = "12:34:56:78:90:ab";
function phone(overrides = {}) {
  return {
    getDeviceInfo: () => ({ platform: "ios" }),
    startWifi: ({ success }) => success({}),
    getConnectedWifi: ({ success }) => success({ wifi: hidden }),
    getSetting: ({ success }) => success({ authSetting: { "scope.userLocation": true } }),
    ...overrides,
  };
}

test("iOS 完整读取被遮蔽时用简要连接信息重试，兼容紧凑编号且不拼接旧信号", async () => {
  for (const failure of [false, true]) {
    const calls = [];
    const read = createConnectedWifiReader(
      phone({
        getConnectedWifi({ partialInfo, success, fail }) {
          calls.push(partialInfo);
          if (partialInfo)
            return success({ wifiInfo: { ssid: '"jxnu_stu"', bssid: "1234567890AB" } });
          if (failure) return fail({ errCode: 12010 });
          success({ wifi: { ...hidden, signalStrength: 89 } });
        },
        getSetting() {
          assert.fail("已经识别的连接无需申请权限");
        },
      }),
    );
    const info = await read(interactive);
    assert.deepEqual(calls, [false, true]);
    assert.equal(info.BSSID, radio);
    assert.equal(info.SSID, "jxnu_stu");
    assert.equal(info.signalStrength, undefined);
  }
});

test("只有用户点定位才申请位置权限，成功后重新读当前热点", async () => {
  let allowed = false,
    asked = 0;
  const read = createConnectedWifiReader(
    phone({
      getDeviceInfo: () => ({ platform: "android" }),
      getSetting: ({ success }) => success({ authSetting: {} }),
      getConnectedWifi: ({ success }) =>
        success({ wifi: allowed ? { SSID: "jxnu_stu", BSSID: radio } : hidden }),
      authorize({ scope, success }) {
        assert.equal(scope, "scope.userLocation");
        asked++;
        allowed = true;
        success({});
      },
    }),
  );
  assert.equal((await read()).BSSID, "");
  assert.equal(asked, 0);
  assert.equal((await read(interactive)).BSSID, radio);
  assert.equal(asked, 1);
});
test("区分系统定位、微信精确位置、小程序拒绝和网络切换，遮蔽编号不产生楼层", async () => {
  for (const [api, reason, action] of [
    [{ getSystemSetting: () => ({ locationEnabled: false }) }, /定位服务/, undefined],
    [
      { getAppAuthorizeSetting: () => ({ locationReducedAccuracy: true }) },
      /精确位置/,
      "app",
    ],
    [
      { getAppAuthorizeSetting: () => ({ locationAuthorized: "denied" }) },
      /允许微信/,
      "app",
    ],
    [
      {
        getSetting: ({ success }) =>
          success({ authSetting: { "scope.userLocation": false } }),
      },
      /小程序设置/,
      "mini",
    ],
    [
      {
        getSetting: ({ success }) => success({}),
        authorize: ({ fail }) => fail({ errMsg: "authorize:fail auth deny" }),
      },
      /小程序设置/,
      "mini",
    ],
    [{}, /已连接 jxnu_stu/, "app"],
  ])
    await assert.rejects(
      createConnectedWifiReader(phone(api))(interactive),
      (e) => reason.test(e.hint) && e.action === action,
    );
  const read = createConnectedWifiReader(
    phone({
      getConnectedWifi({ partialInfo, success }) {
        success({ wifi: partialInfo ? { BSSID: radio, SSID: "other" } : hidden });
      },
    }),
  );
  assert.equal((await read(interactive)).SSID, "other");
});

test("定位接口失效只重启一次，页面离开后不再发起授权", async () => {
  let starts = 0,
    active = true;
  const read = createConnectedWifiReader(
    phone({
      startWifi({ success }) {
        starts++;
        success({});
      },
      getConnectedWifi: ({ fail }) => fail({ errCode: 12000 }),
    }),
  );
  await assert.rejects(read(interactive), { errCode: 12000 });
  assert.equal(starts, 2);
  const stopped = createConnectedWifiReader(
    phone({
      getSetting: ({ success }) => {
        active = false;
        success({ authSetting: {} });
      },
      authorize() {
        assert.fail("定位已取消");
      },
    }),
  );
  assert.equal(await stopped({ ...interactive, active: () => active }), undefined);
});

test("Wi-Fi 初始化阶段遇到权限错误也能处理，后台状态不误报断网", async () => {
  const read = createConnectedWifiReader(
    phone({
      startWifi: ({ fail }) =>
        fail({ errCode: 12006, errMsg: "startWifi:fail auth deny" }),
      getSetting: ({ success }) =>
        success({ authSetting: { "scope.userLocation": false } }),
    }),
  );
  await assert.rejects(read(interactive), (e) => e.action === "mini");
  assert.match(wifiErrorText("startWifi:fail 12011"), /前台/);
  const masked = await createConnectedWifiReader(phone())();
  assert.equal(createWifiSample(masked).rawBSSID, hidden.BSSID);
  assert.equal(createWifiSample(masked).BSSID, "");
});
