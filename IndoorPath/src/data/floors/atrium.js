// IMG_2174 04:24–04:38. Coordinates estimated from the columns, doorways
// and handrail. Keep the recess over the low end of the curved flight.
export const gallery = {
  left: -23.65,
  right: -4.2,
  end: 16.75,
  innerLeft: -21,
  innerRight: -8,
  edge: 9,
  back: 13.45,
  notchX: -17.36,
  notchZ: 14.65,
  studyWall: 4.8,
  studyEnd: -12.85,
};
const g = gallery;
export const galleryAxis = (g.innerRight + g.right) / 2;
export const windowAxis = (g.left + g.innerLeft) / 2;
export const galleryZ = (g.notchZ + g.end) / 2;
export const tableLine = 5.8;
export const aisle = 7.8;
export function footprint(id, x1, z1, x2, z2) {
  return { id, x: (x1 + x2) / 2, z: (z1 + z2) / 2, width: x2 - x1, depth: z2 - z1 };
}
export const gallerySlabs = [
  footprint("gallery-east", g.innerRight, 9.2, g.right, g.end),
  footprint("gallery-window", g.left, g.studyWall, g.innerLeft, g.end),
  footprint("gallery-report", g.innerLeft, g.notchZ, g.innerRight, g.end),
  footprint("gallery-beam", g.notchX, g.back, g.innerRight, g.notchZ),
  footprint("central-platform", g.innerLeft, g.studyWall, g.innerRight, g.edge),
  footprint("gallery-stair", g.studyEnd, 2.58, g.innerRight, g.studyWall),
];
export const galleryPosts = [
  [-12.62, 8.91],
  [g.innerLeft, g.edge],
  [g.innerLeft, g.notchZ],
  [-13.95, g.back],
].map(([x, z], i) => ({
  id: "gallery-pier-" + i,
  kind: "pier",
  x,
  z,
  width: 0.53,
  depth: 0.55,
}));
