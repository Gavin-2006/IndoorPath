export function edgeKey(f, a, b) {
  const [x, y] = [a, b].sort();
  return "edge:" + f + ":" + x.length + ":" + x + y;
}
