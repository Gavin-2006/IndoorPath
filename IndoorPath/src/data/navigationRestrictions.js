// Unused openings stay in the floor mesh and can still identify a start.
export function isDestination(room) {
  return !!room && room.name?.trim() !== "无用途";
}

// User confirmed the east-end staircase is excluded on every floor, including
// future modeled floors. Door-front corridor nodes may still serve nearby rooms.
export function isNavigationDisabled(point) {
  return Boolean(
    point &&
      (point.navigationDisabled || (point.localId || point.id) === "east-stair-start"),
  );
}

const surveyStairs = ["west-stair-start", "central-stair-start", "hall-stair-start"];
export function sameStairwell(a, b) {
  return a === b || (!surveyStairs.includes(a) && !surveyStairs.includes(b));
}

// Check both connector and stop. A renamed link cannot extend the west stair.
export function allowedStop(link, { floor, nodeId }) {
  if (!Number.isInteger(floor) || floor < 1 || nodeId === "east-stair-start")
    return false;
  if ((link.id === "west-stairs" || nodeId === "west-stair-start") && floor > 5)
    return false;
  if ((link.id === "hall-stairs" || nodeId === "hall-stair-start") && floor > 2)
    return false;
  if ((link.id === "central-stairs" || nodeId === "central-stair-start") && floor < 2)
    return false;
  return (
    link.kind !== "stairs" ||
    !link.stops ||
    link.stops.every((s) => sameStairwell(s.nodeId, nodeId))
  );
}
