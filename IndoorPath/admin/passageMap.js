import { edgeKey } from "../src/services/passageKey.js";

// The map marker, the draft editor and live closures share the same stable keys.
export function passageMap(preview) {
  const targets = new Map();
  if (!preview) return targets;
  for (const c of preview.map.connections) {
    targets.set("connector:" + c.id, {
      kind: c.kind,
      name: c.name,
      floors: c.stops.map((s) => s.floor),
      nodes: c.stops,
      reason: c.locked ? c.disabledReason || "地图已封闭" : null,
      item: c,
    });
  }
  const nodesByFloor = new Map();
  for (const f of preview.map.floors) {
    const { floor, floorLabel } = f.building;
    nodesByFloor.set(floor, new Map(f.nodes.map((p) => [p.id, p.name])));
    for (const node of f.nodes) {
      if (node.kind !== "exit" || !node.navigationDisabled) continue;
      const exit = f.facilities?.find(
        (o) => o.kind === "exit" && (o.nodeId || o.id + "-start") === node.id,
      );
      targets.set("exit:" + floor + ":" + node.id, {
        kind: "exit",
        name: node.name,
        floors: [floor],
        nodes: [{ floor, nodeId: node.id }],
        reason: exit?.disabledReason || "出口已关闭，导航会绕开此处",
        fixed: true,
      });
    }
    targets.set("floor:" + floor, {
      kind: "floor",
      name: (floorLabel || floor + "F") + " 整层",
      floors: [floor],
      nodes: [],
    });
  }
  for (const p of preview.passages) {
    const { floor, from, to, reason } = p;
    const nodes = [from, to].map((nodeId) => ({ floor, nodeId }));
    const name = nodes
      .map((n) => nodesByFloor.get(floor)?.get(n.nodeId) || "未命名地点")
      .join(" → ");
    targets.set(edgeKey(floor, from, to), {
      kind: "edge",
      name,
      floors: [floor],
      nodes,
      reason,
      item: p,
    });
  }
  return targets;
}

export const passageTypes = {
  lift: "电梯",
  stairs: "楼梯",
  exit: "出口",
  edge: "走廊",
  floor: "整层",
};

export function passageRows(targets, status, history = []) {
  const all = new Map(targets);
  // Keep a way to release a closure after a map change removes its target.
  for (const key of Object.keys(status?.closed || {})) {
    if (!all.has(key)) {
      all.set(key, {
        name:
          history.find((entry) => entry.target === key && entry.name !== key)?.name ||
          "原通道",
        kind: key.split(":")[0],
        floors: [],
        removed: true,
      });
    }
  }
  const rows = [];
  for (const [key, target] of all) {
    const { kind, floors, reason, fixed } = target;
    const emergency = status?.closed[key];
    const available = !!status?.targets[key];
    if (kind === "floor" && !available && !emergency) continue;
    const unavailableFloors =
      !status || kind === "floor"
        ? ""
        : floors
            .map((n) => {
              const key = "floor:" + n;
              if (status.closed[key]) return n + "F 整层封闭 · " + status.closed[key];
              return status.targets[key] ? "" : n + "F 暂停导航";
            })
            .filter(Boolean)
            .join("；");
    const remaining = floors.filter(
      (n) => status?.targets["floor:" + n] && !status?.closed["floor:" + n],
    );
    const partial =
      !!unavailableFloors &&
      (kind === "lift"
        ? remaining.length >= 2
        : kind === "stairs" && remaining.some((n) => remaining.includes(n + 1)));
    const blockedBy = partial ? "" : unavailableFloors;
    const label = emergency
      ? "紧急封闭"
      : fixed
        ? "长期封闭"
        : reason
          ? "已设为封闭"
          : blockedBy
            ? "楼层封闭"
            : partial
              ? "部分开放"
              : "开放";
    const detail = [
      emergency,
      emergency && reason ? "已设为封闭 · " + reason : reason,
      unavailableFloors,
    ]
      .filter(Boolean)
      .join("；");
    const type = passageTypes[kind] || "通道";
    const level =
      floors.length > 2 && floors.every((n, i) => n === floors[0] + i)
        ? floors[0] + "F – " + floors.at(-1) + "F"
        : floors.map((n) => n + "F").join(" ↔ ");

    rows.push({
      ...target,
      key,
      label,
      detail,
      level,
      type,
      emergency,
      blocked: !!(reason || fixed || blockedBy || emergency),
      otherBlock: !!(reason || fixed || blockedBy || target.removed),
      canToggle: !!emergency || (available && !reason && !fixed && !blockedBy),
      search: [
        target.name,
        type,
        level,
        detail,
        label,
        target.item?.id,
        status?.targets[key],
      ]
        .join(" ")
        .toLowerCase(),
    });
  }
  return rows.sort((a, b) => Number(!!b.emergency) - Number(!!a.emergency));
}
