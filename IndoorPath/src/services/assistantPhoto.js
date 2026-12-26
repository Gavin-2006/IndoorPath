import { maxAssistantImageBytes, maxAssistantImageChars } from "./assistantWire.js";

const photoTypes = new Set(["image/jpeg", "image/png", "image/gif", "image/webp"]);
const tooLarge = "照片超过 2 MB，只保留房间号和名称再试。";

export async function chooseAssistantPhoto() {
  let result;
  try {
    result = await uni.chooseImage({
      count: 1,
      sourceType: ["album", "camera"],
      sizeType: ["compressed"],
    });
  } catch (error) {
    if (/cancel/i.test(error?.errMsg || error?.message || "")) return null;
    throw new Error("打不开相机或相册，请检查权限后再试。");
  }
  const path = result.tempFilePaths?.[0];
  if (!path) return null;
  if (result.tempFiles?.[0]?.size > maxAssistantImageBytes) throw new Error(tooLarge);
  return { path };
}

export async function readAssistantPhoto({ path }) {
  let url;
  // #ifdef H5
  const response = await fetch(path).catch(() => null);
  if (!response?.ok) throw new Error("这张照片打不开，请重新选一张。");
  const file = await response.blob();
  if (file.size > maxAssistantImageBytes) throw new Error(tooLarge);
  if (!photoTypes.has(file.type)) throw new Error("请选择 JPG、PNG、GIF 或 WebP 照片。");
  url = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("这张照片打不开，请重新选一张。"));
    reader.readAsDataURL(file);
  });
  // #endif
  // #ifdef MP-WEIXIN
  const info = await uni.getImageInfo({ src: path }).catch(() => null);
  const type = info?.type?.toLowerCase();
  const mime = type === "jpg" ? "image/jpeg" : "image/" + type;
  if (!photoTypes.has(mime)) throw new Error("请选择 JPG、PNG、GIF 或 WebP 照片。");
  const base64 = await new Promise((resolve, reject) => {
    wx.getFileSystemManager().readFile({
      filePath: path,
      encoding: "base64",
      success: (result) => resolve(result.data),
      fail: () => reject(new Error("这张照片打不开，请重新选一张。")),
    });
  });
  url = "data:" + mime + ";base64," + base64;
  // #endif
  if (url.length > maxAssistantImageChars) throw new Error(tooLarge);
  return url;
}
