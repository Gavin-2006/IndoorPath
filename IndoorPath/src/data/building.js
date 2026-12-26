// Floor catalog; named 1F exports remain compatible with existing callers.
import { upperFloor } from "./floors/survey.js";
import * as one from "./floors/floor1.js";
import * as two from "./floors/floor2.js";
import { bindCatalog } from "./catalogSnapshot.js";
import { isDestination } from "./navigationRestrictions.js";
const floor1 = {
  ...one,
  // Keep the original entrance survey as the reference for the fixed hall mesh.
  // The offline map and collision surfaces use the published corridor trim.
  building: {
    ...one.building,
    customLayout: true,
    corridors: one.building.corridors.map((slab, i) => ({
      ...slab,
      id: slab.id ?? "slab-" + i,
      ...(i === 0 ? { name: "走廊", z: -8.1, depth: 3.2 } : {}),
    })),
    furniture: [
      {
        id: "bin-3445822304-3592711118-66038283",
        kind: "bin",
        name: "垃圾桶",
        facing: "south",
        x: -18.90625,
        z: 2.475,
        width: 1.8125,
        depth: 1.55,
      },
    ],
  },
  defaultRoomId: "西6102",
  defaultStartId: "main-entry",
};
const bundled = [floor1, two, ...[3, 4, 5, 6, 7, 8].map(upperFloor)];
export let totalFloors,
  floors,
  floorOptions,
  allRooms,
  destinationRooms,
  roomsByKey,
  zones,
  openFloorNames,
  buildingLabel;
export let building,
  facilities,
  nodes,
  edges,
  rooms,
  startPoints,
  numberedRooms,
  accessPoints;
bindCatalog((catalog) => {
  totalFloors = catalog?.manifest.levels.length ?? 8;
  floors = catalog?.floors ?? bundled;
  ({
    building,
    facilities,
    nodes,
    edges,
    rooms,
    startPoints,
    numberedRooms,
    accessPoints,
  } = floors[0]);
  floorOptions = floors.map(({ building: level }) => ({
    floor: level.floor,
    label: level.floorLabel,
    name: ("一二三四五六七八九十"[level.floor - 1] ?? level.floor) + "楼",
  }));
  allRooms = floors.flatMap((f) => f.rooms);
  destinationRooms = allRooms.filter(isDestination);
  roomsByKey = new Map(destinationRooms.map((r) => [r.floor + ":" + r.id, r]));
  openFloorNames = floorOptions.map((o) => o.name).join("、");
  buildingLabel = building.name + " · " + openFloorNames;
  zones = Array.from(
    new Map(allRooms.map((r) => [r.zone, r.zoneName])),
    ([id, text]) => ({ id, text }),
  );
});
export function getFloor(number = 1) {
  return floors.find((f) => f.building.floor === Number(number)) || floors[0];
}

export function destinationFor(data, id) {
  const room = data.rooms.find((r) => r.id === id);
  if (room || id !== "@main-entry") return isDestination(room) ? room : undefined;
  const p = data.startPoints.find((n) => n.id === "main-entry");
  if (!p) return;
  return {
    ...p,
    id,
    code: "主入口",
    name: "主入口",
    zoneName: "入口",
    floor: data.building.floor,
    anchor: p.id,
    doorX: p.x,
    doorZ: p.z,
    isEntrance: true,
    width: 1,
    depth: 1,
  };
}
