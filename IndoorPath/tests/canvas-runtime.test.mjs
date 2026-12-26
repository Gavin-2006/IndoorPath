import test from "node:test";
import assert from "node:assert/strict";
import adapter from "threejs-miniprogram";
import { getCanvasRuntime } from "../src/services/canvasRuntime.js";
import { createBuildingScene } from "../src/scene/createBuildingScene.js";
import { getFloor } from "../src/data/building.js";

class NativeCanvas {
  width = 390;
  height = 700;
  createImage() {
    return {};
  }
}
class Renderer {
  setPixelRatio() {}
  setSize() {}
  setClearColor() {}
  render(scene, camera) {
    scene.updateMatrixWorld(true);
    camera.updateMatrixWorld(true);
  }
  dispose() {}
}

test("actual WeChat adapter is initialized once per canvas while scenes rebuild and retry", () => {
  const canvas = new NativeCanvas();
  let calls = 0;
  const create = (node) => {
    calls++;
    return adapter.createScopedThreejs(node);
  };
  const runtime = getCanvasRuntime(canvas, create);
  assert.throws(() => adapter.createScopedThreejs(canvas), /redefine property/);
  for (const floor of [1, 2, 1, 2]) {
    const reused = getCanvasRuntime(canvas, create);
    assert.equal(reused, runtime);
    let labels = [];
    const scene = createBuildingScene(
      { ...reused, WebGLRenderer: Renderer },
      canvas,
      390,
      220,
      2,
      {
        floorData: getFloor(floor),
        labels: (value) => {
          labels = value;
        },
      },
    );
    assert.ok(labels.some((l) => l.text === (floor === 1 ? "东6102" : "东6214")));
    scene.dispose();
  }
  assert.equal(calls, 1);
  assert.notEqual(getCanvasRuntime(new NativeCanvas(), create), runtime);
  assert.equal(calls, 2);
});

test("failed runtime creation can be retried", () => {
  const canvas = new NativeCanvas(),
    runtime = {};
  assert.throws(() =>
    getCanvasRuntime(canvas, () => {
      throw new Error("context unavailable");
    }),
  );
  assert.equal(
    getCanvasRuntime(canvas, () => runtime),
    runtime,
  );
});
