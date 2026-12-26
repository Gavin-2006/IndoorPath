import { xsalsa20poly1305 } from "@noble/ciphers/salsa";
import { hexToBytes } from "@noble/ciphers/utils";

// A single action can read the same record in several components.
let lastIssue = "",
  lastIssueAt = 0;
export function reportStorageIssue(title) {
  const now = Date.now();
  if (title === lastIssue && now >= lastIssueAt && now - lastIssueAt < 2500) return;
  lastIssue = title;
  lastIssueAt = now;
  uni.showToast?.({ title, icon: "none", duration: 2500 });
}

// Keep the direct uni.* calls so the H5 compiler includes the platform adapters.
export const deviceStorage = {
  getStorageSync: (key) => uni.getStorageSync(key),
  setStorageSync: (key, value) => uni.setStorageSync(key, value),
  removeStorageSync: (key) => uni.removeStorageSync(key),
};

export function temporaryStorage() {
  const values = new Map();
  return {
    getStorageSync: (key) => values.get(key),
    setStorageSync: (key, value) => values.set(key, value),
    removeStorageSync: (key) => values.delete(key),
    close: () => values.clear(),
  };
}

// Mini programs do not always provide TextEncoder or TextDecoder. These records
// never leave this device, so store the JSON's UTF-16 code units directly.
function encode(value) {
  const text = JSON.stringify(value);
  const data = new Uint16Array(text.length);
  for (let i = 0; i < text.length; i++) data[i] = text.charCodeAt(i);
  return new Uint8Array(data.buffer);
}

function decode(bytes) {
  const data = new Uint16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 2);
  let text = "";
  for (let i = 0; i < data.length; i += 4096)
    text += String.fromCharCode(...data.subarray(i, i + 4096));
  return JSON.parse(text);
}

export function encryptedStorage(
  { storageId, storageKey, noncePrefix },
  storage = deviceStorage,
) {
  if (
    !/^[a-f0-9]{32}$/.test(storageId) ||
    !/^[a-f0-9]{64}$/.test(storageKey) ||
    !/^[a-f0-9]{32}$/.test(noncePrefix)
  )
    throw new Error("登录信息不完整，请重新登录。");
  const key = hexToBytes(storageKey);
  const prefix = "indoorpath-member-v1:" + storageId + ":";
  // Spring supplies a fresh random 128-bit prefix on every unlock, including
  // other devices and tabs. This instance alone owns the remaining counter.
  let sequence = 0;
  let closed = false;
  return {
    getStorageSync(name) {
      if (closed) return;
      const saved = storage.getStorageSync(prefix + name);
      if (!saved) return;
      const bytes = new Uint8Array(uni.base64ToArrayBuffer(saved));
      const box = xsalsa20poly1305(key, bytes.subarray(0, 24));
      const [field, value] = decode(box.decrypt(bytes.subarray(24)));
      if (field !== name) throw new Error("本机记录不匹配。");
      return value;
    },
    setStorageSync(name, value) {
      if (closed || !Number.isSafeInteger(++sequence)) throw new Error("请重新登录。");
      const nonce = hexToBytes(noncePrefix + sequence.toString(16).padStart(16, "0"));
      const ciphertext = xsalsa20poly1305(key, nonce).encrypt(encode([name, value]));
      const bytes = new Uint8Array(nonce.length + ciphertext.length);
      bytes.set(nonce);
      bytes.set(ciphertext, nonce.length);
      storage.setStorageSync(prefix + name, uni.arrayBufferToBase64(bytes.buffer));
    },
    removeStorageSync(name) {
      if (!closed) storage.removeStorageSync(prefix + name);
    },
    close() {
      closed = true;
      key.fill(0);
    },
  };
}

// Never pick up unowned, pre-login records or infer membership from local data.
export let personalStorage = temporaryStorage();
export function selectPersonalStorage(next) {
  lastIssue = "";
  personalStorage.close?.();
  personalStorage = next;
}
