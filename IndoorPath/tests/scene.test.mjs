import test from "node:test";
import assert from "node:assert/strict";
import * as ThreeModule from "three";
import { createBuildingScene } from "../src/scene/createBuildingScene.js";
import { routeBetweenFloors, routeToRoom } from "../src/services/routing.js";
import { getFloor } from "../src/data/building.js";
import { getOrigin } from "../src/services/navigationOrigin.js";

// Exercise the real r108 geometry/camera code without pretending to test a GPU.
class RendererHarness {
  static lastScene;
  static lastCamera;
  setPixelRatio() {}
  setSize() {}
  setClearColor() {}
  render(scene, camera) {
    scene.updateMatrixWorld(true);
    camera.updateMatrixWorld(true);
    RendererHarness.lastScene = scene;
    RendererHarness.lastCamera = camera;
  }
  dispose() {}
}

test("collapsed 3D view restores its camera and all doorplates after touring and expanding", () => {
  let labels = [];
  const scene = createBuildingScene(
    { ...ThreeModule, WebGLRenderer: RendererHarness },
    {},
    390,
    220,
    2,
    {
      labels: (value) => {
        labels = value;
      },
    },
  );
  const roomLabels = () =>
    labels.filter((l) => l.text.startsWith("东61") || l.text.startsWith("西61"));
  const checkCompact = () => {
    assert.ok(RendererHarness.lastCamera.position.z > 1, "3D camera must be tilted");
    assert.equal(roomLabels().length, 29);
    for (const l of roomLabels()) {
      assert.ok(Number.isFinite(l.x) && Number.isFinite(l.y));
      assert.ok(
        l.x > -10 && l.x < 400 && l.y > -20 && l.y < 240,
        "Room labels must use compact canvas coordinates",
      );
    }
  };
  try {
    checkCompact();
    scene.setWalkOrigin(getOrigin(getFloor(1), "main-entry"));
    assert.ok(RendererHarness.lastCamera.isPerspectiveCamera);
    scene.setWalkOrigin(null);
    checkCompact();
    scene.resize(390, 700);
    scene.resize(390, 220);
    checkCompact();
    const before = new Map(roomLabels().map((l) => [l.id, l.pin]));
    scene.transformView({ scale: 1.1, rotation: 0.2, dx: 8, dy: 5 });
    assert.ok(
      roomLabels().some(
        (l) => Math.hypot(l.pin.x - before.get(l.id).x, l.pin.y - before.get(l.id).y) > 1,
      ),
    );
  } finally {
    scene.dispose();
  }
});

test("both corridor sides have readable, selectable plates connected to their room meshes", () => {
  for (const number of [1, 2]) {
    const floorData = getFloor(number);
    let labels, picked;
    const scene = createBuildingScene(
      { ...ThreeModule, WebGLRenderer: RendererHarness },
      {},
      356,
      431,
      2,
      { floorData, labels: (value) => (labels = value), select: (id) => (picked = id) },
    );
    try {
      for (const [width, height] of [
        [298, 299],
        [341, 398],
        [356, 431],
        [396, 584],
        [1148, 608],
      ]) {
        scene.resize(width, height);
        scene.reset();
        for (const turn of [0, Math.PI]) {
          if (turn) scene.rotate(turn);
          const plates = labels.filter((l) => l.pin);
          assert.deepEqual(
            plates.map((l) => l.id).sort(),
            floorData.rooms.map((r) => r.id).sort(),
          );
          assert.ok(plates.some((l) => l.segments.length === 3));
          for (const [index, l] of plates.entries()) {
            const context = l.text + " at " + width + "×" + height;
            assert.ok(l.x >= l.w / 2 && l.x + l.w / 2 <= width, context);
            assert.ok(l.y >= l.h / 2 && l.y + l.h / 2 <= height, context);
            for (const other of plates.slice(index + 1)) {
              assert.ok(
                Math.abs(l.x - other.x) >= (l.w + other.w) / 2 ||
                  Math.abs(l.y - other.y) >= (l.h + other.h) / 2,
                context + " overlaps " + other.text,
              );
            }
            // Follow each right-angle leader back from the projected room to its label.
            let { x, y } = l.pin;
            for (const line of [...l.segments].reverse()) {
              assert.ok(line.width === 1 || line.height === 1, context);
              const right = line.x + line.width - 1,
                bottom = line.y + line.height - 1;
              assert.ok(
                Math.min(
                  Math.hypot(x - line.x, y - line.y),
                  Math.hypot(x - right, y - bottom),
                ) < 0.02,
                context,
              );
              x = line.x + right - x;
              y = line.y + bottom - y;
            }
            assert.ok(
              Math.abs(x - l.x) <= l.w / 2 + 0.02 && Math.abs(y - l.y) <= l.h / 2 + 0.02,
              context,
            );
            assert.equal(scene.pick(l.x, l.y), l.id, context);
            assert.equal(picked, l.id);
            assert.equal(scene.pick(l.pin.x, l.pin.y), l.id, context);
          }
        }
      }
    } finally {
      scene.dispose();
    }
  }
});

test("route framing fills the map with the current segment after changing aspect ratio", () => {
  const scene = createBuildingScene(
    { ...ThreeModule, WebGLRenderer: RendererHarness },
    {},
    390,
    560,
    2,
  );
  try {
    const route = routeToRoom("main-entry", "6108");
    scene.setRoute(route);
    for (const [w, h] of [
      [390, 560],
      [390, 220],
      [390, 560],
    ]) {
      scene.resize(w, h);
      const projected = route.points.map((point) => {
        const p = new ThreeModule.Vector3(point.x, 0.8, point.z);
        RendererHarness.lastScene.children[0].localToWorld(p);
        p.project(RendererHarness.lastCamera);
        return p;
      });
      assert.ok(projected.every((p) => Math.abs(p.x) < 1 && Math.abs(p.y) < 1));
      assert.ok(
        Math.max(
          Math.max(...projected.map((p) => p.x)) - Math.min(...projected.map((p) => p.x)),
          Math.max(...projected.map((p) => p.y)) - Math.min(...projected.map((p) => p.y)),
        ) > 0.2,
        "route remains readable instead of shrinking to the entire building",
      );
    }
  } finally {
    scene.dispose();
  }
});

test("first-person navigation follows a floor route and returns to the overview camera", () => {
  let labels = [];
  const scene = createBuildingScene(
    { ...ThreeModule, WebGLRenderer: RendererHarness },
    {},
    390,
    560,
    1,
    { labels: (value) => (labels = value) },
  );
  try {
    const route = routeToRoom("main-entry", "6108");
    scene.setRoute(route);
    scene.setRoamProgress(0);
    assert.equal(RendererHarness.lastCamera.isPerspectiveCamera, true);
    const first = RendererHarness.lastCamera.position.clone();
    assert.equal(first.x, route.points[0].x);
    assert.equal(first.z, route.points[0].z);
    assert.deepEqual(labels, []);
    scene.setRoamProgress(0.5);
    assert.ok(RendererHarness.lastCamera.position.distanceTo(first) > 1);
    scene.resize(320, 440);
    assert.equal(RendererHarness.lastCamera.aspect, 320 / 440);
    scene.setRoamProgress(null);
    assert.equal(RendererHarness.lastCamera.isOrthographicCamera, true);
    assert.ok(labels.length > 10);
  } finally {
    scene.dispose();
  }
});

test("一楼实景门厅保留原有墙面，新增设备同时出现在俯视和漫游模型中", () => {
  const original = getFloor(1);
  function inspect(furniture) {
    const floorData = { ...original, building: { ...original.building, furniture } };
    const view = createBuildingScene(
      { ...ThreeModule, WebGLRenderer: RendererHarness },
      {},
      390,
      560,
      1,
      { floorData },
    );
    try {
      const overview = RendererHarness.lastScene;
      for (const f of furniture)
        assert.ok(
          overview.children[0].children.some((child) => child.userData.id === f.id),
        );
      view.setWalkOrigin(getOrigin(floorData, "main-entry"));
      const [walls, ground, rail] = RendererHarness.lastScene.children;
      return [walls, ground, rail].map((m) => m.geometry.attributes.position.count);
    } finally {
      view.dispose();
    }
  }
  const before = inspect([]);
  const after = inspect([
    {
      id: "water",
      kind: "water-dispenser",
      x: -10,
      z: 4,
      width: 2,
      depth: 1,
      height: 1.6,
      facing: "east",
    },
    { id: "bin", kind: "bin", x: -10, z: 6, width: 1, depth: 1 },
  ]);
  assert.ok(after[0] > before[0]);
  assert.deepEqual(after.slice(1), before.slice(1));
});

test("the 1F interior keeps a real selectable door and its sign in view at every arrival", () => {
  const floorData = getFloor(1);
  const scene = createBuildingScene(
    { ...ThreeModule, WebGLRenderer: RendererHarness },
    {},
    390,
    560,
    1,
    { floorData, reducedMotion: true },
  );
  try {
    scene.setWalkOrigin(getOrigin(floorData, "main-entry"));
    const interior = RendererHarness.lastScene;
    assert.ok(interior.children.every((obj) => !obj.userData.kind && obj.isMesh));
    for (const [w, h] of [
      [390, 720],
      [960, 590],
    ]) {
      scene.resize(w, h);
      for (const r of floorData.rooms) {
        scene.setRoute(routeToRoom("main-entry", r.id, floorData));
        scene.setRoamProgress(1);
        assert.equal(RendererHarness.lastScene, interior);
        assert.equal(scene.pick(w / 2, h / 2), r.id);
        const sign = new ThreeModule.Vector3(
          r.doorX,
          3.41,
          r.doorZ + (r.doorSide === "south" ? 0.103 : -0.103),
        );
        sign.project(RendererHarness.lastCamera);
        assert.ok(Math.abs(sign.y) < 0.95 && Math.abs(sign.x) < 0.95, r.code);
      }
    }
  } finally {
    scene.dispose();
  }
});

test("taking control preserves the route pose and ignores movement when hidden or on autopilot", () => {
  const scene = createBuildingScene(
    { ...ThreeModule, WebGLRenderer: RendererHarness },
    {},
    390,
    560,
    1,
    { reducedMotion: true },
  );
  try {
    scene.setWalkOrigin(getOrigin(getFloor(1), "main-entry"));
    scene.setRoute(routeToRoom("main-entry", "6108"));
    scene.setRoamProgress(0.68);
    const camera = RendererHarness.lastCamera;
    const position = camera.position.clone(),
      direction = camera.quaternion.clone();
    scene.moveWalk({ forward: 1 }, 1, 0.1);
    assert.deepEqual(camera.position, position);
    scene.takeControl();
    assert.deepEqual(camera.position, position);
    assert.ok(camera.quaternion.equals(direction));
    scene.setActive(false);
    scene.moveWalk({ forward: 1 }, 1, 0.1);
    scene.setActive(true);
    assert.deepEqual(camera.position, position);
    scene.moveWalk({ forward: 1 }, 1, 0.1);
    assert.ok(camera.position.x > position.x + 0.99);
    scene.setRoamProgress(0.68);
    assert.deepEqual(camera.position, position);
  } finally {
    scene.dispose();
  }
});

test("first-person free look turns in both axes without moving the selected viewpoint", () => {
  const THREE = { ...ThreeModule, WebGLRenderer: RendererHarness };
  const floorData = getFloor(1);
  const scene = createBuildingScene(THREE, {}, 390, 560, 1, { floorData });
  try {
    const entry = getOrigin(floorData, "main-entry");
    scene.setWalkOrigin(entry);
    const camera = RendererHarness.lastCamera;
    assert.equal(camera.isPerspectiveCamera, true);
    assert.deepEqual([camera.position.x, camera.position.z], [entry.x, entry.z]);
    const position = camera.position.clone();
    const initial = camera.getWorldDirection(new THREE.Vector3());
    scene.transformView({ dx: 190, dy: -60 });
    const turned = camera.getWorldDirection(new THREE.Vector3());
    assert.ok(turned.x > 0.8 && turned.y > initial.y + 0.2);
    assert.deepEqual(camera.position, position);
    scene.focusPosition();
    assert.ok(camera.getWorldDirection(new THREE.Vector3()).distanceTo(initial) < 0.001);
    scene.setRoute(routeBetweenFloors(1, "main-entry", 2, "6214").segments[0]);
    assert.ok(camera.getWorldDirection(new THREE.Vector3()).distanceTo(initial) < 0.001);
    const doorway = getOrigin(floorData, "room:6107");
    scene.setWalkOrigin(doorway);
    assert.ok(
      camera.position.z < doorway.z,
      "The eye rests on the corridor side of the door",
    );
    const doorPosition = camera.position.clone();
    scene.setRoute(routeBetweenFloors(1, doorway.id, 1, "6108").segments[0]);
    scene.setRoamProgress(0.5);
    assert.ok(camera.position.distanceTo(doorPosition) > 1);
    scene.setRoamProgress(null);
    assert.deepEqual(camera.position, doorPosition);
  } finally {
    scene.dispose();
  }
});

test("reduced-motion route displays fully without looping frames or camera previews", () => {
  const pending = new Map();
  let serial = 0;
  const scene = createBuildingScene(
    { ...ThreeModule, WebGLRenderer: RendererHarness },
    {},
    390,
    560,
    2,
    {
      reducedMotion: true,
      requestFrame: (callback) => {
        pending.set(++serial, callback);
        return serial;
      },
      cancelFrame: (id) => pending.delete(id),
    },
  );
  try {
    scene.setRoute(routeToRoom("main-entry", "6108"));
    assert.equal(pending.size, 0);
    assert.equal(scene.previewRoom("6108"), false);
    assert.ok(
      RendererHarness.lastScene.children[0].children.some(
        (object) => object.userData.kind === "route-arrow" && object.visible,
      ),
    );
    scene.setReducedMotion(false);
    assert.ok(pending.size > 0);
    scene.setReducedMotion(true);
    assert.equal(pending.size, 0);
  } finally {
    scene.dispose();
  }
});
test("3D geometry, route updates, projection, room picking and cleanup work with the pinned Three.js API", () => {
  const THREE = { ...ThreeModule, WebGLRenderer: RendererHarness };
  let labels = [],
    picked = null;
  const scene = createBuildingScene(THREE, {}, 390, 420, 2, {
    labels: (value) => {
      labels = value;
    },
    select: (id) => {
      picked = id;
    },
  });
  scene.setSelection("6108");
  scene.setPosition({ x: 3, z: -5 });
  scene.focusPosition();
  const avatar = RendererHarness.lastScene.children[0].children.find(
    (object) => object.userData.kind === "user-position",
  );
  assert.ok(avatar.visible);
  assert.deepEqual(avatar.position.toArray(), [3, 0, -5]);
  const centre = avatar.localToWorld(new ThreeModule.Vector3(0, 1.2, 0));
  centre.project(RendererHarness.lastCamera);
  assert.ok(Math.abs(centre.x) < 0.001 && Math.abs(centre.y) < 0.001);
  assert.ok(labels.some((label) => label.text === "你在这里"));
  scene.setPosition(null);
  assert.ok(!avatar.visible);
  assert.ok(!labels.some((label) => label.text === "你在这里"));
  scene.reset();
  scene.setRoute(routeToRoom("main-entry", "6108"));
  assert.ok(labels.every((l) => Number.isFinite(l.x) && Number.isFinite(l.y)));
  const target = labels.find((l) => l.id === "6108");
  scene.pick(target.x, target.y);
  assert.equal(picked, "6108");
  scene.zoomBy(1.2);
  const beforePan = new Map(labels.map((l) => [l.id, l.pin ?? l]));
  scene.pan(20, -10);
  let trackedRooms = 0;
  for (const label of labels) {
    const start = beforePan.get(label.id);
    if (!start) continue;
    const point = label.pin ?? label;
    if (label.pin) trackedRooms++;
    assert.ok(
      Math.abs(point.x - start.x - 20) < 0.01,
      "Pan must translate each anchor horizontally without rotating the floor",
    );
    assert.ok(
      Math.abs(point.y - start.y + 10) < 0.01,
      "Pan must translate each anchor vertically after zooming",
    );
  }
  assert.ok(trackedRooms > 1);
  scene.rotate(0.5);
  scene.resize(430, 480);
  scene.reset();
  scene.setRoute(null);
  RendererHarness.lastScene.traverse((object) => {
    const attr = object.geometry?.attributes?.position;
    if (attr) assert.ok([...attr.array].every(Number.isFinite));
  });
  let disposed = 0;
  RendererHarness.lastScene.traverse((object) =>
    object.geometry?.addEventListener("dispose", () => {
      disposed++;
    }),
  );
  scene.dispose();
  assert.ok(disposed > 0);
});
test("room preview follows 2+2+2 seconds, restores a panned view, and releases animation frames when hidden", () => {
  let time = 0,
    nextId = 0;
  const frames = new Map(),
    events = [];
  const scene = createBuildingScene(
    { ...ThreeModule, WebGLRenderer: RendererHarness },
    {},
    390,
    700,
    2,
    {
      now: () => time,
      preview: (value) => events.push(value),
      requestFrame: (fn) => {
        frames.set(++nextId, fn);
        return nextId;
      },
      cancelFrame: (id) => frames.delete(id),
    },
  );
  const step = (value) => {
    time = value;
    const pending = [...frames.values()];
    frames.clear();
    pending.forEach((fn) => fn());
  };
  const view = () => {
    const c = RendererHarness.lastCamera;
    return { left: c.left, right: c.right, top: c.top, bottom: c.bottom };
  };
  scene.setRoute(routeToRoom("main-entry", "6107"));
  scene.setSelection("6107");
  scene.zoomBy(1.2);
  scene.pan(27, -14);
  const original = view();
  assert.equal(scene.previewRoom("6107"), true);
  step(0);
  assert.deepEqual(view(), original);
  step(2000);
  assert.equal(events.at(-1).phase, "details");
  const focused = view();
  assert.ok(focused.right - focused.left < original.right - original.left);
  step(3960);
  assert.deepEqual(view(), focused);
  step(4000);
  assert.equal(events.at(-1).phase, "zoom-out");
  step(6000);
  assert.deepEqual(view(), original);
  assert.equal(events.at(-1), null);
  const arrows = RendererHarness.lastScene.children[0].children.filter(
    (o) => o.userData.kind === "route-arrow" && o.visible,
  );
  assert.ok(arrows.length > 0);
  const positions = arrows.map((o) => o.position.clone());
  step(7000);
  assert.ok(arrows.some((o, i) => o.position.distanceTo(positions[i]) > 0));
  scene.previewRoom("6107");
  step(8000);
  scene.setActive(false);
  assert.equal(frames.size, 0);
  assert.deepEqual(view(), original);
  scene.setActive(true);
  assert.equal(frames.size, 1);
  scene.setReducedMotion(true);
  assert.equal(frames.size, 0);
  scene.setReducedMotion(false);
  assert.equal(frames.size, 1);
  scene.dispose();
  assert.equal(frames.size, 0);
});
test("the same renderer builds and picks 2F rooms with side-facing doors", () => {
  const floorData = getFloor(2);
  let labels = [],
    picked;
  const scene = createBuildingScene(
    { ...ThreeModule, WebGLRenderer: RendererHarness },
    {},
    390,
    700,
    2,
    {
      floorData,
      labels: (value) => {
        labels = value;
      },
      select: (id) => {
        picked = id;
      },
    },
  );
  assert.ok(labels.some((l) => l.text === "东6214"));
  assert.ok(!labels.some((l) => l.text === "东6114"));
  scene.setSelection("6209");
  scene.setRoute(routeToRoom("central-stair-start", "6209", floorData));
  const target = labels.find((l) => l.id === "6209");
  scene.pick(target.x, target.y);
  assert.equal(picked, "6209");
  for (const id of ["wc-east-men", "wc-east-women"]) {
    const label = labels.find((l) => l.id === id);
    scene.pick(label.x, label.y);
    assert.equal(picked, id, "Inset toilet floors must not overlap during picking");
  }
  const root = RendererHarness.lastScene.children[0];
  assert.equal(root.children.filter((o) => o.userData.kind === "table").length, 3);
  assert.equal(
    root.children.filter((o) => o.userData.kind === "water-dispenser").length,
    1,
  );
  assert.equal(root.children.filter((o) => o.userData.kind === "blocked-door").length, 1);
  scene.dispose();
});

test("the closed 1F exit is a threshold and the east staircase retains its steps", () => {
  let labels = [];
  const floorData = getFloor(1);
  const scene = createBuildingScene(
    { ...ThreeModule, WebGLRenderer: RendererHarness },
    {},
    390,
    700,
    1,
    {
      floorData,
      labels: (value) => {
        labels = value;
      },
    },
  );
  try {
    for (const id of ["central-stair", "east-stair"]) {
      const f = floorData.facilities.find((item) => item.id === id);
      assert.equal(
        labels.find((l) => l.id === id).text,
        id === "central-stair" ? "双理楼出口（门常关闭）" : "楼梯（不可通行）",
      );
      assert.equal(labels.find((l) => l.id === id).symbol, "blocked");
      const meshes = [];
      RendererHarness.lastScene.traverse((object) => {
        if (
          object.isMesh &&
          Math.abs(object.position.x - f.x) <= f.width / 2 &&
          Math.abs(object.position.z - f.z) <= f.depth / 2
        )
          meshes.push(object);
      });
      if (id === "central-stair") {
        const threshold = meshes.find((m) => m.userData.kind === "exit");
        assert.equal(threshold.userData.id, id);
        assert.equal(threshold.position.x, f.x - f.width / 2);
      } else assert.ok(meshes.length >= 9, "base and stair steps must remain rendered");
    }
  } finally {
    scene.dispose();
  }
});

test("3D origin picking supports entrance, lobby, staircase footprints and elevator, and refuses disabled stairs", () => {
  const THREE = { ...ThreeModule, WebGLRenderer: RendererHarness };
  let labels = [],
    chosen = null;
  const scene = createBuildingScene(THREE, {}, 390, 700, 1, {
    floorData: getFloor(1),
    originPicking: true,
    labels: (v) => (labels = v),
    origin: (id) => (chosen = id),
  });
  try {
    for (const id of ["main-entry", "hall-center"]) {
      const label = labels.find((l) => l.nodeId === id);
      assert.equal(scene.pick(label.x, label.y), id);
      assert.equal(chosen, id);
    }
    const entranceLabel = labels.find((l) => l.nodeId === "main-entry");
    assert.equal(scene.pick(entranceLabel.x - 35, entranceLabel.y), "main-entry");
    for (const [facility, origin] of [
      ["west-stair", "west-stair-start"],
      ["hall-stair", "hall-stair-start"],
      ["lift-a", "lift-start"],
    ]) {
      const label = labels.find((l) => l.id === facility);
      assert.equal(scene.pick(label.x, label.y), origin);
    }
    chosen = null;
    for (const id of ["central-stair", "east-stair"]) {
      const label = labels.find((l) => l.id === id);
      scene.pick(label.x, label.y);
      assert.equal(chosen, null);
    }
    scene.setOriginPicking(false);
    assert.ok(!labels.some((l) => l.kind === "origin"));
  } finally {
    scene.dispose();
  }
});

test("curved treads rise from the entrance, reach the upper floor and face the end of the 1F preview", () => {
  const THREE = { ...ThreeModule, WebGLRenderer: RendererHarness };
  const route = routeBetweenFloors(1, "main-entry", 2, "6214", "stairs");
  for (const { floor } of route.segments) {
    const floorData = getFloor(floor);
    const scene = createBuildingScene(THREE, {}, 390, 560, 1, { floorData });
    try {
      const flight = RendererHarness.lastScene.getObjectByName("hall-stair");
      const treads = flight.children.filter((m) => m.geometry.type === "ExtrudeGeometry");
      const rails = flight.children.filter((m) => m.geometry.type === "TubeGeometry");
      assert.ok(treads.length > 8);
      assert.equal(rails.length, 2);
      const top = treads.map((tread) => {
        tread.geometry.computeBoundingBox();
        return tread.position.y + tread.geometry.boundingBox.max.y;
      });
      assert.ok(top.every((height, i) => i === 0 || height > top[i - 1]));
      if (floor === 2) {
        assert.ok(top[0] < 0);
        assert.ok(Math.abs(top.at(-1) - 0.21) < 0.001);
      } else {
        assert.ok(top[0] > 0 && top.at(-1) > 3);
        scene.setRoute(route.segments[0]);
        scene.setRoamProgress(1);
        const camera = RendererHarness.lastCamera;
        const stair = floorData.facilities.find(
          (facility) => facility.id === "hall-stair",
        );
        const foot = stair.curve[0];
        const towardsFoot = new THREE.Vector3(
          foot.x - camera.position.x,
          0,
          foot.z - camera.position.z,
        ).normalize();
        const forward = camera.getWorldDirection(new THREE.Vector3());
        forward.y = 0;
        assert.ok(forward.normalize().dot(towardsFoot) > 0.97);
      }
    } finally {
      scene.dispose();
    }
  }
});

test("2F retains the unavailable east staircase and makes curved-stair landmarks selectable", () => {
  let labels = [];
  const scene = createBuildingScene(
    { ...ThreeModule, WebGLRenderer: RendererHarness },
    {},
    390,
    700,
    1,
    {
      floorData: getFloor(2),
      originPicking: true,
      labels: (value) => {
        labels = value;
      },
    },
  );
  try {
    assert.equal(labels.find((l) => l.id === "east-stair").text, "楼梯（不可通行）");
    assert.ok(labels.some((l) => l.text === "门已上锁"));
    for (const id of [
      "hall-west-side",
      "hall-west-passage",
      "hall-south-left",
      "hall-stair-start",
    ]) {
      const label = labels.find((l) => l.nodeId === id);
      assert.ok(label, `Missing platform label for ${id}`);
      assert.equal(scene.pick(label.x, label.y), id);
    }
    const f = getFloor(2).facilities.find((f) => f.id === "east-stair");
    let meshes = 0;
    RendererHarness.lastScene.traverse((object) => {
      if (
        object.isMesh &&
        Math.abs(object.position.x - f.x) <= f.width / 2 &&
        Math.abs(object.position.z - f.z) <= f.depth / 2
      )
        meshes++;
    });
    assert.ok(meshes >= 9, "base and steps must remain rendered");
  } finally {
    scene.dispose();
  }
});
