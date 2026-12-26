import { isDestination } from "../../src/data/navigationRestrictions.js";
import { routeBetweenFloors } from "../../src/services/routing.js";
import { floorScope } from "./floorScope.js";
import {
  blockedAt,
  connectionCheck,
  graph,
  inspect,
  inventory,
  link,
  result,
  roamCheck,
  wifi,
} from "./inspect.js";

const all = ["map", "navigation", "roam", "wifi"];
const wireless = /wi[\s‐‑–—-]?fi|热点|补采|采样/i;
const passage = /跨(?:楼)?层通道|跨(?:楼)?层通行|换层通道|通行情况/;

export function auditRequest(q, c) {
  if (
    /待(?:现场)?核对|未核对|待确认|待核实|^查找|^搜索|^打开|^查看这个|^前往|怎么批量|修改为|标记为|改成|设为|改为|临时封闭|重置密码|删除账号|发布草稿|回退版本|放弃草稿/.test(
      q,
    )
  )
    return;
  if (
    /怎么走|怎么去|到不了|走不通|导航失败|对比|比较|发布前|(?:打开|切换到|使用说明|怎么用|怎么操作)|\d{3,}/.test(
      q,
    )
  )
    return;
  const topics = [];
  if (/地图|路网|房间|孤立/.test(q)) topics.push("map");
  if (/导航|路线|寻路|跨(?:楼)?层|通行情况|换层通道/.test(q)) topics.push("navigation");
  if (/漫游/.test(q)) topics.push("roam");
  if (wireless.test(q)) topics.push("wifi");
  const scope = floorScope(q, c);
  if (passage.test(q) && topics.length === 1 && !/导航|路线|寻路/.test(q))
    return { scope, topics: ["passages"] };
  if (
    !/巡检|检查|排查|检测|体检|自检|验收|查缺|缺漏|核查|测试|核对|问题/.test(q) &&
    topics.length < 2
  )
    return;
  if (!topics.length) {
    if (
      /全面|全楼|整栋|所有楼层|各楼层|全部楼层|巡检报告/.test(q) ||
      (scope.explicit && scope.floors.length > 1)
    )
      return { scope, topics: all };
    if (!/巡检|检查|体检|排查|验收/.test(q)) return;
    topics.push("map");
  }
  return { scope, topics };
}

async function navigation(c, scope, signal, progress) {
  const { floors, connections } = graph(c.current, blockedAt(c));
  const byFloor = new Map(floors.map((f) => [f.building.floor, f]));
  const coverage = [],
    issues = [];
  let count = 0,
    failed = 0,
    total = 0;
  let lastBreak = Date.now();
  for (const floor of scope.floors) {
    signal.throwIfAborted();
    const row = { floor, count: 0, failed: 0 };
    coverage.push(row);
    const rooms = (byFloor.get(floor)?.rooms || []).filter(isDestination);
    total += rooms.length;
    if (!rooms.length) {
      issues.push(
        link(
          floor +
            "F · " +
            (byFloor.has(floor) ? "没有导航目的地" : "未开放导航或缺少模型"),
          "layers",
          { floor },
        ),
      );
      continue;
    }
    progress("正在试算到 " + floor + "F 的路线");
    for (const from of scope.floors) {
      const source = byFloor.get(from);
      if (!source) continue;
      for (const kind of from === floor ? ["same"] : ["stairs", "lift"]) {
        const misses = [];
        for (const room of rooms) {
          if (Date.now() - lastBreak > 32) {
            await new Promise((resolve) => setTimeout(resolve, 0));
            lastBreak = Date.now();
            signal.throwIfAborted();
          }
          const path = routeBetweenFloors(
            from,
            source.defaultStartId,
            floor,
            room.id,
            kind === "same" ? "stairs" : kind,
            floors,
            connections,
            null,
          );
          count++;
          row.count++;
          if (!path) {
            failed++;
            row.failed++;
            misses.push(room.code);
          }
        }
        if (misses.length)
          issues.push(
            link(
              from +
                "F → " +
                floor +
                "F · " +
                { same: "同层", stairs: "楼梯", lift: "电梯" }[kind] +
                "不可达 " +
                misses.length +
                " 处 · " +
                misses.slice(0, 4).join("、") +
                (misses.length > 4 ? "等" : ""),
              "route",
              { floor },
            ),
          );
      }
    }
  }
  const passages = connectionCheck(c, scope);
  const summary =
    "导航 · 从所选楼层默认起点到 " +
    total +
    " 个目的地，" +
    (count ? count - failed + "/" + count + " 条路线可达。" : "没有可试算的路线。") +
    (scope.floors.length > 1 ? "跨层分别试算楼梯和电梯。" : "") +
    "\n" +
    passages.text;
  return {
    ...result(summary, [...issues, ...passages.items], "导航巡检"),
    coverage,
    issues,
    passages: passages.items,
  };
}

export async function audit({ scope, topics }, c, roam, signal, progress) {
  if (scope.error) return result(scope.error);
  if (topics[0] === "passages") return connectionCheck(c, scope);
  const has = (name) => topics.includes(name);
  const sections = [],
    issues = [],
    details = [];
  const add = (report) => {
    sections.push(report);
    return report;
  };
  const map = has("map") && add(inspect("", c, scope));
  if (map) issues.push(...map.items);
  const nav = has("navigation") && add(await navigation(c, scope, signal, progress));
  if (nav) {
    issues.push(...nav.issues);
    details.push(...nav.passages);
  }
  const building = c.building === "shuangli";
  let walk;
  if (has("roam")) {
    progress("正在核对发布版的门牌、通道和换层落点");
    if (!building || !roam || !c.live)
      add(result("漫游未检查，当前没有可读取的已发布配置。"));
    else {
      try {
        const config = await roam();
        signal.throwIfAborted();
        walk = add(roamCheck(c, config, scope.floors));
        issues.push(...walk.issues);
      } catch (error) {
        signal.throwIfAborted();
        if (error?.name === "AbortError") throw error;
        add(result("漫游未检查，无法读取或核对已发布配置，请在漫游管理中重试。"));
      }
    }
  }
  const radio =
    has("wifi") &&
    add(
      building
        ? wifi(undefined, scope.floors)
        : result("Wi-Fi 未检查，目前只有双理楼有采样库。"),
    );
  if (sections.length === 1) return sections[0];
  if (radio?.coverage) details.push(...radio.items.slice(radio.coverage.length));
  const rooms = inventory(c.current);
  const rows = scope.floors.map((floor, i) => {
    const parts = [floor + "F"];
    if (map) {
      const local = rooms.filter((r) => r.floor === floor);
      parts.push(
        local.length +
          " 处地点，待核对 " +
          local.filter((r) => !r.verified).length +
          " 处",
      );
    }
    if (nav) {
      const { count, failed } = nav.coverage[i];
      parts.push(count ? "路线 " + (count - failed) + "/" + count : "未试算");
    }
    if (walk)
      parts.push(
        walk.coverage[i].doors + " 处门，换层 " + walk.coverage[i].transfers + " 个方向",
      );
    if (radio?.coverage) {
      const r = radio.coverage[i];
      parts.push(
        "Wi-Fi " +
          r.samples +
          " 条，单层提示 " +
          r.usable +
          " 个" +
          (r.usable < 2 ? "，优先补采" : "") +
          (floor <= 6 && !r.west ? "，西区缺采样" : ""),
      );
    }
    return link(parts.join(" · "), map ? "plan" : walk ? "go" : "route", { floor });
  });
  const title =
    c.name +
    " · " +
    scope.floors.map((n) => n + "F").join("、") +
    " · " +
    (c.status || (c.view === "live" ? "发布版" : "当前地图"));
  return {
    ...result(
      [title, ...sections.map((s) => s.text)].join("\n"),
      [...issues, ...rows, ...details],
      "综合巡检",
    ),
    shortcuts: map?.shortcuts,
    appendix: [
      ...(map?.appendix || []),
      ...(walk?.items.slice(walk.issues.length).map((r) => r.label) || []),
    ],
  };
}
