import { galleryPosts } from "../data/floors/atrium.js";
import { building as ground, facilities as fixtures } from "../data/floors/floor1.js";
import { curvedStairSections, roomParts } from "./floorGeometry.js";

// Same relative coordinates as the evacuation plan. The entrance wall and
// landing height are estimated from IMG_1755, 00:13 and 00:42.
export const collegeWall = { x: -13.95, z: 13.6, width: 4.4, depth: 0.44 };
export const stepTop = 0.32;
// The entrance hall is taller than a typical office storey.
export const entranceRise = 4.2;
export const vases = [21.6, 23.8];
const walkRadius = 0.31;

// The largest displacement of either edge is the centre shift plus half
// the change in span. Ignore floating-point rounding in published plans.
function sameBounds(a, b, margin = 0) {
  return (
    Math.abs(a.x - b.x) + Math.abs(a.width - b.width) / 2 <= margin + 1e-6 &&
    Math.abs(a.z - b.z) + Math.abs(a.depth - b.depth) / 2 <= margin + 1e-6
  );
}

function sameFixture(f, ref) {
  if (f?.kind !== ref.kind || f.axis !== ref.axis || !sameBounds(f, ref)) return false;
  if (!ref.curve) return true;
  return (
    f.landing === ref.landing &&
    f.treadWidth === ref.treadWidth &&
    f.curve?.length === ref.curve.length &&
    ref.curve.every((p, i) => p.x === f.curve[i]?.x && p.z === f.curve[i]?.z)
  );
}

export function isCollegeHall(building, facilities) {
  if (building.id !== ground.id) return false;
  const stair = facilities?.find((f) => f.id === "hall-stair");
  if (!stair?.curve?.length) return false;
  if (!building.customLayout) return true;

  // A slab edit sets customLayout for all of 1F. Keep the fixed lobby and
  // shafts aligned, but allow corridor trims within the walker's clearance.
  // Use the published slabs for collision even when the model still fits.
  const slabs = building.corridors;
  return (
    slabs.length === ground.corridors.length &&
    ground.corridors.every((ref) =>
      slabs.some((s) =>
        ref.id === "entrance-hall"
          ? s.id === ref.id && sameBounds(s, ref)
          : sameBounds(s, ref, walkRadius),
      ),
    ) &&
    facilities.length === fixtures.length &&
    fixtures.every((ref) =>
      sameFixture(
        facilities.find((f) => f.id === ref.id),
        ref,
      ),
    )
  );
}

// The upper turn passes behind the flared display. Keep the footprint and
// rendered treads together so a walker can pass beside the handrail.
export function entranceFlight(facility) {
  const treadWidth = 2.54;
  const bend = { x: -16.35, z: 11.5 };
  const first = curvedStairSections(
    {
      treadWidth,
      curve: [facility.curve[0], { x: -19.3, z: 15.65 }, { x: -19.55, z: 12.1 }, bend],
    },
    18,
  );
  // Continue around the back of the college display. The final section
  // meets the opening in the 2F balustrade perpendicular to the gallery.
  const last = curvedStairSections(
    {
      treadWidth,
      curve: [bend, { x: -14.35, z: 11.125 }, { x: -11, z: 11.2 }, { x: -11, z: 9 }],
    },
    9,
  );
  return first.concat(last.slice(1));
}

export function groundHeight(z) {
  const t = Math.max(0, Math.min(1, (10.35 - z) / 1.1));
  return stepTop * t * t * (3 - 2 * t);
}

// Bend only the drawn path. Navigation nodes and turn confirmations retain
// their original identities even when a published map is loaded from cache.
const aroundDisplay = [
  { x: -11.15, z: 16.05 },
  { x: -10.24, z: 15.2 },
  { x: -9.96, z: 14.2 },
  { x: -9.96, z: 12.25 },
];
const towardsLobby = [...aroundDisplay, { x: -10.35, z: 11.28 }, { x: -12.68, z: 8.95 }];
export function routeTrace(nodes = []) {
  const indices = nodes.map((_, i) => i);
  const south = nodes.findIndex(
    (n) => n.id === "hall-south" && n.x === -13 && n.z === 17,
  );
  const east = nodes.findIndex((n) => n.id === "hall-east" && n.x === -13 && n.z === 7.5);
  if (south < 0 || east < 0 || Math.abs(south - east) !== 1)
    return { points: nodes, indices };

  // Eastbound visitors can turn directly after the steps. Going back to
  // the centre of the hall first would force a sharp U-turn on camera.
  const direction = east - south;
  const direct = nodes[east + direction]?.zone === "east";
  const points = nodes.slice();
  const bend = direct ? aroundDisplay : towardsLobby;
  if (direct) points[east] = { ...nodes[east], x: aroundDisplay.at(-1).x };
  const insertAt = Math.max(south, east);
  points.splice(insertAt, 0, ...(direction === 1 ? bend : bend.slice().reverse()));
  for (let i = insertAt; i < indices.length; i++) indices[i] += bend.length;
  return { points, indices };
}

function covers(box, x, z, margin = 0) {
  return (
    Math.abs(x - box.x) <= box.width / 2 + margin &&
    Math.abs(z - box.z) <= box.depth / 2 + margin
  );
}

// Use the same thresholds on the plan, cutaway and walkable floor. Only bridge
// short gaps left by a trim of the surveyed lobby. Never extend through a wall.
export function passageSlabs({ building, facilities, rooms }) {
  const slabs = building.corridors || [];
  if (!building.customLayout || !isCollegeHall(building, facilities)) return slabs;
  const result = slabs.slice();
  for (const { doorX: x, doorZ: z, doorSide } of rooms) {
    if (
      slabs.some((c) => covers(c, x, z, 1e-6)) ||
      !ground.corridors.some((c) => covers(c, x, z, 1e-6))
    )
      continue;
    const horizontal = doorSide === "north" || doorSide === "south";
    const sign = doorSide === "south" || doorSide === "east" ? 1 : -1;
    // The landing must be on the corridor side of this door and span its centre.
    const gap = Math.min(
      ...slabs.map((slab) => {
        const offset = horizontal ? slab.x - x : slab.z - z;
        const span = horizontal ? slab.width : slab.depth;
        if (Math.abs(offset) + 0.5 > span / 2) return Infinity;
        const distance = sign * (horizontal ? slab.z - z : slab.x - x);
        const clear = distance - (horizontal ? slab.depth : slab.width) / 2;
        return clear > 0 ? clear : Infinity;
      }),
    );
    if (gap > walkRadius) continue;
    result.push({
      x: horizontal ? x : x + (sign * gap) / 2,
      z: horizontal ? z + (sign * gap) / 2 : z,
      width: horizontal ? 1 : gap,
      depth: horizontal ? gap : 1,
    });
  }
  return result;
}

export function createWalkSpace({ building, facilities, rooms }) {
  const floor = passageSlabs({ building, facilities, rooms }).slice();
  const blocks = [
    ...rooms.flatMap(roomParts),
    ...(building.furniture || []),
    ...(building.blockedDoors || []).map((d) => ({
      ...d,
      width: d.orientation === "vertical" ? 0.18 : d.length,
      depth: d.orientation === "vertical" ? d.length : 0.18,
    })),
  ];
  const hall = isCollegeHall(building, facilities);
  if (hall) {
    // The end exit nodes sit exactly on the old floor slab edge.
    floor.push(
      { x: -68, z: -8, width: 1.3, depth: 3.4 },
      { x: 59, z: 7.5, width: 1.3, depth: 3.4 },
      { x: -8, z: 0, width: 1, depth: 8 },
    );
    blocks.push(
      { ...collegeWall, width: 5.1, depth: 1.05 },
      ...vases.map((z) => ({ x: -20.48, z, width: 0.7, depth: 0.76 })),
      { x: -19.55, z: 9.65, width: 3.1, depth: 1.3 },
      { x: 56.5, z: 4.6, width: 5, depth: 2.4 },
    );
  }
  const gallery = building.id === "shuangli-2f" && !building.customLayout;
  if (gallery) {
    blocks.push(...galleryPosts);
    for (const t of building.furniture || [])
      if (t.kind === "table") blocks.push({ ...t, width: 1.94, depth: 0.62 });
  }
  for (const f of facilities) {
    // The two-storey opening is already excluded from the walkable gallery.
    if (gallery && f.id === "hall-stair") continue;
    if (f.kind !== "curved-stairs") {
      blocks.push(f);
      continue;
    }
    const sections =
      hall && f.id === "hall-stair"
        ? entranceFlight(f).filter(
            (_, i, steps) => (i * entranceRise) / (steps.length - 1) < 2.55,
          )
        : curvedStairSections(f);
    let last;
    for (const { left, right } of sections) {
      const corners = [left, right, ...(last || [])];
      const xs = corners.map((p) => p.x),
        zs = corners.map((p) => p.z);
      const x1 = Math.min(...xs),
        x2 = Math.max(...xs),
        z1 = Math.min(...zs),
        z2 = Math.max(...zs);
      blocks.push({
        x: (x1 + x2) / 2,
        z: (z1 + z2) / 2,
        width: x2 - x1 + 0.13,
        depth: z2 - z1 + 0.13,
      });
      last = [left, right];
    }
  }
  const radius = walkRadius;
  const onFloor = (x, z) => floor.some((c) => covers(c, x, z));
  function canStand(x, z) {
    return (
      onFloor(x - radius, z - radius) &&
      onFloor(x + radius, z - radius) &&
      onFloor(x - radius, z + radius) &&
      onFloor(x + radius, z + radius) &&
      !blocks.some((b) => covers(b, x, z, radius))
    );
  }
  // Test both axes separately so a diagonal push slides along a wall.
  function move(pose, yaw, sideways, forward, distance) {
    const scale = distance / Math.max(1, Math.hypot(sideways, forward));
    const steps = Math.max(1, Math.ceil(distance / 0.14));
    const dx = ((Math.sin(yaw) * forward + Math.cos(yaw) * sideways) * scale) / steps;
    const dz = ((-Math.cos(yaw) * forward + Math.sin(yaw) * sideways) * scale) / steps;
    for (let i = 0; i < steps; i++) {
      if (canStand(pose.x + dx, pose.z)) pose.x += dx;
      if (canStand(pose.x, pose.z + dz)) pose.z += dz;
    }
    return pose;
  }
  return { canStand, move };
}
