// Parse read-only scopes separately from edit commands, which take one floor.
const digits = "一二三四五六七八九十";
const number = (token) =>
  /^\d+$/.test(token) ? Number(token) : digits.indexOf(token) + 1;
const unit = "(?:楼(?!层)|楼层|层|[fF])";
const floor = "(?:第)?(\\d{1,3}|[一二三四五六七八九十])";
const separator = "[-—–－~～至到、,，和及与]";
const series = new RegExp(
  "(?<![\\d东西])" + floor + "(?:" + unit + "?" + separator + floor + ")*" + unit,
  "g",
);
const range = /[-—–－~～至到]/;

export function floorScope(q, c) {
  const all = c.current.map.manifest.levels.map((l) => l.floor);
  const chosen = new Set();
  const text = q.replace(/\s/g, "").replace(/(\d{4})(?:-\d+)?/g, "门牌");
  for (const [part] of text.matchAll(series)) {
    let prev = null;
    for (const [, sep, token] of part.matchAll(
      new RegExp("(" + separator + ")?" + floor, "g"),
    )) {
      const n = number(token);
      if (prev !== null && range.test(sep)) {
        for (let i = Math.min(prev, n); i <= Math.max(prev, n); i++) chosen.add(i);
      }
      chosen.add(n);
      prev = n;
    }
  }
  if (!chosen.size && /本层|这(?:一)?层|当前楼层/.test(text)) chosen.add(c.floor);
  const missing = [...chosen].filter((n) => !all.includes(n));
  const floors = all.filter((n) => !chosen.size || chosen.has(n)).sort((a, b) => a - b);
  const label =
    floors.length === 1
      ? floors[0] + " 楼"
      : floors.length === all.length
        ? "全楼"
        : floors.at(-1) - floors[0] === floors.length - 1
          ? floors[0] + "–" + floors.at(-1) + " 楼"
          : floors.join("、") + " 楼";
  return {
    floors,
    label,
    explicit: chosen.size > 0,
    error: missing.length
      ? "地图中没有 " + missing.slice(0, 8).join("、") + " 楼，请核对巡检范围。"
      : !floors.length
        ? "地图中没有可检查的楼层。"
        : "",
  };
}
