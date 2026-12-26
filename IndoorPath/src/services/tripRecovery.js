import { destinationFor } from "../data/building.js";
import { destinationRooms, getFloor } from "../data/building.js";
import { placeChanges } from "../data/placeChanges.js";
import { getOrigin } from "./navigationOrigin.js";
import { routeBetweenFloors } from "./routing.js";
import { versionInfo } from "./passages.js";

const keyOf = (r) => r.floor + ":" + r.id;
const doorOf = (r) => [r.floor, r.doorX, r.doorZ].join("/");
const pathOf = (route) =>
  route &&
  JSON.stringify(
    route.segments.map((segment) => [
      segment.floor,
      ...segment.points.map((p) => [p.x, p.z]),
    ]),
  );
const routeFor = (state, room) =>
  routeBetweenFloors(
    state.startFloor,
    state.startId,
    room.floor,
    room.id,
    state.travelMode,
  );

// Capture only a confirmed point on this path. A saved position from a
// different trip must never become an automatic replacement for the origin.
function remainingPath(route, position) {
  if (!route || !position) return null;
  const index = route.segments.findIndex(
    (s) => s.floor === position.floor && s.points.some((p) => p.id === position.id),
  );
  if (index < 0) return null;
  const segment = route.segments[index];
  const offset = segment.points.findIndex((p) => p.id === position.id);
  if (!index && !offset) return null;
  return pathOf({
    segments: [
      { floor: segment.floor, points: segment.points.slice(offset) },
      ...route.segments.slice(index + 1),
    ],
  });
}

export function describeTrip(state) {
  if (!state.destinationConfirmed) return null;
  const room = destinationFor(getFloor(state.floor), state.roomId);
  if (!room) return null;
  const route = routeFor(state, room);
  return {
    revision: placeChanges[placeChanges.length - 1]?.revision ?? 0,
    code: room.code,
    name: room.name,
    door: doorOf(room),
    path: pathOf(route),
    remaining: remainingPath(route, state.position),
  };
}

// Treat a missing directory entry as unverified. Only a published deletion
// can remove a place. A new key can still describe the same doorway.
export function reviewTrip(saved, changes = placeChanges) {
  if (!saved?.destinationConfirmed) return null;
  const before = saved.snapshot || {};
  const original = saved.floor + ":" + saved.roomId;
  let key = original,
    deleted = false,
    moved = false;
  const notes = [];
  const result = {
    previous: [before.code || saved.roomId, before.name].filter(Boolean).join(" · "),
    notes,
  };
  for (const c of changes) {
    if (c.revision <= (before.revision ?? 0) || c.from !== key) continue;
    // Restoring an older map can bring the same room back in a later release.
    if (deleted && c.to === key && c.kind !== "deleted") {
      notes.length = 0;
      deleted = false;
      moved = false;
    }
    if (c.note) notes.push(c.note);
    if (c.kind === "deleted") {
      deleted = true;
      continue;
    }
    moved ||= c.kind === "moved";
    key = c.to || key;
  }
  if (deleted) return { ...result, kind: "deleted" };
  const room =
    destinationRooms.find((r) => keyOf(r) === key) ||
    (key.endsWith(":@main-entry") && destinationFor(getFloor(saved.floor), saved.roomId));
  if (!room) return { ...result, kind: "check" };
  result.room = room;
  if (moved) return { ...result, kind: "moved" };
  const start = getFloor(saved.startFloor ?? saved.floor);
  if (
    !getOrigin(start, saved.startId) ||
    start.building.floor !== Number(saved.startFloor ?? saved.floor)
  ) {
    return before.path || saved.startId ? { ...result, kind: "origin" } : null;
  }
  if (before.door && before.door !== doorOf(room)) return { ...result, kind: "route" };
  if (before.path && before.path !== pathOf(routeFor(saved, room))) {
    const live = versionInfo();
    const here = saved.position;
    // The navigation page may have been unloaded when a passage closed.
    // Resume automatically only if the exact remaining route is unchanged.
    if (
      here &&
      before.remaining &&
      saved.snapshotId === live.snapshotId &&
      saved.passageRevision < live.passageRevision &&
      key === original &&
      before.name === room.name &&
      before.code === room.code &&
      getOrigin(getFloor(here.floor), here.id) &&
      before.remaining ===
        pathOf(
          routeFor(
            {
              startFloor: here.floor,
              startId: here.id,
              travelMode: saved.travelMode,
            },
            room,
          ),
        )
    ) {
      return { kind: "resume", startFloor: here.floor, startId: here.id };
    }
    return { ...result, kind: "route" };
  }
  if (
    key !== original ||
    notes.length ||
    (before.code && before.code !== room.code) ||
    (before.name && before.name !== room.name)
  )
    return { ...result, kind: "updated" };
  return null;
}
