import { floors, totalFloors } from "../../src/data/building.js";

// The viewer may have more floors than the searchable directory. Keep the
// illustrative geometry local to the viewer, with no nodes or route anchors.
function example(n) {
  const rooms = [];
  function row(zone, left, right, z, count, even) {
    const width = (right - left) / count;
    for (let i = 0; i < count; i++) {
      const x = left + (i + 0.5) * width;
      const num = String(2 * i + (even ? 2 : 1)).padStart(2, "0");
      const code = (zone === "west" ? "西" : "东") + "6" + n + num;
      rooms.push({
        floor: n,
        zone,
        code,
        id: code,
        example: true,
        x,
        z,
        width,
        depth: 8.8,
        doorX: x,
        doorZ: z + (even ? -4.4 : 4.4),
      });
    }
  }
  row("west", -69, -8, -14, 5 + (n % 3), false);
  row("west", -62, -16, -1, 4 + ((n + 1) % 3), true);
  row("east", 4, 62, 0, 3 + ((n + 1) % 4), false);
  row("east", 2, 69, 14, 3 + (n % 3), true);
  const facilities = [
    { x: -65.5, z: -1, width: 6, depth: 8.8, kind: "stairs" },
    { x: -3.5, z: -14, width: 6.5, depth: 8.8, kind: "lift" },
    { x: -15, z: 19, width: 14, depth: 8, kind: "stairs" },
    { x: 66, z: 0, width: 6, depth: 8.8, kind: "stairs" },
  ];
  return { building: { floor: n }, rooms, facilities, example: true };
}

export const displayFloors = Array.from(
  { length: totalFloors },
  (_, i) => floors.find((f) => f.building.floor === i + 1) || example(i + 1),
);

// Measure in screen pixels. Only the scroll limit depends on the number of
// floors. Turning the model or adding more levels never compresses the stack.
export function stackLayout(w, h, wing, count = totalFloors) {
  const step = wing
    ? h * (wing === "west" ? 0.52 : 0.454)
    : Math.max(1, Math.round(Math.min(w * 0.355, h * 0.43)));
  const rows = wing ? 2 : Math.max(1, Math.round(h / step));
  const bottom = wing
    ? h * (wing === "west" ? 0.86 : 0.816)
    : (h + (rows - 1) * step) / 2 + 3;
  return { step, bottom, rows, limit: Math.max(0, count - rows) };
}
