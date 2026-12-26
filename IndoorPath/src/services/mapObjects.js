// The floor uses +x to the right and +z down. Stair arrows always point uphill.
export const bearings = ["north", "east", "south", "west"];
export function facingOf(item) {
  if (bearings.includes(item.facing)) return item.facing;
  if (item.kind === "stairs" || item.kind === "exit")
    return item.axis === "x" ? "west" : "north";
  if (item.kind === "curved-stairs") return "north";
  return item.kind === "lift" ? "west" : "south";
}

export function transportNode(floor, item) {
  if (item.navigationDisabled || !["stairs", "curved-stairs", "lift"].includes(item.kind))
    return null;
  const lift = item.kind === "lift";
  const id = item.nodeId ?? (lift ? "lift-start" : item.id + "-start");
  if (!id) return null;
  const point = (floor.startPoints ?? floor.nodes ?? []).find((n) => n.id === id);
  return point &&
    !point.navigationDisabled &&
    point.kind === (lift ? "lift" : "stairs") &&
    (!floor.startIds || floor.startIds.includes(id))
    ? point
    : null;
}

export function equipment(floor) {
  return (floor.building.furniture || []).filter((f) => f.kind !== "table" || f.name);
}

export function stairStep(f, i, steps = 8) {
  const facing = facingOf(f);
  const horizontal = facing === "west" || facing === "east";
  const delta =
    ((i + 0.5) / steps - 0.5) * (facing === "west" || facing === "north" ? -1 : 1);
  return {
    x: f.x + (horizontal ? delta * f.width : 0),
    z: f.z + (horizontal ? 0 : delta * f.depth),
    width: horizontal ? f.width / steps : f.width * 0.92,
    depth: horizontal ? f.depth * 0.92 : f.depth / steps,
  };
}
