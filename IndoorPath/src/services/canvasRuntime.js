// The WeChat adapter defines non-configurable properties on each canvas.
// Its runtime must be reused when rebuilding a scene on that same native node.
const runtimes = new WeakMap();

export function getCanvasRuntime(canvas, create) {
  if (!runtimes.has(canvas)) runtimes.set(canvas, create(canvas));
  return runtimes.get(canvas);
}
