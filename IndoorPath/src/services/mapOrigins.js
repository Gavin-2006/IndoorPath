import { isNavigationDisabled } from "../data/navigationRestrictions.js";
import { transportNode } from "./mapObjects.js";
import { curvedStairOutline, curvedStairSections, roomOutline } from "./floorGeometry.js";

// Hit-test visible landmarks but return corridor-network nodes, never facility centres.
export function originMarkers(data) {
  return data.startPoints.filter((p) => !isNavigationDisabled(p));
}
function facilityOrigin(data, facility) {
  const point = transportNode(data, facility);
  return point && !isNavigationDisabled(point) ? point : null;
}
function insidePolygon(x, y, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i],
      b = polygon[j];
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x)
      inside = !inside;
  }
  return inside;
}
export function pickOriginFacility(data, x, y, project) {
  for (const facility of data.facilities) {
    const point = facilityOrigin(data, facility);
    const outline =
      facility.kind === "curved-stairs"
        ? curvedStairOutline(curvedStairSections(facility))
        : roomOutline(facility);
    if (insidePolygon(x, y, outline.map(project))) return point || { disabled: true };
  }
  return null;
}
export function pickOriginPoint(data, x, y, project, radius = 22) {
  let nearest = null,
    distance = Infinity;
  for (const point of originMarkers(data)) {
    const p = project(point),
      d = Math.hypot(p.x - x, p.y - y);
    // Labels are centred on the node. The whole visible name is tappable,
    // including the leading marker on long entrance names.
    const labelHalfWidth = (point.name.length + 2) * 5;
    const within =
      d <= radius || (Math.abs(p.x - x) <= labelHalfWidth && Math.abs(p.y - y) <= 14);
    if (within && d < distance) {
      nearest = point;
      distance = d;
    }
  }
  return nearest;
}
