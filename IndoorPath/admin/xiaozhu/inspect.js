import { carName, liftCars } from "../../src/data/liftCars.js";
import { doorOptions, routeBetweenFloors } from "../../src/services/routing.js";
import { matchesPlate } from "../../src/services/roomLabel.js";
import { floorScope } from "./floorScope.js";
import {
  allowedStop,
  isDestination,
  isNavigationDisabled,
} from "../../src/data/navigationRestrictions.js";
import { edgeKey } from "../../src/services/passageKey.js";
import {
  effectiveRoam,
  roamFloor,
  stops,
  arrival,
  stairLanding,
  landingClear,
  nearbyStop,
  surveyOrigin,
  destinations,
} from "../../src/services/roamFloors.js";
import { candidateFloors, surveyKey, usableBssid } from "../../src/services/wifi.js";
import survey from "../../src/data/wifiSurvey.js";
import { createWalkSpace, routeTrace } from "../../src/services/walkSpace.js";
import { mapChanges } from "../diff.js";

export const inventory = (preview) => preview?.map.floors.flatMap((f) => f.rooms) || [];
export const floorOf = (q) => {
  const f = q.match(/(?:第)?(\d{1,3}|[一二三四五六七八九十])\s*(?:楼|层|F)/i)?.[1];
  return f ? Number(f) || "一二三四五六七八九十".indexOf(f) + 1 : null;
};
export function resolveRoom(list, term) {
  if (!term) return null;
  const exact = list.filter(
    (r) => r.code === term || r.code.replace(/^[东西]/, "") === term,
  );
  const options = exact.length ? exact : list.filter((r) => r.name === term);
  return options.length === 1 ? options[0] : null;
}
export function result(text, items = [], file) {
  return { text, items, file };
}
export const link = (label, tab, extra = {}) => ({ label, target: { tab, ...extra } });
export const roomLink = (r, detail = "") =>
  link(
    r.floor +
      "F · " +
      r.code +
      (r.plateCode ? "（门牌 " + r.plateCode + "）" : "") +
      " " +
      r.name +
      (detail ? " · " + detail : ""),
    "plan",
    { floor: r.floor, selected: r.id },
  );
export const atFloor = (q, c) =>
  floorOf(q) || (/本层|这一?层|当前楼层/.test(q) ? c.floor : null);

export function find(q, c) {
  const scope = floorScope(q, c);
  if (scope.error) return result(scope.error);
  const terms = q.match(/[东西]?\d{3,}(?:-\d+)?/g);
  const list = inventory(c.current);
  let filtered = list.filter((r) => scope.floors.includes(r.floor));
  if (terms) {
    const signs = new Set(terms.filter((t) => filtered.some((r) => matchesPlate(r, t))));
    filtered = filtered.filter((r) =>
      terms.some((t) =>
        signs.has(t) ? matchesPlate(r, t) : r.code.includes(t) || r.id === t,
      ),
    );
  } else if (/这个房间|这间房|选中/.test(q) && c.selected)
    filtered = filtered.filter((r) => r.floor === c.floor && r.id === c.selected);
  else {
    const names = new Set(
      list.map((r) => r.name).filter((n) => n && n.length > 1 && q.includes(n)),
    );
    if (names.size) filtered = filtered.filter((r) => names.has(r.name));
    else if (
      !scope.explicit &&
      !/待(?:现场)?核对|未核对|未确认|待确认|待核实|全部房间/.test(q)
    ) {
      const needle = q
        .replace(/^(帮我|请|查找|搜索|找出|打开|查询|定位|查一下|找|房间)\s*/g, "")
        .trim();
      filtered = filtered.filter((r) =>
        (r.code + " " + r.name + " " + (r.purpose || "")).includes(needle),
      );
    }
  }
  if (/待核对|未核对|待现场/.test(q)) filtered = filtered.filter((r) => !r.verified);
  if (/未确认|待确认|待核实/.test(q))
    filtered = filtered.filter((r) => r.purposeUncertain);
  if (!filtered.length)
    return result("没有找到匹配的房间。可以补充楼层和带东、西区的完整门牌号。");
  return result(
    "找到 " + filtered.length + " 个地点。",
    filtered.map((r) =>
      roomLink(
        r,
        [r.purposeUncertain ? "用途待确认" : r.purpose, r.verified ? "已核对" : "待核对"]
          .filter(Boolean)
          .join(" · "),
      ),
    ),
    "房间查询",
  );
}

export function graph(preview, blocked) {
  const map = preview.map;
  const open = new Set(
    map.manifest.levels
      .filter((l) => l.navigable && !blocked["floor:" + l.floor])
      .map((l) => l.floor),
  );
  const floors = map.floors
    .filter((f) => open.has(f.building.floor))
    .map((f) => ({
      ...f,
      startPoints: f.nodes.filter(
        (n) => f.startIds.includes(n.id) && !isNavigationDisabled(n),
      ),
      edges: f.edges.filter(([a, b]) => !blocked[edgeKey(f.building.floor, a, b)]),
    }));
  const connections = map.connections.filter((t) => !blocked["connector:" + t.id]);
  return { floors, connections };
}
export function blockedAt(c) {
  return c.view === "live" &&
    c.restrictions?.snapshotId &&
    c.restrictions.snapshotId === c.live?.map.manifest.building.snapshotId
    ? c.restrictions.closed || {}
    : {};
}
export function inspect(q, c, scope = floorScope(q, c)) {
  const { map } = c.current;
  if (scope.error) return result(scope.error);
  const n = scope.floors.length === 1 ? scope.floors[0] : null;
  const issues = [];
  const levels = map.manifest.levels.filter((l) => scope.floors.includes(l.floor));
  if (!levels.length) return result("地图中没有这个楼层。");
  let rooms = 0,
    unchecked = 0,
    uncertain = 0;
  const blocked = blockedAt(c);
  for (const l of levels) {
    const f = map.floors.find((f) => f.building.floor === l.floor);
    const issue = (label) =>
      issues.push(link(l.label + " · " + label, "plan", { floor: l.floor }));
    if (!f) {
      issue("尚未导入楼层模型");
      continue;
    }
    if (!l.navigable || blocked["floor:" + l.floor]) issue("暂停导航");
    // A disabled stair may also be a through point on a public corridor.
    // Visitor routing excludes it as an origin and transfer, not from the path.
    const nodes = new Map(f.nodes.map((p) => [p.id, []]));
    const disabled = new Set(f.nodes.filter(isNavigationDisabled).map((p) => p.id));
    for (const [a, b] of f.edges) {
      if (blocked[edgeKey(l.floor, a, b)]) continue;
      if (nodes.has(a) && nodes.has(b)) {
        nodes.get(a).push(b);
        nodes.get(b).push(a);
      }
    }
    if (
      !nodes.has(f.defaultStartId) ||
      disabled.has(f.defaultStartId) ||
      !f.startIds.includes(f.defaultStartId)
    )
      issue("默认起点不可用");
    if (!f.rooms.some((r) => r.id === f.defaultRoomId && isDestination(r)))
      issue("缺少默认目的地");
    const reached = new Set([f.defaultStartId]);
    for (const a of reached) for (const b of nodes.get(a) || []) reached.add(b);
    const codes = new Set();
    for (const r of f.rooms) {
      rooms++;
      if (!r.verified) unchecked++;
      if (r.purposeUncertain) uncertain++;
      if (!r.code || codes.has(r.code))
        issues.push(roomLink(r, r.code ? "门牌重复" : "缺少门牌"));
      codes.add(r.code);
      const doors = [r, ...(r.otherDoors || [])];
      if (doors.some((d) => !nodes.has(d.anchor)))
        issues.push(roomLink(r, "门外连接点无效"));
      else if (isDestination(r) && !doorOptions(r).some((d) => reached.has(d.anchor)))
        issues.push(roomLink(r, "本层默认起点无法到达"));
    }
    const isolated = [...nodes].filter(
      ([id, neighbors]) => !neighbors.length && !reached.has(id) && !disabled.has(id),
    );
    if (isolated.length)
      issue(
        isolated.length +
          " 个孤立节点，含 " +
          isolated
            .slice(0, 3)
            .map(([id]) => id)
            .join("、"),
      );
  }
  for (const t of map.connections) {
    if (t.locked) continue;
    for (const stop of t.stops) {
      if (scope.explicit && !scope.floors.includes(stop.floor)) continue;
      if (
        !allowedStop(t, stop) ||
        !map.floors
          .find((f) => f.building.floor === stop.floor)
          ?.nodes.some(
            (x) => x.id === stop.nodeId && x.kind === t.kind && !isNavigationDisabled(x),
          )
      )
        issues.push(link(t.name + " · " + stop.floor + "F 停靠点异常", "route"));
    }
  }
  const shortcuts = [];
  for (const { floor } of levels) {
    const rooms = inventory(c.current).filter((r) => r.floor === floor);
    const visit = rooms.filter((r) => !r.verified).length;
    const purpose = rooms.filter((r) => r.purposeUncertain).length;
    const prefix = n ? "查看" : floor + "F · ";
    if (visit)
      shortcuts.push(
        link(prefix + visit + " 处待核对的地点", "room", { floor, survey: "visit" }),
      );
    if (purpose)
      shortcuts.push(
        link(prefix + purpose + " 处用途待确认的地点", "room", {
          floor,
          survey: "purpose",
        }),
      );
  }
  const extra = inventory(c.current)
    .filter((r) => scope.floors.includes(r.floor) && (!r.verified || r.purposeUncertain))
    .map((r) =>
      roomLink(
        r,
        [!r.verified ? "待核对" : "", r.purposeUncertain ? "用途待确认" : ""]
          .filter(Boolean)
          .join("、"),
      ),
    );
  return {
    ...result(
      scope.label +
        "共 " +
        rooms +
        " 个地点，发现 " +
        issues.length +
        " 项地图问题。\n" +
        unchecked +
        " 处待现场核对，" +
        uncertain +
        " 处用途待确认。" +
        (c.view === "live" &&
        c.restrictions?.snapshotId !== map.manifest.building.snapshotId
          ? " 未取得匹配的实时通行状态。"
          : ""),
      issues,
      "地图巡检",
    ),
    shortcuts,
    appendix: extra.map((row) => row.label),
  };
}

export function stats(c) {
  const levels = c.current.map.manifest.levels;
  const all = inventory(c.current);
  const list = levels.map((l) => {
    const rooms = all.filter((r) => r.floor === l.floor);
    return link(
      l.label +
        " · " +
        rooms.length +
        " 个地点，" +
        rooms.filter((r) => !r.verified).length +
        " 处待核对" +
        (!l.navigable ? "，暂停导航" : ""),
      "room",
      { floor: l.floor },
    );
  });
  const closed = Object.keys(blockedAt(c));
  for (const k of closed)
    list.push(
      link(
        "临时封闭 · " + (c.restrictions.targets?.[k] || k) + " · " + blockedAt(c)[k],
        "route",
      ),
    );
  return result(
    c.name +
      " · " +
      c.status +
      "\n" +
      levels.length +
      " 层，" +
      all.length +
      " 个地点，其中 " +
      all.filter((r) => r.numbered).length +
      " 间有编号。" +
      (c.view === "live" && c.restrictions
        ? "当前有 " + closed.length + " 处临时封闭。"
        : ""),
    list,
    "楼栋统计",
  );
}
export function versions(
  c,
  previous = c.live,
  current = c.view === "past" ? c.current : c.draft,
) {
  if (!previous || !current)
    return result("需要两份地图才能比较。可在版本记录中打开历史版本，或先创建草稿。", [
      link("查看版本记录", "clock"),
    ]);
  const changes = mapChanges(previous, current);
  const a = inventory(previous),
    b = inventory(current);
  const lost = a.filter((r) => !b.some((s) => s.floor === r.floor && s.id === r.id));
  const check = inspect("", { ...c, current, view: "draft" });
  const label = (v) =>
    v.draft ? "草稿" : "第 " + v.map.manifest.building.revision + " 版";
  return result(
    label(previous) +
      " → " +
      label(current) +
      "，共 " +
      changes.length +
      " 处变化。" +
      (lost.length
        ? "\n" + lost.length + " 个原目的地已移除，旧路线可能需要重新选点。"
        : "") +
      "\n" +
      check.text,
    [
      ...changes.map((label) => ({ label })),
      ...check.items.filter((i) =>
        /无法到达|异常|重复|无效|孤立|缺少|尚未/.test(i.label),
      ),
    ],
    "版本对比",
  );
}

export function connectionCheck(c, scope) {
  const blocked = blockedAt(c);
  const { floors } = graph(c.current, blocked);
  const items = [];
  let count = 0;
  for (const t of c.current.map.connections) {
    if (scope && !t.stops.some((s) => scope.floors.includes(s.floor))) continue;
    const reason =
      blocked["connector:" + t.id] || t.disabledReason || (t.locked && "已封闭");
    const stops = t.stops
      .filter(
        (stop) =>
          allowedStop(t, stop) &&
          floors
            .find((f) => f.building.floor === stop.floor)
            ?.nodes.some(
              (p) =>
                p.id === stop.nodeId && p.kind === t.kind && !isNavigationDisabled(p),
            ),
      )
      .map((s) => s.floor)
      .sort((a, b) => a - b);
    const unavailable = t.stops
      .filter((s) => !stops.includes(s.floor))
      .map((s) => s.floor + "F");
    const segments = [];
    for (const n of stops) {
      const last = segments.at(-1);
      if (!last || (t.kind === "stairs" && last.at(-1) + 1 !== n)) segments.push([n]);
      else last.push(n);
    }
    const open = segments.filter(
      (group) =>
        group.length >= 2 && (!scope || group.some((n) => scope.floors.includes(n))),
    );
    if (!reason && open.length) count++;
    const desc =
      open.map((group) => group.map((n) => n + "F").join(" → ")).join("，") ||
      "没有相连的可用停靠层";
    items.push(
      link(
        t.name +
          " · " +
          (reason ||
            desc + (unavailable.length ? "，不可用 " + unavailable.join("、") : "")),
        "route",
      ),
    );
  }
  const warning =
    c.view === "live" &&
    c.restrictions?.snapshotId !== c.current.map.manifest.building.snapshotId
      ? "未取得匹配的实时通行状态。"
      : "";
  return result(
    "跨层通道 " +
      count +
      "/" +
      items.length +
      " 条可用。" +
      (c.building === "shuangli" ? "西区楼梯只到 5 楼，中部楼梯从 2 楼开始。" : "") +
      warning,
    items,
    "跨层通道",
  );
}

export function routeCheck(q, c) {
  if (q.includes("无用途") && !/从.*无用途.*(?:到|去)/.test(q))
    return result("标为「无用途」的门仅供辨认位置，不能选作导航终点。");

  const all = inventory(c.current);
  const codes = q.match(/[东西]?\d{3,}(?:-\d+)?/g) || [];
  // Short plate numbers are for lookup only. Edits still require a unique map code.
  const destination = (term) => {
    const signs = all.filter((r) => matchesPlate(r, term));
    return signs.length === 1 ? signs[0] : resolveRoom(all, term);
  };
  const start = codes.length > 1 ? destination(codes[0]) : null;
  const to = q.match(/从.+?(?:到|去)(.+)/)?.[1] || q;
  const local = all.filter((r) => r.floor === (atFloor(to, c) || c.floor));
  const named = local.filter((r) =>
    [r.code, r.name].some((s) => s?.length >= 2 && to.includes(s)),
  );
  const selected = local.find((r) => r.id === c.selected);
  const end = codes.length
    ? destination(codes.at(-1))
    : named.length === 1
      ? named[0]
      : !named.length && !/跨楼层|换层|通行情况/.test(q)
        ? selected
        : null;
  const blocked = blockedAt(c);
  const { floors, connections } = graph(c.current, blocked);
  if (!end || codes.length > 2 || (codes.length > 1 && !start)) {
    if (codes.length)
      return result(
        "门牌有重名或不在当前地图中，请写出起终点的完整门牌，例如「从西6102到东6207怎么走」。",
      );
    if (named.length > 1)
      return result(
        "找到多个同名地点，请指定完整门牌。",
        named.map((r) => roomLink(r)),
      );
    return connectionCheck(c);
  }
  if (!isDestination(end)) return result("该门标为「无用途」，不能选作导航终点。");
  const from =
    start?.floor ||
    floorOf(q.match(/从(.+?)(?:到|去)/)?.[1] || "") ||
    (/主入口|一楼入口|正门/.test(q) ? 1 : end.floor);
  const first = floors.find((f) => f.building.floor === from);
  const origin = start ? "room:" + start.id : first?.defaultStartId;
  const items = [];
  for (const kind of ["stairs", "lift"]) {
    const path =
      origin &&
      routeBetweenFloors(
        from,
        origin,
        end.floor,
        end.id,
        kind,
        floors,
        connections,
        null,
      );
    if (!path) continue;
    items.push({
      label:
        (path.crossFloor ? (kind === "lift" ? "电梯" : "楼梯") + " · " : "同层 · ") +
        path.steps.join("\n"),
    });
    if (!path.crossFloor) break;
  }
  const title =
    (start?.code ||
      first?.startPoints.find((p) => p.id === origin)?.name ||
      from + "F 默认起点") +
    " → " +
    end.code;
  const obstacles = Object.entries(blocked).filter(
    ([k]) =>
      k.startsWith("connector:") || [from, end.floor].includes(Number(k.split(":")[1])),
  );
  for (const [k, reason] of obstacles)
    items.push(
      link("临时封闭 · " + (c.restrictions.targets?.[k] || k) + " · " + reason, "route"),
    );
  if (!items.some((i) => !i.target)) {
    const dest = floors.find((f) => f.building.floor === end.floor);
    if (!dest) items.push(link(end.floor + "F 未开放导航", "layers"));
    else {
      const door = dest.nodes.find((n) => n.id === end.anchor);
      const adjacent = dest.edges.filter(
        ([a, b]) => a === end.anchor || b === end.anchor,
      );
      const msg =
        !door || isNavigationDisabled(door)
          ? "缺少有效的门外连接点"
          : !adjacent.length
            ? "门外连接点没有可用的通道"
            : "门外连接点「" +
              (door.name || end.code) +
              "」有 " +
              adjacent.length +
              " 条相连通道，请检查它们与起点之间的路段";
      items.push(roomLink(end, msg));
    }
  }
  return result(
    title +
      "\n" +
      (items.some((i) => !i.target)
        ? "按当前路网可通行。"
        : "没有可用路线，请核对门外连接点和通道状态。") +
      (c.view === "live" &&
      c.restrictions?.snapshotId !== c.current.map.manifest.building.snapshotId
        ? "未取得匹配的实时通行状态。"
        : ""),
    items.some((i) => i.target?.selected === end.id) ? items : [...items, roomLink(end)],
    "导航检查",
  );
}

// Sample the visitor's curve, including the bend around the 1F display.
// A door is on the wall. Test the approach up to the walker's clearance.
function walkable(space, from, to, clearance = 0) {
  if (!from || !to) return false;
  const { points } = routeTrace([from, to]);
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i];
    const dx = b.x - a.x,
      dz = b.z - a.z;
    const length = Math.hypot(dx, dz);
    if (!Number.isFinite(length)) return false;
    const end =
      i === points.length - 1 && length ? Math.max(0, 1 - clearance / length) : 1;
    const steps = Math.max(1, Math.ceil((length * end) / 0.1));
    for (let j = 0; j <= steps; j++) {
      const t = (end * j) / steps;
      if (!space.canStand(a.x + dx * t, a.z + dz * t)) return false;
    }
  }
  return true;
}

export function roamCheck(c, config, n) {
  if (!c.live) return result("请先发布地图，再核对漫游门牌。");
  const map = c.live.map;
  const blocked = blockedAt({ ...c, view: "live" });
  const effective = effectiveRoam(config, map, blocked);
  const floors = Array.isArray(n) ? n : n ? [n] : map.manifest.levels.map((l) => l.floor);
  const items = [],
    links = [],
    coverage = [],
    spaces = new Map();
  const models = new Map(
    map.floors.map((f) => [f.building.floor, roamFloor(f.building.floor, effective, f)]),
  );
  const spaceFor = (floor) => {
    const model = models.get(floor);
    if (!model?.roamModel) return;
    if (!spaces.has(floor)) spaces.set(floor, createWalkSpace(model));
    return spaces.get(floor);
  };
  const stands = (floor, p) => p && spaceFor(floor)?.canStand(p.x, p.z);
  let checked = 0,
    paths = 0,
    transfers = 0;
  for (const floor of floors) {
    const walk = models.get(floor);
    const row = { floor, doors: 0, transfers: 0 };
    coverage.push(row);
    const warn = (label, selected) =>
      items.push(link(floor + "F · " + label, "go", { floor, selected }));
    if (!walk?.roamModel) {
      warn("缺少匹配的模型");
      continue;
    }
    const f = map.floors.find((f) => f.building.floor === floor);
    for (const d of walk.rooms) {
      checked++;
      row.doors++;
      const r = f.rooms.find((r) => r.id === (d.primary || d.id));
      if (!r || d.name !== r.name || (r.numbered && !d.primary && d.code !== r.code))
        warn(
          "漫游 " +
            d.code +
            " " +
            d.name +
            " / 地图 " +
            (r ? r.code + " " + r.name : "未匹配"),
          d.id,
        );
    }
    if (effective.closedFloors.includes(floor)) {
      warn("漫游已关闭");
      continue;
    }
    const nodes = new Map(f.nodes.map((p) => [p.id, p]));
    const space = spaceFor(floor);
    for (const [a, b] of f.edges) {
      if (blocked[edgeKey(floor, a, b)]) continue;
      paths++;
      const from = nodes.get(a),
        to = nodes.get(b);
      if (!walkable(space, from, to))
        warn("漫游通道受阻 · " + (from?.name || a) + " → " + (to?.name || b));
    }
    for (const door of walk.rooms) {
      if (!walkable(space, nodes.get(door.anchor), { x: door.doorX, z: door.doorZ }, 0.4))
        warn(
          "门前通道受阻 · " + door.code + (door.primary ? " · 副门 " + door.id : ""),
          door.id,
        );
    }
    const starts = f.nodes.filter(
      (p) => f.startIds.includes(p.id) && !isNavigationDisabled(p),
    );
    for (const p of starts)
      if (!stands(floor, p)) warn("起点不可站立 · " + (p.name || p.id));
    const zones = new Set([
      "central",
      ...Object.values(survey)
        .flat()
        .filter((r) => r[0] === floor)
        .map((r) => r[1]),
    ]);
    for (const zone of zones)
      if (!stands(floor, surveyOrigin(floor, zone)))
        warn("Wi-Fi 漫游落点不可站立 · " + zone);
    for (const stop of stops(floor).flatMap((s) =>
      s.id === "lift" ? liftCars.map((id) => ({ ...s, id, name: carName(id) })) : [s],
    )) {
      const { name, id } = stop;
      const targets = destinations(id, floor, effective);
      if (!targets.length) {
        warn(
          name +
            (effective.closedLinks.includes(id)
              ? "已关闭或停靠点不足"
              : "没有开放的相邻停靠层"),
        );
        continue;
      }
      if (!stands(floor, stop)) warn(name + "入口不可站立");
      for (const to of targets) {
        transfers++;
        row.transfers++;
        const car = liftCars.includes(id);
        const cm = config.landingOffsetsCm?.[to + "/" + id] ?? 0;
        const pose = car
          ? arrival(to, "lift", id === "lift-a" ? -1 : 1)
          : stairLanding(to, id, floor, cm);
        if (
          !stands(to, pose) ||
          nearbyStop(to, pose)?.id !== (car ? "lift" : id) ||
          (cm && !landingClear(to, id, cm, spaceFor(to)))
        )
          warn(name + "到 " + to + "F 的落点异常");
      }
      links.push(
        link(
          floor + "F · " + name + "可到 " + targets.map((v) => v + "F").join("、"),
          "go",
          { floor },
        ),
      );
    }
  }
  return {
    ...result(
      "已对照发布版检查 " +
        checked +
        " 处门、" +
        paths +
        " 段通道和 " +
        transfers +
        " 个换层方向，" +
        items.length +
        " 处需要留意。",
      [...items, ...links],
      "漫游核对",
    ),
    coverage,
    issues: items,
  };
}

export function wifi(samples, floors = [1, 2, 3, 4, 5, 6, 7, 8]) {
  const groups = new Map(Object.entries(survey).map(([id, rows]) => [id, rows.slice()]));
  const items = [],
    extra = [];
  let added = 0,
    invalid = 0;
  for (const sample of samples || []) {
    const id = usableBssid(sample?.BSSID || sample?.rawBSSID);
    const n = Number(sample?.floor);
    if (
      !id ||
      !Number.isInteger(n) ||
      n < 1 ||
      n > 8 ||
      (sample.SSID && sample.SSID !== "jxnu_stu")
    ) {
      invalid++;
      continue;
    }
    const key = surveyKey(id);
    if (!groups.has(key)) {
      groups.set(key, []);
      added++;
      extra.push({ label: "未登记 · " + key + " · " + n + "F" });
    }
    groups.get(key).push([n, sample.zone, 1]);
  }
  const coverage = floors.map((floor) => ({
    floor,
    samples: 0,
    unique: 0,
    usable: 0,
    west: false,
  }));
  let total = 0,
    rawCross = 0,
    cross = 0,
    hints = 0;
  for (const [key, rows] of groups) {
    const recorded = new Set(rows.map((r) => r[0]));
    const candidates = new Set(rows.flatMap(([n, zone]) => candidateFloors(n, zone)));
    const count = rows.reduce((sum, r) => sum + r[2], 0);
    if (!floors.some((n) => candidates.has(n))) continue;
    total++;
    if (count === 1) hints++;
    if (recorded.size > 1) rawCross++;
    if (candidates.size > 1) {
      cross++;
      extra.push({
        label:
          (recorded.size > 1 ? "跨层记录" : "楼梯相邻层") +
          " · " +
          key +
          " · " +
          [...candidates].sort((a, b) => a - b).join("、") +
          " 楼",
      });
    }
    for (const row of coverage) {
      if (!recorded.has(row.floor)) continue;
      const local = rows.filter((r) => r[0] === row.floor);
      row.samples += local.reduce((sum, r) => sum + r[2], 0);
      row.west ||= local.some((r) => r[1] === "west");
      if (recorded.size === 1) row.unique++;
      if (candidates.size === 1 && count > 1) row.usable++;
    }
  }
  const weak = coverage.filter((row) => row.usable < 2).map((row) => row.floor + "F");
  for (const { floor, samples, unique, usable, west } of coverage)
    items.push({
      label:
        floor +
        "F · " +
        samples +
        " 条记录，独有热点 " +
        unique +
        " 个，其中可单层提示 " +
        usable +
        " 个" +
        (usable < 2 ? "，优先补采" : "") +
        (floor <= 6 && !west ? "，西区缺直接采样" : ""),
    });
  const amount = coverage.reduce((sum, row) => sum + row.samples, 0);
  const update = samples
    ? "本机试算 " +
      samples.length +
      " 条，未登记热点 " +
      added +
      " 个，忽略无效或其他网络记录 " +
      invalid +
      " 条。\n"
    : "";
  return {
    ...result(
      update +
        "Wi-Fi · 所选楼层 " +
        amount +
        " 条记录，涉及 " +
        total +
        " 个热点。" +
        rawCross +
        " 个有跨层记录，计入楼梯相邻层后 " +
        cross +
        " 个有多个候选楼层，" +
        hints +
        " 个仅记录一次。\n" +
        (weak.length ? "优先补采 " + weak.join("、") + "。" : "") +
        "单层提示只统计有多条记录且候选楼层唯一的热点。",
      [...items, ...extra],
      "Wi-Fi 补采清单",
    ),
    coverage,
  };
}
