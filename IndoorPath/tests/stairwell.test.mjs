import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { createCollegeInterior } from "../src/scene/collegeInterior.js";
import { journey } from "../src/scene/verticalPassage.js";
import { roamFloor } from "../src/services/roamFloors.js";
import { rise } from "../src/scene/stairwell.js";

// Intersect the actual triangles. Testing only the route or its collision
// rectangles missed the wall that ran through the 2F flight at z=1.7.
function geometry(data) {
  let mesh;
  const interior = createCollegeInterior(T, {}, data, () => {});
  interior.render(
    {
      render(scene) {
        mesh = scene.children.filter((c) => c.geometry.attributes.position.count > 0);
        scene.updateMatrixWorld(true);
      },
    },
    new T.PerspectiveCamera(),
  );
  const ray = new T.Raycaster();
  return {
    dispose: interior.dispose,
    cast(x, y, z, dx, dy, dz, far) {
      ray.set(new T.Vector3(x, y, z), new T.Vector3(dx, dy, dz).normalize());
      ray.far = far;
      return ray.intersectObjects(mesh)[0];
    },
  };
}
const transfer = (trip) =>
  geometry({ passage: trip, rooms: [], building: {}, facilities: [] });

test("二楼中庭的墙和楼板不得切入上行梯段，楼梯下右侧保持敞开", () => {
  const lobby = geometry(roamFloor(2));
  const moving = transfer(journey("central", 2, 3));
  try {
    for (const g of [lobby, moving]) {
      for (let i = 0; i < 12; i++) {
        const x = -8 - (i + 0.5) * 0.36;
        const y = 0.32 + (rise * (i + 1)) / 24;
        for (const h of [0.12, 0.86, 1.69]) {
          assert.ok(
            !g.cast(x, y + h, 0.27, 0, 0, 1, 2.07),
            "2F 左侧墙横穿第" + (i + 1) + "级",
          );
        }
      }
      assert.ok(!g.cast(-6.8, 1.61, -1.1, -1, 0, 0, 2.8));
      const wall = g.cast(-12.33, 3.3, 1.26, -1, 0, 0, 3);
      assert.ok(wall && wall.point.x < -14.42);
      assert.equal(wall.object.geometry.attributes.tone.getW(wall.face.a), 0);
    }
  } finally {
    lobby.dispose();
    moving.dispose();
  }
});

test("中部及西区楼梯每级都有落脚面，转身、升降沿途没有横墙或低楼板", () => {
  for (const [id, first, last] of [
    ["central", 2, 8],
    ["west", 1, 5],
  ]) {
    for (let n = first; n < last; n++) {
      const up = journey(id, n, n + 1, {}, 1, null, true);
      const down = journey(id, n + 1, n, {}, 1, null, true);
      const g = transfer(up);
      try {
        for (const t of [up, down]) {
          let prev;
          for (let i = 0; i <= 92; i++) {
            const a = t.sample(i / 92);
            const tag = id + " " + t.from + "→" + t.to + " #" + i;
            const floor = g.cast(a.x, a.eye, a.z, 0, -1, 0, 2.01);
            assert.ok(floor && floor.distance > 1.59, tag + " 落脚 " + floor?.distance);
            assert.ok(!g.cast(a.x, a.eye, a.z, 0, 1, 0, 0.24), tag + " 头顶");
            if (prev) {
              const dx = a.x - prev.x,
                dy = a.eye - prev.eye,
                dz = a.z - prev.z;
              assert.ok(
                !g.cast(
                  prev.x,
                  prev.eye,
                  prev.z,
                  dx,
                  dy,
                  dz,
                  Math.hypot(dx, dy, dz) + 0.13,
                ),
                tag + " 视线",
              );
            }
            prev = a;
          }
        }
      } finally {
        g.dispose();
      }
    }
  }
});

test("门厅弧梯两端对齐，上行和下行都能从挑空处看到两层，无横墙、悬空或低顶", async () => {
  const { entranceRise, stepTop } = await import("../src/services/walkSpace.js");
  const curve = roamFloor(1).facilities.find((f) => f.id === "hall-stair");
  const up = journey("hall", 1, 2, {}, 1, curve),
    down = journey("hall", 2, 1, {}, 1, curve);
  for (const trip of [up, down]) {
    const end = trip.sample(1);
    assert.ok(Math.hypot(end.x - trip.arrival.x, end.z - trip.arrival.z) < 1e-5);
    assert.ok(Math.abs(end.yaw - trip.arrival.yaw) < 1e-5);
  }
  for (const n of [1, 2, 0]) {
    const g = n ? geometry(roamFloor(n)) : transfer(up);
    const offset = n === 2 ? stepTop - entranceRise : 0;
    try {
      for (let i = 0; i <= 72; i++) {
        const a = up.sample(i / 72),
          b = down.sample(1 - i / 72);
        assert.ok(Math.hypot(a.x - b.x, a.z - b.z, a.eye - b.eye) < 1e-6);
        const y = a.eye + offset;
        const floor = g.cast(a.x, y, a.z, 0, -1, 0, 1.9);
        assert.ok(
          floor && floor.distance > 1.57,
          n + "/" + i + " 台阶离眼高 " + floor?.distance,
        );
        assert.ok(!g.cast(a.x, y, a.z, 0, 1, 0, 0.28), n + "/" + i + " 低顶");
        for (const h of [0, 1.17])
          for (const [dx, dz] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ])
            assert.ok(!g.cast(a.x, y - h, a.z, dx, 0, dz, 0.29), n + "/" + i + " 横墙");
      }
      const a = up.sample(0.54);
      // Upstairs and downstairs remain in the same scene at the reported 54%.
      assert.ok(!g.cast(a.x, a.eye + offset, a.z, 0, 1, 0, 2.7), "楼梯上方被封住");
      const roof = g.cast(-19.15, offset + 2.9, 13.85, 0, 1, 0, 7);
      assert.ok(roof && roof.point.y > offset + 7.7, "缺少贯通两层的中庭");
      const ground = g.cast(-19.15, offset + 6, 14.15, 0, -1, 0, 7);
      assert.ok(ground && ground.point.y < offset + 1.67, "二楼回看不到下段楼梯");
      const door = g.cast(-13, offset + 1.58, 22, 0, 0, 1, 5.2);
      assert.ok(door && door.point.z > 26.6, "主入口玻璃门未绘制");
      const gallery = g.cast(-15, offset + 6.2, 7.65, 0, -1, 0, 3);
      assert.ok(
        gallery && Math.abs(gallery.point.y - offset - entranceRise) < 0.001,
        "二楼平台缺失",
      );
    } finally {
      g.dispose();
    }
  }
});
