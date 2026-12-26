// Developer Tools and the local H5 proxy must use the same Spring instance.
// A phone cannot reach the computer via its own loopback interface.
export function serviceUrl(path, options = {}) {
  const dev = options.dev ?? import.meta.env?.DEV;
  const origin = (options.origin ?? import.meta.env?.VITE_INDOORPATH_API_ORIGIN ?? "")
    .trim()
    .replace(/\/$/, "");
  // #ifdef MP-WEIXIN
  if (
    dev &&
    (options.simulator ??
      (typeof wx !== "undefined" && wx.getDeviceInfo?.()?.platform === "devtools"))
  )
    return "http://127.0.0.1:26122" + path;
  // #endif
  // #ifdef H5
  if (typeof window !== "undefined" && (dev || !origin)) return path;
  // #endif
  return origin ? origin + path : "";
}
