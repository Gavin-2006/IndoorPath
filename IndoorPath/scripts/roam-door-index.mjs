import { writeFileSync } from "node:fs";
import { levels, roamFloor } from "../src/services/roamFloors.js";
// The service validates updates against the exact set of modelled doors.
const keys = levels.flatMap((n) =>
  roamFloor(n).rooms.map((r) => n + "/" + r.id + " " + (r.primary || "-")),
);
writeFileSync(
  new URL("../../IndoorPath-bac/src/main/resources/roam-doors.txt", import.meta.url),
  keys.join("\n") + "\n",
);
