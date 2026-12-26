import test from "node:test";
import assert from "node:assert/strict";
import { floorAxes } from "../admin/mapViewport.js";

test("平面图和立体预览旋转后，屏幕位移仍能还原到楼层坐标", () => {
  for (const oblique of [true, false]) {
    for (const angle of [0, 45, 90, 133.7, -45, -90, 179.9, -180]) {
      const axes = floorAxes(angle, oblique);
      const [x, y] = axes.project(-55.52, -8);
      const back = axes.inverse(x, y);
      assert.ok(Math.abs(back.x + 55.52) < 1e-9 && Math.abs(back.z + 8) < 1e-9);
      const top = axes.project(-55.52, -8, 3.75);
      assert.deepEqual(top, [x, y - 3.75]);
    }
  }
  const right = floorAxes(90).inverse(1, 0);
  assert.ok(Math.abs(right.x) < 1e-9 && right.z === -1);
});
