import { separateLifts } from "./liftCars.js";
import { bindCatalog } from "./catalogSnapshot.js";

function link(id, name, kind, weight, nodeId, first, last) {
  return {
    id,
    name,
    kind,
    weight,
    stops: Array.from({ length: last - first + 1 }, (_, i) => ({
      floor: first + i,
      nodeId,
    })),
  };
}
// Weights are relative costs. A shared node name alone never creates a link.
const bundledConnections = [
  link("west-stairs", "西端楼梯", "stairs", 18, "west-stair-start", 1, 5),
  link("hall-stairs", "门厅弧形楼梯", "stairs", 18, "hall-stair-start", 1, 2),
  link("central-lifts", "中央电梯", "lift", 24, "lift-start", 1, 8),
  link("central-stairs", "中部楼梯", "stairs", 18, "central-stair-start", 2, 8),
];
export let floorConnections;
bindCatalog((catalog) => {
  floorConnections = catalog?.connections ?? separateLifts(bundledConnections);
});
