import { restrictGraph, versionInfo, status } from "./passages.js";
import { destinationFor } from "../data/building.js";
import { nodes, edges, rooms, floors } from "../data/building.js";
import { directionsForSegment } from "./routeDirections.js";
import { matchesPlate } from "./roomLabel.js";
import { getOrigin } from "./navigationOrigin.js";
import { floorConnections } from "../data/floorConnections.js";
import {
  allowedStop,
  isDestination,
  isNavigationDisabled,
} from "../data/navigationRestrictions.js";

export function findPath(
  startId,
  endId,
  graphNodes = nodes,
  graphEdges = edges,
  blocked = [],
) {
  const byId = new Map(graphNodes.map((n) => [n.id, n]));
  const goals = new Set(Array.isArray(endId) ? endId : [endId]);
  if (!byId.has(startId) || !goals.size) return null;
  const graph = new Map(graphNodes.map((n) => [n.id, []]));
  for (const [a, b, weight] of graphEdges) {
    if (
      !byId.has(a) ||
      !byId.has(b) ||
      blocked.some(([x, y]) => (x === a && y === b) || (x === b && y === a))
    )
      continue;
    const p = byId.get(a),
      q = byId.get(b);
    const cost = weight ?? Math.hypot(p.x - q.x, p.z - q.z);
    graph.get(a).push([b, cost]);
    graph.get(b).push([a, cost]);
  }
  // Only branch points and the nearest unvisited node in each corridor are pending.
  const distance = new Map([[startId, 0]]),
    previous = new Map(),
    pending = new Set([startId]);
  let goal;
  while (pending.size) {
    let current,
      best = Infinity;
    for (const id of pending)
      if (distance.get(id) < best) {
        best = distance.get(id);
        current = id;
      }
    if (current === undefined) break;
    if (goals.has(current)) {
      goal = current;
      break;
    }
    pending.delete(current);
    for (const [other, cost] of graph.get(current)) {
      const candidate = best + cost;
      if (candidate >= (distance.get(other) ?? Infinity)) continue;
      distance.set(other, candidate);
      previous.set(other, current);
      pending.add(other);
    }
  }
  if (goal === undefined) return null;
  endId = goal;
  const ids = [endId];
  while (ids[0] !== startId) ids.unshift(previous.get(ids[0]));
  return ids.map((id) => byId.get(id));
}

// Alternative doors share the same directory entry and independent approach nodes.
export function doorOptions(room, origin) {
  if (origin?.roomId === room.id) return [room];
  const other = room.otherDoors || [];
  // If the survey confirms a second plaque, route only to signed doors.
  const signed = other.filter((d) => d.marked);
  return [room, ...(signed.length ? signed : other)];
}
function viaDoor(room, doors, anchor) {
  const door = doors.find((d) => d.anchor === anchor);
  return door && door !== room
    ? { ...room, ...door, id: room.id, entranceId: door.id }
    : room;
}

export function routeToRoom(startId, roomId, floorData = floors[0]) {
  if (isNavigationDisabled(floorData.nodes.find((n) => n.id === startId))) return null;
  let room =
    destinationFor(floorData, roomId) || floorData.rooms.find((r) => r.code === roomId);
  if (!isDestination(room)) return null;
  const doors = doorOptions(
    room,
    floorData.nodes.find((n) => n.id === startId),
  );
  const path = findPath(
    startId,
    doors.map((d) => d.anchor),
    floorData.nodes,
    floorData.edges,
  );
  if (!path) return null;
  room = viaDoor(room, doors, path.at(-1).id);
  const points = [
    ...path,
    {
      id: `${room.id}-door`,
      x: room.doorX,
      z: room.doorZ,
      name: `${room.code} 门口`,
    },
  ];
  const visitedZones = new Set(
    path.map((n) => n.zone).filter((z) => z === "west" || z === "east"),
  );
  visitedZones.add(room.zone);
  const crossZone = visitedZones.size > 1;
  const segment = { floor: room.floor, points, label: `走到${room.code}` };
  segment.directions = directionsForSegment(segment, floorData, room);
  const steps = segment.directions.map((step) => step.summary);
  return { points, steps, room, crossZone, segments: [segment] };
}

export function searchRooms(query, zone = "all", floorData = { rooms }) {
  const key = query.trim().toLowerCase().replace(/\s+/g, "");
  // A visible three-digit sign takes priority over the suffix of a four-digit code.
  if (/^[东西]?\d{3}$/.test(key)) {
    const matches = floorData.rooms.filter(
      (r) =>
        isDestination(r) && (zone === "all" || r.zone === zone) && matchesPlate(r, key),
    );
    if (matches.length) return matches;
  }
  const aliases =
    status.value?.snapshotId === versionInfo().snapshotId ? status.value?.aliases : null;
  return floorData.rooms
    .filter(
      (r) =>
        isDestination(r) &&
        (zone === "all" || r.zone === zone) &&
        (`${r.code}${r.name}${r.zoneName}`.toLowerCase().includes(key) ||
          (!r.purposeUncertain &&
            r.purpose?.toLowerCase().replace(/\s+/g, "").includes(key)) ||
          aliases?.[r.floor + ":" + r.id]?.some((a) =>
            a.toLowerCase().replace(/\s+/g, "").includes(key),
          )),
    )
    .sort(
      (a, b) =>
        a.zone.localeCompare(b.zone) ||
        a.code.localeCompare(b.code, "zh-CN", { numeric: true }),
    );
}

// Floor-qualified node keys prevent stairs, lifts and toilets on different levels
// from becoming connected merely because their local IDs happen to match.
export function routeBetweenFloors(
  startFloor,
  startId,
  destinationFloor,
  roomId,
  kind = "stairs",
  catalog = floors,
  connections = floorConnections,
  passage,
) {
  const filtered = restrictGraph(catalog, connections, passage);
  catalog = filtered.floors;
  connections = filtered.connections;
  const source = catalog.find((f) => f.building.floor === Number(startFloor));
  const destination = catalog.find((f) => f.building.floor === Number(destinationFloor));
  if (!source || !destination) return null;
  const origin = getOrigin(source, startId);
  if (!origin) return null;
  const sourceGraph = origin.roomId
    ? {
        ...source,
        nodes: [...source.nodes, origin],
        edges: [...source.edges, [origin.id, origin.anchor]],
      }
    : source;
  const routeCatalog = catalog.map((f) => (f === source ? sourceGraph : f));
  if (source === destination) {
    const local = routeToRoom(startId, roomId, sourceGraph);
    return local
      ? {
          ...local,
          ...versionInfo(),
          crossFloor: false,
          transitions: [],
        }
      : null;
  }
  let room =
    destinationFor(destination, roomId) ||
    destination.rooms.find((r) => r.code === roomId);
  if (!isDestination(room) || !["stairs", "lift"].includes(kind)) return null;
  const key = (floor, id) => `${floor}:${id}`;
  const graphNodes = routeCatalog.flatMap((f) =>
    f.nodes.map((n) => ({
      ...n,
      localId: n.id,
      floor: f.building.floor,
      id: key(f.building.floor, n.id),
    })),
  );
  const graphEdges = routeCatalog.flatMap((f) =>
    f.edges.map(([a, b, w]) => [key(f.building.floor, a), key(f.building.floor, b), w]),
  );
  const links = new Map();
  for (const connection of connections.filter((c) => c.kind === kind && !c.locked)) {
    const stops = connection.stops
      .filter((s) => allowedStop(connection, s))
      .sort((a, b) => a.floor - b.floor);
    for (let i = 0; i < stops.length; i++)
      for (let j = i + 1; j < stops.length; j++) {
        const from = stops[i],
          to = stops[j];
        const span = to.floor - from.floor;
        if (!span || (kind === "stairs" && span !== 1)) continue;
        const a = graphNodes.find((n) => n.id === key(from.floor, from.nodeId));
        const b = graphNodes.find((n) => n.id === key(to.floor, to.nodeId));
        if (
          !a ||
          !b ||
          a.kind !== kind ||
          b.kind !== kind ||
          isNavigationDisabled(a) ||
          isNavigationDisabled(b)
        )
          continue;
        const previous = links.get(`${a.id}>${b.id}`);
        if (previous && previous.weight <= connection.weight) continue;
        graphEdges.push([a.id, b.id, connection.weight + (span - 1) * 3]);
        links.set(`${a.id}>${b.id}`, connection);
        links.set(`${b.id}>${a.id}`, connection);
      }
  }
  const doors = doorOptions(room);
  const path = findPath(
    key(startFloor, startId),
    doors.map((d) => key(destinationFloor, d.anchor)),
    graphNodes,
    graphEdges,
  );
  if (!path) return null;
  room = viaDoor(room, doors, path.at(-1).localId);
  const segments = [],
    transitions = [];
  for (let i = 0; i < path.length; i++) {
    const point = path[i];
    if (!i || point.floor !== path[i - 1].floor) {
      if (i) {
        const from = path[i - 1],
          connection = links.get(`${from.id}>${point.id}`);
        transitions.push({ ...connection, fromFloor: from.floor, toFloor: point.floor });
        segments.at(-1).connector = connection.id;
        segments.at(-1).label = `走到${connection.name}`;
      }
      segments.push({ floor: point.floor, points: [], label: `走到${room.code}` });
    }
    segments.at(-1).points.push({ ...point, id: point.localId });
  }
  segments.at(-1).points.push({
    id: `${room.id}-door`,
    x: room.doorX,
    z: room.doorZ,
    name: `${room.code} 门口`,
  });
  for (const [i, segment] of segments.entries()) {
    const data = catalog.find((f) => f.building.floor === segment.floor);
    segment.directions = directionsForSegment(segment, data, room, transitions[i]);
  }
  const steps = segments.flatMap((s) => s.directions.map((step) => step.summary));
  return {
    room,
    segments,
    transitions,
    steps,
    ...versionInfo(),
    crossFloor: true,
    crossZone:
      new Set(
        path
          .map((n) => n.zone)
          .filter((z) => ["west", "east"].includes(z))
          .concat(room.zone),
      ).size > 1,
  };
}
