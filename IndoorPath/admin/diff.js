import { objectItems } from "./floorObjects.js";
// Compare the full inventories so a paused level never looks like a mass deletion.
export function mapChanges(from, to) {
  const result = [];
  const before = from.map.manifest.building?.name,
    after = to.map.manifest.building?.name;
  if (before && before !== after) result.push("楼栋名称 " + before + " → " + after);
  function compare(a, b, key, title) {
    const old = new Map(a.map((item) => [key(item), item]));
    for (const item of b) {
      const prev = old.get(key(item));
      old.delete(key(item));
      if (!prev) result.push("新增" + title(item));
      else if (JSON.stringify(prev) !== JSON.stringify(item)) {
        const name = title(item);
        result.push(title(prev) === name ? "修改" + name : title(prev) + " → " + name);
      }
    }
    for (const item of old.values()) result.push("移除" + title(item));
  }
  const levels = (v) =>
    v.map.manifest.levels.map(({ floor, label, navigable }) => {
      const f = v.map.floors.find((f) => f.building.floor === floor);
      return {
        floor,
        label,
        navigable,
        model: f?.building.id,
        start: f?.defaultStartId,
        room: f?.defaultRoomId,
      };
    });
  compare(
    levels(from),
    levels(to),
    (l) => l.floor,
    (l) =>
      l.label +
      "（" +
      (l.navigable ? "可导航" : l.model ? "已暂停" : "未导入地图") +
      "）",
  );
  const rooms = (v) => v.map.floors.flatMap((f) => f.rooms);
  compare(
    rooms(from),
    rooms(to),
    (r) => r.floor + ":" + r.id,
    (r) =>
      r.floor +
      "F " +
      r.code +
      " " +
      r.name +
      (r.purposeUncertain
        ? "（用途待确认）"
        : r.purpose && r.purpose !== r.name
          ? "（用途 · " + r.purpose + "）"
          : ""),
  );
  for (const floor of to.map.floors) {
    const level = floor.building.floor;
    const previous = from.map.floors.find((f) => f.building.floor === level);
    if (!previous) continue;
    const old = new Map(previous.nodes.map((n) => [n.id, n]));
    for (const node of floor.nodes) {
      const before = old.get(node.id);
      old.delete(node.id);
      if (!before) result.push("新增" + level + "F 导航点「" + node.name + "」");
      else if (
        before.name !== node.name ||
        before.kind !== node.kind ||
        before.zone !== node.zone ||
        previous.startIds?.includes(node.id) !== floor.startIds?.includes(node.id)
      )
        result.push(
          "修改" +
            level +
            "F 导航点「" +
            before.name +
            "」" +
            (node.name !== before.name ? " → " + node.name : ""),
        );
      if (before && (before.x !== node.x || before.z !== node.z))
        result.push("移动" + level + "F 导航点「" + node.name + "」");
    }
    for (const node of old.values())
      result.push("移除" + level + "F 导航点「" + node.name + "」");
  }
  const objects = (v) =>
    v.map.floors.flatMap((f) =>
      objectItems(f).map((o) => ({ ...o, level: f.building.floor })),
    );
  compare(
    objects(from),
    objects(to),
    (o) => o.level + ":" + o.id,
    (o) => o.level + "F " + o.name,
  );
  compare(
    from.map.connections,
    to.map.connections,
    (c) => c.id,
    (c) => c.name + "（" + (c.locked ? "封闭" : "开放") + "）",
  );
  function passages(v) {
    const names = new Map(
      v.map.floors.flatMap((f) =>
        f.nodes.map((a) => [f.building.floor + ":" + a.id, a.name]),
      ),
    );
    return v.passages.map((p) => ({
      ...p,
      route: [p.from, p.to]
        .map((id) => names.get(p.floor + ":" + id) || "未命名地点")
        .join(" 至 "),
    }));
  }
  compare(
    passages(from),
    passages(to),
    (p) => p.floor + ":" + p.edge,
    (p) =>
      p.floor + "F " + p.route + "（" + (p.reason ? "封闭，" + p.reason : "开放") + "）",
  );
  return result;
}
