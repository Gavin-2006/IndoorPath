import { buildRoute, guide, keyOf, origins, places } from "./journey.js";

// Append confirmed changes with the map release, in ascending revision order.
// A missing key alone is never evidence of deletion. Demo changes are local to case 36.
export const placeChanges = [];
const doorOf = (room) => [room.floor, room.doorX, room.doorZ].join("/");
const pathOf = (r) =>
  JSON.stringify(r.segments.map((s) => [s.floor, ...s.points.map((p) => [p.x, p.z])]));

export function tripDetails(d, route) {
  return {
    revision: placeChanges[placeChanges.length - 1]?.revision ?? 0,
    code: d.code,
    name: d.name,
    door: doorOf(d),
    path: pathOf(route),
  };
}

export function resolveTrip(trip, changes = placeChanges) {
  const previous = [trip?.code, trip?.name].filter(Boolean).join(" · ");
  const state = { kind: "check", trip, previous, notes: [] };
  if (!trip?.confirmed || !trip.to) return state;
  let id = trip.to;
  let moved = false;
  for (const c of changes) {
    if (c.revision <= (trip.revision ?? 0) || c.from !== id) continue;
    if (c.note) state.notes.push(c.note);
    if (c.kind === "deleted") return { ...state, kind: "deleted" };
    if (c.kind === "moved") moved = true;
    id = c.to || id;
  }
  const d = places.find((p) => keyOf(p) === id);
  if (!d) return state;
  state.d = d;
  if (moved) return { ...state, kind: "moved" };
  if (trip.door && doorOf(d) !== trip.door) return { ...state, kind: "route" };
  const o = origins.find((p) => keyOf(p) === trip.from);
  if (!o) return { ...state, kind: "origin" };
  const r = buildRoute(o, d, trip.method);
  if (!r || (trip.path && pathOf(r) !== trip.path)) return { ...state, kind: "route" };
  const list = guide(r);
  if (
    !list.length ||
    !Number.isInteger(trip.step ?? 0) ||
    (trip.step ?? 0) >= list.length
  )
    return { ...state, kind: "route" };
  const changed =
    id !== trip.to ||
    state.notes.length ||
    (trip.name && trip.name !== d.name) ||
    (trip.code && trip.code !== d.code);
  return {
    ...state,
    kind: changed ? "updated" : "ok",
    o,
    d,
    r,
    list,
    step: Math.max(0, trip.step || 0),
  };
}
