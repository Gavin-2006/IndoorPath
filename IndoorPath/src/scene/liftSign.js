// Facing the west doors, the viewer's right is +z. Use the existing mesh
// primitives so the letters are also visible on the mini program canvas.
export function liftSign({ box, rod }, x, z, lift) {
  if (!lift) return;
  const closed = lift.liftClosed;
  const ink = closed ? 0xb33121 : 0x23514b;
  box(x, 2.48, z, 0.024, 0.46, 0.46, ink);
  const line = (a, b, c, d) =>
    rod([x - 0.02, 2.48 + b, z + a], [x - 0.02, 2.48 + d, z + c], 0.022, 0xfff8e9);
  if (lift.id === "lift-a") {
    line(-0.113, -0.14, 0, 0.14);
    line(0, 0.14, 0.113, -0.14);
    line(-0.08, -0.04, 0.08, -0.04);
  } else {
    line(-0.09, -0.14, -0.09, 0.14);
    for (const y of [0, 0.14]) {
      line(-0.09, y, 0.055, y);
      line(0.055, y, 0.105, y - 0.04);
      line(0.105, y - 0.04, 0.105, y - 0.1);
      line(0.105, y - 0.1, 0.055, y - 0.14);
      line(0.055, y - 0.14, -0.09, y - 0.14);
    }
  }
  if (closed) {
    box(x, 1.61, z, 0.03, 0.37, 1.91, ink);
    box(x - 0.02, 1.61, z, 0.014, 0.074, 0.43, 0xfff8e9);
  }
}
