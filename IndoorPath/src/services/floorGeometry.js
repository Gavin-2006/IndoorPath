// Rectangular floor pieces also support inset rooms, such as the 2F east toilets.
export const roomParts = (room) => room.parts || [room];
export function containsRoom(room, x, z, inset = 0) {
  return roomParts(room).some(
    (p) =>
      Math.abs(x - p.x) <= p.width / 2 - inset &&
      Math.abs(z - p.z) <= p.depth / 2 - inset,
  );
}
export function roomOutline(room) {
  return (
    room.outline || [
      { x: room.x - room.width / 2, z: room.z - room.depth / 2 },
      { x: room.x + room.width / 2, z: room.z - room.depth / 2 },
      { x: room.x + room.width / 2, z: room.z + room.depth / 2 },
      { x: room.x - room.width / 2, z: room.z + room.depth / 2 },
    ]
  );
}

// The stair treads and hit area use the same cross sections.
export function curvedStairSections({ curve, treadWidth }, treadCount = 15) {
  const [start, firstControl, secondControl, end] = curve;
  return Array.from({ length: treadCount + 1 }, (_, index) => {
    const t = index / treadCount;
    const u = 1 - t;
    const x =
      u ** 3 * start.x +
      3 * u ** 2 * t * firstControl.x +
      3 * u * t ** 2 * secondControl.x +
      t ** 3 * end.x;
    const z =
      u ** 3 * start.z +
      3 * u ** 2 * t * firstControl.z +
      3 * u * t ** 2 * secondControl.z +
      t ** 3 * end.z;
    const dx =
      u ** 2 * (firstControl.x - start.x) +
      2 * u * t * (secondControl.x - firstControl.x) +
      t ** 2 * (end.x - secondControl.x);
    const dz =
      u ** 2 * (firstControl.z - start.z) +
      2 * u * t * (secondControl.z - firstControl.z) +
      t ** 2 * (end.z - secondControl.z);
    const halfWidth = treadWidth / (2 * Math.max(1e-9, Math.hypot(dx, dz)));
    return {
      left: { x: x + dz * halfWidth, z: z - dx * halfWidth },
      right: { x: x - dz * halfWidth, z: z + dx * halfWidth },
    };
  });
}

export function curvedStairOutline(sections) {
  return [
    ...sections.map((section) => section.left),
    ...sections.map((section) => section.right).reverse(),
  ];
}
