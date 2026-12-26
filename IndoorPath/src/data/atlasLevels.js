import { bindCatalog } from "./catalogSnapshot.js";
import { floors, totalFloors } from "./building.js";

// Unsurveyed levels are a visual layer only. They never join the room catalog,
// saved places, location candidates or the route graph.
function studyLevel(floor) {
  const rooms = [];
  const row = (zone, from, to, z, count, even) => {
    const width = (to - from) / count;
    for (let i = 0; i < count; i++) {
      const x = from + (i + 0.5) * width;
      const code =
        (zone === "west" ? "西" : "东") +
        "6" +
        floor +
        String(i * 2 + (even ? 2 : 1)).padStart(2, "0");
      rooms.push({
        code,
        id: code,
        zone,
        x,
        z,
        width,
        depth: 8.8,
        doorX: x,
        doorZ: z + (even ? -4.4 : 4.4),
        floor,
      });
    }
  };
  row("west", -69, -8, -14, 5 + (floor % 3), false);
  row("west", -62, -16, -1, 4 + ((floor + 1) % 3), true);
  row("east", 4, 62, 0, 3 + ((floor + 1) % 4), false);
  row("east", 2, 69, 14, 3 + (floor % 3), true);
  const facilities = [
    [-65.5, -1, 6, 8.8],
    [-3.5, -14, 6.5, 8.8],
    [-15, 19, 14, 8],
    [66, 0, 6, 8.8],
  ].map(([x, z, width, depth], i) => ({
    kind: i === 1 ? "lift" : "stairs",
    x,
    z,
    width,
    depth,
  }));
  return { building: { floor }, rooms, facilities, illustrative: true };
}
export let atlasLevels, studyFloors, studyRange;
bindCatalog(() => {
  atlasLevels = Array.from(
    { length: totalFloors },
    (_, index) =>
      floors.find((level) => level.building.floor === index + 1) ?? studyLevel(index + 1),
  );
  studyFloors = atlasLevels
    .filter((level) => level.illustrative)
    .map((level) => level.building.floor);
  studyRange = studyFloors.some((n, i) => n !== studyFloors[0] + i)
    ? studyFloors.join("、") + "F"
    : studyFloors.length
      ? studyFloors[0] +
        (studyFloors.length > 1 ? "–" + studyFloors[studyFloors.length - 1] : "") +
        "F"
      : "";
});
export function floorStack(width, height, wing) {
  const step = wing
    ? height * 0.5
    : Math.max(1, Math.round(Math.min(width * 0.355, height * 0.43)));
  const count = wing ? 2 : Math.min(totalFloors, Math.max(1, Math.round(height / step)));
  return {
    step,
    count,
    limit: Math.max(0, totalFloors - count),
    baseline: wing ? height * 0.75 : (height + (count - 1) * step) / 2 + 3,
  };
}
