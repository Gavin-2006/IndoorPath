import test from "node:test";
import assert from "node:assert/strict";
import {
  checkAccount,
  enterAsGuest,
  enterAsMember,
  guideVisible,
  guestConversation,
  hasAccess,
  hideAccount,
  isGuest,
  isMember,
  loginNotice,
  maskedNumber,
  recordActivity,
  signOut,
  startGuide,
} from "../src/services/account.js";
import {
  createGuestConversation,
  createAssistantHistory,
} from "../src/services/assistantHistory.js";
import { encryptedStorage, personalStorage } from "../src/services/personalStorage.js";
import {
  saveCurrentPosition,
  saveSession,
  readSession,
} from "../src/services/session.js";
import {
  completeJourney,
  readCompletedJourney,
  readJourneyHistory,
} from "../src/services/navigationJourney.js";
import {
  guidePlacement,
  guideSteps,
  requestsGuide,
} from "../src/services/newcomerGuide.js";
import {
  interactionPreferences,
  saveInteractionPreferences,
} from "../src/services/interaction.js";

const hour = 3600000;
const entry = {
  id: 1,
  question: "东6207怎么走？",
  reply: "从主入口出发",
  rooms: [],
  candidateRooms: [],
};
function localDevice(t) {
  const records = new Map();
  const pages = [];
  const notices = [];
  globalThis.uni = {
    showToast: ({ title }) => notices.push(title),
    getStorageSync: (name) => structuredClone(records.get(name)),
    setStorageSync: (name, value) => records.set(name, structuredClone(value)),
    removeStorageSync: (name) => records.delete(name),
    reLaunch: ({ url }) => pages.push(url),
    arrayBufferToBase64: (bytes) => Buffer.from(bytes).toString("base64"),
    base64ToArrayBuffer: (value) => Uint8Array.from(Buffer.from(value, "base64")).buffer,
  };
  t.after(() => {
    if (hasAccess.value) signOut();
    delete globalThis.uni;
  });
  return { records, pages, notices };
}
const first = {
  storageId: "1".repeat(32),
  storageKey: "a".repeat(64),
  noncePrefix: "f".repeat(32),
  firstLogin: true,
};
const second = {
  storageId: "2".repeat(32),
  storageKey: "b".repeat(64),
  noncePrefix: "c".repeat(32),
  firstLogin: true,
};

test("member records authenticate both value and field, change nonce on writes and become unreadable after close", (t) => {
  const { records } = localDevice(t);
  const storage = encryptedStorage(first);
  const value = "从二楼到大厅🧭".repeat(900);
  storage.setStorageSync("one", value);
  const [key] = records.keys();
  const encrypted = records.get(key);
  assert.ok(!encrypted.includes("大厅") && !encrypted.includes(first.storageKey));
  assert.equal(storage.getStorageSync("one"), value);
  storage.setStorageSync("one", value);
  assert.notEqual(records.get(key), encrypted);
  records.set(key.replace(/one$/, "two"), encrypted);
  assert.throws(() => storage.getStorageSync("two"));
  assert.throws(() =>
    encryptedStorage({ ...first, storageKey: second.storageKey }).getStorageSync("one"),
  );
  assert.throws(() => encryptedStorage({ challenge: "only-a-challenge" }));
  storage.close();
  assert.equal(storage.getStorageSync("one"), undefined);
  assert.throws(() => storage.setStorageSync("one", "late write"));
});

test("first use opens the guide, sign-out and account switches isolate the local profile, chat and position", (t) => {
  const { records, pages } = localDevice(t);
  records.set("indoorpath-shuangli-session-v2", {
    position: { floor: 1, id: "main-entry" },
  });
  startGuide();
  assert.equal(pages.length, 0);
  enterAsMember("20260001", first);
  assert.ok(isMember.value && guideVisible.value);
  assert.equal(maskedNumber.value, "•••• 0001");
  assert.equal(readSession().position, null);
  const history = createAssistantHistory(personalStorage);
  history.save("first", [entry], { activate: true });
  saveCurrentPosition(1, "main-entry");
  saveInteractionPreferences({ reducedMotion: true });
  signOut();
  assert.equal(pages.at(-1), "/pages/login/login");
  assert.ok(!hasAccess.value && !guideVisible.value && !maskedNumber.value);
  assert.equal(history.save("late", [entry]), false);
  enterAsMember("T100001", second);
  assert.equal(readSession().position, null);
  assert.equal(interactionPreferences.reducedMotion, false);
  assert.deepEqual(createAssistantHistory(personalStorage).list(), []);
  signOut();
  enterAsGuest();
  assert.ok(isGuest.value && guideVisible.value);
  assert.equal(readSession().position, null);
  assert.equal(guestConversation.resumeId(), null);
  guestConversation.save("guest", [entry]);
  signOut();
  assert.equal(guestConversation.resumeId(), null);
  enterAsMember("20260001", { ...first, firstLogin: false, noncePrefix: "3".repeat(32) });
  assert.ok(isMember.value && !guideVisible.value);
  assert.equal(readSession().position.id, "main-entry");
  assert.equal(
    createAssistantHistory(personalStorage).read("first").turns[0].question,
    entry.question,
  );
  assert.equal(interactionPreferences.reducedMotion, true);
  const future = Date.now() + 8 * hour + 1;
  t.mock.method(Date, "now", () => future);
  checkAccount();
  assert.ok(!hasAccess.value);
  assert.equal(readSession().position, null);
});

test("校内用户持续操作可跨过原到期时间，后台和切回前台不算操作", (t) => {
  const { notices, pages } = localDevice(t);
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  enterAsMember("20260001", first);
  saveCurrentPosition(1, "main-entry");
  now += 8 * hour - 270000;
  checkAccount();
  assert.deepEqual(notices, []);
  for (let i = 0; i < 3; i++) {
    recordActivity();
    now += 7 * hour;
    checkAccount();
    assert.ok(isMember.value);
    assert.equal(readSession().position.id, "main-entry");
    assert.deepEqual(notices, []);
  }
  hideAccount();
  now += hour - 1000;
  recordActivity();
  checkAccount();
  assert.ok(isMember.value);
  recordActivity({ isTrusted: false });
  now += 1000;
  checkAccount();
  assert.match(loginNotice.value, /已过期.*重新登录/);
  assert.equal(pages.at(-1), "/pages/login/login");
  assert.equal(hasAccess.value, false);
  enterAsGuest();
  assert.equal(loginNotice.value, "");
  now += 9 * hour;
  checkAccount();
  assert.ok(isGuest.value);
  enterAsMember("20260001", second);
  signOut();
  assert.equal(loginNotice.value, "");
});

test("超过空闲时限后的第一次操作不能恢复校内登录", (t) => {
  localDevice(t);
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  enterAsMember("20260001", first);
  now += 8 * hour;
  recordActivity();
  assert.ok(!hasAccess.value);
  assert.match(loginNotice.value, /已过期.*重新登录/);
});

test("存储空间不足时不更改偏好或起点，确认到达失败后重试只记一次", (t) => {
  const { notices } = localDevice(t);
  enterAsMember("20260001", first);
  const state = saveSession({
    floor: 2,
    roomId: "6207",
    startFloor: 1,
    startId: "main-entry",
    destinationConfirmed: true,
  });
  const write = uni.setStorageSync;
  uni.setStorageSync = (key, value) => {
    if (key.includes("interaction-v1") || key.includes("session-v2"))
      throw Error("quota");
    write(key, value);
  };
  assert.equal(saveInteractionPreferences({ haptics: false }), false);
  assert.equal(interactionPreferences.haptics, true);
  assert.match(notices.at(-1), /设置未保存/);
  assert.equal(saveCurrentPosition(2, "room:6207"), null);
  assert.equal(readSession().startFloor, 1);
  assert.match(notices.at(-1), /存储空间/);
  assert.equal(completeJourney(state), false);
  assert.equal(notices.length, 2);
  assert.deepEqual(readJourneyHistory(), []);
  uni.setStorageSync = write;
  assert.ok(completeJourney(state));
  assert.equal(readJourneyHistory().length, 1);
});

test("a guest may finish and review the active walk without writing a history or a device record", (t) => {
  const { records } = localDevice(t);
  enterAsGuest();
  const state = saveSession({
    floor: 2,
    roomId: "6207",
    startFloor: 1,
    startId: "main-entry",
    destinationConfirmed: true,
  });
  assert.ok(completeJourney(state));
  assert.equal(readCompletedJourney().roomId, "6207");
  assert.deepEqual(readJourneyHistory(), []);
  assert.equal(records.size, 0);
  signOut();
  enterAsGuest();
  assert.equal(readCompletedJourney(), null);
});

test("guest chat replaces a single cache, never archives a thread or photo, and expires eight hours after activity", (t) => {
  const { records } = localDevice(t);
  let now = 100,
    expires;
  const cache = createGuestConversation(
    uni,
    () => now,
    (deadline) => {
      expires = deadline;
    },
  );
  assert.equal(cache.save("foreign", [entry]), false);
  cache.save("guest", [{ ...entry, photo: { path: "wxfile://photo" } }]);
  assert.equal(cache.read("guest").turns[0].photo, null);
  assert.ok(!JSON.stringify([...records.values()]).includes("wxfile"));
  assert.deepEqual(cache.list(), []);
  assert.equal(cache.activate(null), false);
  assert.equal(cache.read("foreign"), null);
  now += 7 * hour;
  assert.equal(cache.resumeId(), "guest");
  assert.equal(cache.activate("guest"), true);
  cache.save("guest", [{ ...entry, question: "改过的问题" }]);
  assert.equal(expires, now + 8 * hour);
  assert.equal(records.size, 1);
  now += 8 * hour - 1;
  assert.equal(cache.read("guest").turns[0].question, "改过的问题");
  now++;
  assert.equal(cache.read("guest"), null);
  assert.equal(records.size, 0);
  assert.equal(expires, 0);
});

test("app help starts the tour without intercepting route questions", () => {
  for (const text of [
    "你好，我不会用，你能教教我吗",
    "请问我该怎么操作？",
    "我想看新手指引",
    "我不会用啊，能教我一下吗",
    "我不太会使用这个小程序，可以教我一下吗？",
    "我不知道这个怎么用",
    "教我怎么用知楼",
    "怎么使用这个软件？",
    "新手指引在哪",
    "请打开新手引导",
    "我不会用，你可以教我怎么用吗",
    "小程序怎么操作",
    "如何用 AI 问路？",
  ])
    assert.equal(requestsGuide(text), true, text);
  for (const text of [
    "我不会用电梯，怎么去东6207",
    "请教我怎么去报告厅",
    "我不会用导航，西6102在哪",
    "怎么用楼梯去二楼",
    "电梯怎么用",
    "主入口到报告厅怎么走？",
    "你好",
    "",
  ])
    assert.equal(requestsGuide(text), false, text);
});

test("guide starts at locate and positions its card on screen for either map layout", () => {
  assert.equal(guideSteps[0].selector, ".guide-locate");
  for (const width of [320, 390, 500]) {
    const frame = { left: 100, top: 10, width, height: 568 };
    for (const left of [12, width - 54]) {
      const result = guidePlacement(
        frame,
        { left: frame.left + left, top: frame.top + 320, width: 42, height: 42 },
        0,
      );
      assert.equal(result.highlight.left, left - 5 + "px");
      assert.ok(result.above);
      assert.ok(parseFloat(result.card.left) >= 16);
      assert.ok(
        parseFloat(result.card.left) + parseFloat(result.card.width) <= width - 16,
      );
      const arrowCenter =
        parseFloat(result.card.left) + parseFloat(result.card["--arrow-x"]);
      // The arrow stays clear of the rounded corners at either edge.
      assert.ok(Math.abs(arrowCenter - (left + 21)) <= 4);
    }
    const top = guidePlacement(
      frame,
      { left: frame.left + 12, top: 55, width: width - 24, height: 46 },
      1,
    );
    assert.ok(!top.above && parseFloat(top.card.top) > 91);
  }
});
