export const roomHeight = 3.5;
export const selectedHeight = 5.15;

// Both wings run along x. Work out which doors are next to one another
// before projecting them, so rotation and label collisions cannot skip a door.
const south = (r) => r.z >= r.doorZ;
const along = (r) => r.labelX ?? r.x;
export function detailRooms(rooms, selected) {
  const wing = rooms.filter(
    (r) => (!selected.zone || r.zone === selected.zone) && r.id !== selected.id,
  );
  const near = (a, b) =>
    Math.abs(along(a) - along(selected)) - Math.abs(along(b) - along(selected));
  const same = wing.filter((r) => south(r) === south(selected));
  const opposite = wing.filter((r) => south(r) !== south(selected)).sort(near);
  const before = same.filter((r) => along(r) < along(selected)).sort(near);
  const after = same.filter((r) => along(r) >= along(selected)).sort(near);
  const group = [selected];
  for (const row of [before, after]) if (row.length) group.push(row.shift());
  // Only extend a run at its ends. At the end of a corridor the remaining
  // doors on the same side and the ones across the hall fill the spare slots.
  group.push(...opposite.splice(0, 2));
  const distance = (r) => Math.hypot(along(r) - along(selected), r.z - selected.z);
  const hasNumber = (r) => !r.id.startsWith("wc-");
  while (group.length < 6) {
    const available = [before, after, opposite].filter((row) => row.length);
    if (!available.length) break;
    available.sort(
      ([a], [b]) =>
        Number(hasNumber(b)) - Number(hasNumber(a)) || distance(a) - distance(b),
    );
    group.push(available[0].shift());
  }
  return group;
}

// Fit the whole run, including the end doors, with room above for labels.
export function detailView(group, width, height, angle, pitch, zoom = 1) {
  const c = Math.cos(angle),
    s = Math.sin(angle);
  const across = group.map((r) => along(r) * c - (r.labelZ ?? r.z) * s);
  const down = group.map((r) => along(r) * s + (r.labelZ ?? r.z) * c);
  const span = (xs) => Math.max(...xs) - Math.min(...xs);
  const mid = (xs) => (Math.max(...xs) + Math.min(...xs)) / 2;
  const scale = Math.min(
    Math.max(80, width - 120) / Math.max(16, span(across)),
    Math.max(65, height - 94) / Math.max(19, span(down) * Math.sin(pitch)),
    14.5,
  );
  // Zoom around the selected roof pin. A corridor end can be far from the
  // group's centre, so zooming around the viewport would push it off screen.
  const focus = Math.max(0, 1 - 1 / zoom);
  const x = mid(across) * (1 - focus) + across[0] * focus;
  const centre =
    mid(down) - (roomHeight * Math.cos(pitch) + 14 / scale) / Math.sin(pitch);
  const z = centre * (1 - focus) + (down[0] - selectedHeight / Math.tan(pitch)) * focus;
  return { ox: x * c + z * s, oz: z * c - x * s, scale };
}

// Keep the marker on the room. Move only its number when the space above
// it is occupied, preferring a short leader on the outside of the corridor.
export function positionDetailTags(tags, w, h) {
  const placed = [];
  for (const t of tags) {
    const [px, py] = t.anchor;
    const a = t.width / 2,
      b = t.height / 2;
    const fits = (x, y) =>
      x >= a + 4 &&
      x <= w - a - 4 &&
      y >= b + 5 &&
      y <= h - b - 5 &&
      !tags.some(
        ({ anchor: [u, v] }) => Math.abs(x - u) < a + 5 && Math.abs(y - v) < b + 5,
      ) &&
      !placed.some(
        (p) =>
          Math.abs(x - p.x) < a + p.width / 2 + 5 &&
          Math.abs(y - p.y) < b + p.height / 2 + 6,
      );
    const sign = px < w / 2 ? -1 : 1;
    const options = [
      [0, -36],
      [0, -25],
      [sign * (a + 14), 0],
      [sign * (a + 14), -10],
      [0, 31],
      [-sign * (a + 14), 0],
    ];
    let point = options
      .map(([dx, dy]) => [px + dx, py + dy])
      .find(([x, y]) => fits(x, y));
    if (!point) {
      let best = Infinity;
      for (let y = b + 5; y <= h - b - 5; y += 6) {
        for (let x = a + 4; x <= w - a - 4; x += 6) {
          const cost = (x - px) ** 2 + (y - py) ** 2;
          if (cost < best && fits(x, y)) {
            best = cost;
            point = [x, y];
          }
        }
      }
    }
    if (point) [t.x, t.y] = point;
    placed.push(t);
  }
}
