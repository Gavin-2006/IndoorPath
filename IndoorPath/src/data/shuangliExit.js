// The original survey used the same local IDs on 1F and 2F. Only the 1F
// doorway leads outside. Keep its ID so saved corridor references still work.
export const exitNode = {
  id: "central-stair-start",
  name: "双理楼出口",
  kind: "exit",
  navigationDisabled: true,
};
export const exitFacility = {
  id: "central-stair",
  name: exitNode.name,
  label: "双理楼出口（门常关闭）",
  disabledReason: "电梯旁的出口平时关闭，导航会绕开此处",
  kind: "exit",
  navigationDisabled: true,
};

// Older servers omit the locked link when 2F is unavailable. In that case
// the disabled door on 1F still needs its old stair label corrected.
export function normalizeShuangliExit(map) {
  if (map.manifest?.building?.id !== "shuangli") return map;
  const oldLink = (c) =>
    c.id === "central-stairs" && c.locked && c.stops?.some((s) => s.floor === 1);
  const first = map.floors.find((f) => f.building.floor === 1);
  const oldDoor = first?.nodes.some(
    (n) => n.id === exitNode.id && n.kind === "stairs" && n.navigationDisabled,
  );
  if (!oldDoor && !map.connections.some(oldLink)) return map;
  return {
    ...map,
    connections: map.connections.filter((c) => !oldLink(c)),
    floors: map.floors.map((f) =>
      f !== first || !oldDoor
        ? f
        : {
            ...f,
            nodes: f.nodes.map((n) => (n.id === exitNode.id ? { ...n, ...exitNode } : n)),
            facilities: f.facilities.map((o) =>
              o.id === exitFacility.id && o.navigationDisabled
                ? { ...o, ...exitFacility }
                : o,
            ),
          },
    ),
  };
}
