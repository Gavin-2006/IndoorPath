import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parse } from "@vue/compiler-sfc";
import { reactive, ref, computed, watch, nextTick } from "vue";
import { getFloor } from "../src/data/building.js";
import {
  roamFloor,
  openFloor,
  destinations,
  isSurvey,
  modelNotice,
} from "../src/services/roamFloors.js";
import {
  liftCars,
  carAt,
  carLetter,
  carFromLink,
  closedCars,
  markLifts,
} from "../src/data/liftCars.js";
import { floorConnections } from "../src/data/floorConnections.js";
import { status as passageStatus } from "../src/services/passages.js";
import { roamConfig } from "../src/services/roamConfig.js";
import { journey } from "../src/scene/verticalPassage.js";
import * as motion from "../src/services/mapMotion.js";
import {
  createMapGestures,
  createTrackpadGestures,
} from "../src/services/mapGestures.js";
import { getCanvasRuntime } from "../src/services/canvasRuntime.js";
import { routeBetweenFloors, routeToRoom } from "../src/services/routing.js";
import { alongCalibration, calibratedPosition } from "../src/services/visualTracking.js";

// Run the actual MP script-setup logic while retaining the same component,
// as WeChat does when a floor changes. Canvas/GPU rendering is covered elsewhere.
function mountScript(name, extra = {}, platform = "mp", initial = {}) {
  const props = reactive({
    floor: 1,
    active: true,
    selected: "西6102",
    route: null,
    expanded: false,
    ...initial,
  });
  const mounted = [],
    unmounted = [],
    stops = [],
    refs = [],
    events = [];
  let exposed;
  const canvas = { style: {} };
  const container = { replaceChildren() {}, appendChild() {} };
  const uni = {
    getSystemInfoSync: () => ({ pixelRatio: 1 }),
    onWindowResize() {},
    offWindowResize() {},
    createSelectorQuery() {
      let callback;
      const query = {
        in: () => query,
        select: () => query,
        fields: () => query,
        boundingClientRect: (value) => {
          callback = value;
          return query;
        },
        exec(value) {
          if (callback)
            callback({ left: 0, top: 0, width: 390, height: props.expanded ? 700 : 220 });
          else value([{ node: canvas }]);
        },
      };
      return query;
    },
  };
  const context = {
    defineProps: () => props,
    defineOptions() {},
    defineEmits:
      () =>
      (...args) =>
        events.push(args),
    defineExpose: (value) => {
      exposed = value;
    },
    ref: (value) => {
      const result = ref(value);
      refs.push(result);
      return result;
    },
    computed,
    watch: (...args) => {
      const stop = watch(...args);
      stops.push(stop);
      return stop;
    },
    nextTick,
    getCurrentInstance: () => ({ proxy: { $el: { querySelector: () => container } } }),
    document: { createElement: () => canvas },
    WebThree: {},
    onMounted: (fn) => mounted.push(fn),
    onBeforeUnmount: (fn) => unmounted.push(fn),
    getFloor,
    roamFloor,
    openFloor,
    destinations,
    isSurvey,
    modelNotice,
    liftCars,
    carAt,
    carLetter,
    carFromLink,
    closedCars,
    markLifts,
    floorConnections,
    passageStatus,
    roamConfig,
    journey,
    uni,
    wx: { nextTick: (fn) => queueMicrotask(fn) },
    createScopedThreejs: () => ({}),
    createMapGestures,
    createTrackpadGestures,
    getCanvasRuntime,
    alongCalibration,
    calibratedPosition,
    ...motion,
    createFrameScheduler: () => ({ request: () => 1, cancel() {} }),
    ...extra,
  };
  const sfc = parse(
    readFileSync(new URL(`../src/components/${name}.vue`, import.meta.url), "utf8"),
  );
  const source = sfc.descriptor.scriptSetup.content
    .replace(
      platform === "mp"
        ? /\/\/ #ifdef H5[\s\S]*?\/\/ #endif/g
        : /\/\/ #ifdef MP-WEIXIN[\s\S]*?\/\/ #endif/g,
      "",
    )
    .replace(/import[\s\S]*?from\s+["'][^"']+["'];?/g, "");
  const handlers = new Function(
    ...Object.keys(context),
    source +
      `\nreturn {
        touchStart, touchMove, touchEnd, mouseStart, mouseMove, mouseEnd, doubleClick, wheel,
        trackpadStart, trackpadChange, trackpadEnd,
        retry: typeof retry === 'function' ? retry : undefined,
        ...(typeof steer==="function" ? {steer,manual,showRoam,roamPlaying,speed,cycleSpeed,takeControl,returnToRoute} : {}),
        roamInstruction: typeof roamInstruction !== "undefined" ? roamInstruction : undefined,
        toggleRoam: typeof toggleRoam === 'function' ? toggleRoam : undefined,
        seekRoam: typeof seekRoam === 'function' ? seekRoam : undefined,
        startCamera: typeof startCamera === 'function' ? startCamera : undefined,
        captureAnchor: typeof captureAnchor === 'function' ? captureAnchor : undefined,
        cameraStatus: typeof cameraStatus !== 'undefined' ? cameraStatus : undefined,
        cameraMessage: typeof cameraMessage !== 'undefined' ? cameraMessage : undefined,
      };`,
  )(...Object.values(context));
  mounted.forEach((fn) => fn());
  return {
    props,
    refs,
    events,
    handlers,
    get exposed() {
      return exposed;
    },
    unmount() {
      unmounted.forEach((fn) => fn());
      stops.forEach((fn) => fn());
    },
  };
}
const settle = async () => {
  for (let i = 0; i < 24; i++) await nextTick();
};

function roamScene(overrides) {
  return {
    setActive() {},
    setSelection() {},
    setRoute() {},
    setPosition() {},
    setWalkOrigin() {},
    setPassage(trip, p) {
      return trip?.sample(p).floor;
    },
    dispose() {},
    resize() {},
    focusPosition() {},
    getContext: () => ({}),
    ...overrides,
  };
}

test("route playback advances independently of canvas frames and supports pause, seek and replay", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"] });
  const progresses = [];
  const component = mountScript(
    "BuildingMap",
    {
      createBuildingScene: () =>
        roamScene({ setRoamProgress: (p) => progresses.push(p) }),
    },
    "mp",
    { roam: true, route: routeToRoom("main-entry", "6108") },
  );
  try {
    await settle();
    component.handlers.toggleRoam();
    t.mock.timers.tick(500);
    const played = progresses.at(-1);
    assert.ok(played > 0 && played < 1);
    component.handlers.toggleRoam();
    t.mock.timers.tick(500);
    assert.equal(progresses.at(-1), played);
    component.handlers.seekRoam({ detail: { value: 1000 } });
    assert.equal(progresses.at(-1), 1);
    component.handlers.toggleRoam();
    assert.equal(progresses.at(-1), 0);
    component.props.active = false;
    await settle();
    t.mock.timers.tick(500);
    assert.equal(progresses.at(-1), 0);
  } finally {
    component.unmount();
  }
});

test("an ordinary floor walk never autoplays, even if a stored route is present", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"] });
  const entry = getFloor(1).startPoints.find((p) => p.id === "main-entry");
  for (const initial of [
    { roam: false, route: routeToRoom("main-entry", "6108") },
    { roam: true, route: null },
  ]) {
    const progresses = [];
    const map = mountScript(
      "BuildingMap",
      {
        createBuildingScene: () =>
          roamScene({ setRoamProgress: (p) => progresses.push(p) }),
      },
      "mp",
      { walkOrigin: entry, autoPlay: true, ...initial },
    );
    try {
      await settle();
      const h = map.handlers;
      assert.ok(h.manual.value);
      assert.ok(!h.showRoam.value);
      h.toggleRoam();
      h.seekRoam({ detail: { value: 700 } });
      t.mock.timers.tick(200);
      assert.ok(!h.roamPlaying.value);
      assert.ok(progresses.every((p) => p === null));
    } finally {
      map.unmount();
    }
  }
});

test("automatic tours cross stairs and lifts without another tap and retain speed", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"] });
  for (const platform of ["h5", "mp"]) {
    for (const mode of ["stairs", "lift"]) {
      const {
        segments: [first, second],
      } = routeBetweenFloors(1, "main-entry", 2, "6214", mode);
      const frames = [];
      const map = mountScript(
        "BuildingMap",
        {
          createFrameScheduler: motion.createFrameScheduler,
          createBuildingScene: () =>
            roamScene({ setRoamProgress: (p) => frames.push(p) }),
        },
        platform,
        {
          route: first,
          walkOrigin: first.points[0],
          autoPlay: true,
          roam: true,
          nextFloor: 2,
        },
      );
      try {
        await settle();
        const h = map.handlers;
        assert.ok(h.roamPlaying.value);
        h.cycleSpeed();
        h.seekRoam({ detail: { value: 999 } });
        h.toggleRoam();
        t.mock.timers.tick(100);
        await settle();
        assert.equal(frames.at(-1), 1);
        assert.equal(h.roamPlaying.value, false);
        assert.equal(h.roamInstruction.value, first.directions.at(-1).summary);
        assert.ok(!map.events.some(([name]) => name === "next-floor"));
        for (let tick = 0; tick < 420; tick++) t.mock.timers.tick(16);
        await settle();
        assert.deepEqual(
          map.events.filter(([name]) => name === "next-floor"),
          [["next-floor", 2]],
        );
        Object.assign(map.props, {
          floor: 2,
          route: second,
          walkOrigin: second.points[0],
          nextFloor: undefined,
        });
        await settle();
        assert.equal(h.speed.value, 1.5);
        assert.ok(h.roamPlaying.value);
        assert.equal(frames.at(-1), 0);
        t.mock.timers.tick(80);
        assert.ok(frames.at(-1) > 0 && frames.at(-1) < 0.1);
        h.seekRoam({ detail: { value: 1000 } });
        assert.match(h.roamInstruction.value, /模拟到达.*6214/);
      } finally {
        map.unmount();
      }
    }
  }
});

test("通行状态刷新后，相同路线继续上楼，改道会取消原来的换层", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"] });
  const segment = () =>
    routeBetweenFloors(1, "main-entry", 8, "6819", "stairs").segments.find(
      (s) => s.floor === 5,
    );
  for (const platform of ["h5", "mp"]) {
    for (const reroute of [false, true]) {
      const route = segment();
      const map = mountScript(
        "BuildingMap",
        {
          createFrameScheduler: motion.createFrameScheduler,
          createBuildingScene: () => roamScene(),
        },
        platform,
        {
          floor: 5,
          walkOrigin: route.points[0],
          route,
          roam: true,
          autoPlay: true,
          nextFloor: 6,
          sameStair: true,
        },
      );
      try {
        await settle();
        for (let i = 0; i < 280; i++) t.mock.timers.tick(16);
        assert.ok(!map.events.some(([name]) => name === "next-floor"));
        map.props.route = reroute
          ? routeBetweenFloors(5, "central-stair-start", 8, "6819", "lift").segments[0]
          : segment();
        await settle();
        for (let i = 0; i < 320; i++) t.mock.timers.tick(16);
        await settle();
        assert.deepEqual(
          map.events.filter(([name]) => name === "next-floor"),
          reroute ? [] : [["next-floor", 6]],
          platform,
        );
      } finally {
        map.unmount();
      }
    }
  }
});

test("manual takeover stops playback, transfers speed and cancels walking on release or hide", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"] });
  const frames = new Map(),
    automated = [],
    moves = [];
  let serial = 0,
    transfers = 0;
  const map = mountScript(
    "BuildingMap",
    {
      createFrameScheduler: () => ({
        request(fn) {
          frames.set(++serial, fn);
          return serial;
        },
        cancel(id) {
          frames.delete(id);
        },
      }),
      createBuildingScene: () =>
        roamScene({
          setRoamProgress: (p) => automated.push(p),
          moveWalk: (input, distance) => moves.push([input, distance]),
          takeControl: () => transfers++,
        }),
    },
    "mp",
    {
      walkOrigin: getFloor(1).startPoints[0],
      route: routeToRoom("main-entry", "6108").segments[0],
      roam: true,
      autoPlay: true,
    },
  );
  try {
    await settle();
    const h = map.handlers;
    assert.ok(h.roamPlaying.value);
    t.mock.timers.tick(100);
    const start = automated.at(-1);
    h.cycleSpeed();
    assert.equal(automated.at(-1), start);
    t.mock.timers.tick(100);
    const paused = automated.at(-1);
    assert.ok(start > 0 && Math.abs((paused - start) / start - 1.5) < 0.001);
    h.takeControl();
    assert.ok(h.manual.value);
    assert.equal(transfers, 1);
    t.mock.timers.tick(100);
    assert.equal(automated.at(-1), paused);
    for (const speed of [1.5, 2, 0.5, 1]) {
      assert.equal(h.speed.value, speed);
      const input = { forward: 1 };
      h.steer(input);
      t.mock.timers.tick(50);
      assert.equal(frames.size, 1);
      const [id, frame] = frames.entries().next().value;
      frames.delete(id);
      frame();
      assert.deepEqual(moves.at(-1), [input, 0.05 * 2.35 * speed]);
      h.steer({});
      assert.equal(frames.size, 0);
      h.cycleSpeed();
    }
    h.steer({ right: 1 });
    h.returnToRoute();
    assert.equal(frames.size, 0);
    assert.equal(automated.at(-1), paused);
    assert.ok(h.roamPlaying.value && !h.manual.value);
    h.takeControl();
    h.steer({ turn: 1 });
    map.props.active = false;
    await settle();
    assert.equal(frames.size, 0);
  } finally {
    map.unmount();
  }
});

test("the home map shows the live viewpoint until the user plays a route preview", async () => {
  const entry = getFloor(1).startPoints.find((point) => point.id === "main-entry");
  const origins = [];
  const progress = [];
  const component = mountScript(
    "BuildingMap",
    {
      createBuildingScene: () =>
        roamScene({
          setWalkOrigin: (point) => origins.push(point),
          setRoamProgress: (value) => progress.push(value),
        }),
    },
    "mp",
    { roam: true, walkOrigin: entry, route: routeToRoom("main-entry", "6108") },
  );
  try {
    await settle();
    assert.equal(origins.at(-1).id, "main-entry");
    assert.equal(progress.at(-1), null);
    component.handlers.toggleRoam();
    assert.equal(progress.at(-1), 0);
    await component.exposed.focusPosition();
    assert.equal(progress.at(-1), null);
    component.props.walkOrigin = getFloor(1).startPoints.find(
      (point) => point.id === "hall-center",
    );
    await settle();
    assert.equal(origins.at(-1).id, "hall-center");
    assert.equal(progress.at(-1), null);
  } finally {
    component.unmount();
  }
});

test("the camera pilot moves the map marker after calibration and restores confirmed position on hide", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setInterval"] });
  let sample;
  let stops = 0;
  let focused = 0;
  const floor = getFloor(1);
  const entry = floor.nodes.find((p) => p.id === "main-entry");
  const hall = floor.nodes.find((p) => p.id === "hall-south");
  const confirmed = { ...entry, floor: 1 };
  const progresses = [];
  const positions = [];
  const component = mountScript(
    "BuildingMap",
    {
      wx: {
        nextTick: (fn) => queueMicrotask(fn),
        createVKSession() {},
        isVKSupport: () => true,
        authorize: ({ success }) => success(),
      },
      startVisionTracking(_wx, _canvas, _gl, callbacks) {
        sample = (x, z = 0) => callbacks.sample({ x, z }, Date.now());
        return () => stops++;
      },
      createBuildingScene: () =>
        roamScene({
          setPosition: (position) => positions.push(position),
          setRoamProgress: (progress) => progresses.push(progress),
          focusPosition: () => focused++,
        }),
    },
    "mp",
    {
      roam: true,
      cameraSync: true,
      position: confirmed,
      route: routeToRoom("hall-east", "6108"),
    },
  );
  try {
    await settle();
    component.handlers.startCamera();
    assert.equal(progresses.at(-1), null);
    sample(0);
    await settle();
    assert.equal(positions.at(-1).label, "主入口");
    component.handlers.captureAnchor();
    await settle();
    assert.equal(positions.at(-1).label, "门厅");
    sample(3);
    component.handlers.captureAnchor();
    await settle();
    assert.equal(positions.at(-1).z, hall.z);
    sample(1.5);
    await settle();
    const midpoint = {
      x: entry.x,
      z: (entry.z + hall.z) / 2,
      floor: 1,
      label: "你在这里",
    };
    assert.deepEqual(positions.at(-1), midpoint);
    assert.equal(component.exposed.focusCameraPosition(), true);
    assert.equal(focused, 3);
    sample(1.5, 2);
    await settle();
    assert.match(component.handlers.cameraStatus.value, /走出相机定位范围/);
    assert.deepEqual(positions.at(-1), midpoint);
    t.mock.timers.tick(1500);
    assert.match(component.handlers.cameraStatus.value, /定位中断，蓝点停在上次的位置/);
    component.props.active = false;
    await settle();
    assert.equal(stops, 1);
    assert.deepEqual(positions.at(-1), confirmed);
    assert.equal(progresses.at(-1), 0);
    assert.equal(component.exposed.focusCameraPosition(), false);
    sample(1);
    await settle();
    assert.deepEqual(positions.at(-1), confirmed);
  } finally {
    component.unmount();
  }
});

test("an unavailable camera reports its limitation without stopping route preview", async () => {
  const component = mountScript(
    "BuildingMap",
    { createBuildingScene: () => roamScene({ setRoamProgress() {} }) },
    "h5",
    { roam: true, cameraSync: true, route: routeToRoom("main-entry", "6108") },
  );
  try {
    await settle();
    component.handlers.startCamera();
    assert.match(component.handlers.cameraMessage.value, /手机打开微信小程序/);
  } finally {
    component.unmount();
  }
});

test("retained MP 3D component rebuilds 1F → 2F → 1F and ignores old scene callbacks", async () => {
  const scenes = [];
  const component = mountScript("BuildingMap", {
    createBuildingScene(_three, _canvas, _w, _h, _ratio, callbacks) {
      const scene = {
        floor: callbacks.floorData.building.floor,
        callbacks,
        disposed: false,
        dispose() {
          this.disposed = true;
        },
        setActive() {},
        setSelection() {},
        setRoute() {},
        resize() {},
      };
      scenes.push(scene);
      callbacks.labels(callbacks.floorData.rooms.map((r) => ({ text: r.code })));
      return scene;
    },
  });
  try {
    await settle();
    assert.equal(scenes.at(-1).floor, 1);
    component.props.floor = 2;
    await settle();
    assert.equal(scenes.at(-1).floor, 2);
    assert.ok(scenes[0].disposed);
    const labels = component.refs[0];
    assert.ok(labels.value.some((l) => l.text === "东6214"));
    assert.ok(!labels.value.some((l) => l.text === "东6102"));
    scenes[0].callbacks.labels([{ text: "stale first-floor label" }]);
    assert.ok(!labels.value.some((l) => l.text.includes("stale")));
    component.props.floor = 1;
    await settle();
    assert.equal(scenes.at(-1).floor, 1);
    assert.ok(scenes[1].disposed);
    assert.ok(labels.value.some((l) => l.text === "东6102"));
  } finally {
    component.unmount();
  }
  assert.ok(scenes.at(-1).disposed);
});

test("MP collapsed canvas resizes after native layout and responds to multi-touch without expanding", async () => {
  const sizes = [],
    transforms = [];
  const component = mountScript("BuildingMap", {
    createBuildingScene() {
      return {
        dispose() {},
        setActive() {},
        setSelection() {},
        setRoute() {},
        resize: (w, h) => sizes.push([w, h]),
        cancelPreview() {},
        transformView: (value) => transforms.push(value),
        pick: () => null,
      };
    },
  });
  const event = (points) => ({
    touches: points.map(([x, y]) => ({ clientX: x, clientY: y })),
  });
  try {
    await settle();
    assert.deepEqual(sizes.at(-1), [390, 220]);
    component.handlers.touchStart(
      event([
        [100, 100],
        [200, 100],
      ]),
    );
    component.handlers.touchMove(
      event([
        [90, 90],
        [210, 110],
      ]),
    );
    component.handlers.touchEnd(event([]));
    assert.ok(transforms.at(-1).scale > 1);
    assert.ok(Math.abs(transforms.at(-1).rotation) > 0);
    assert.ok(!component.events.some((e) => e[0] === "select"));
    component.props.expanded = true;
    await settle();
    assert.deepEqual(sizes.at(-1), [390, 700]);
    component.props.expanded = false;
    await settle();
    assert.deepEqual(sizes.at(-1), [390, 220]);
    assert.ok(!component.events.some((e) => e[0] === "fallback"));
  } finally {
    component.unmount();
  }
});

test("reduced-motion expanded room selection still publishes readable details without starting a camera preview", async () => {
  let pick;
  let previews = 0;
  const component = mountScript(
    "BuildingMap",
    {
      createBuildingScene(_three, _canvas, _w, _h, _ratio, callbacks) {
        pick = callbacks.select;
        return {
          setActive() {},
          setSelection() {},
          setRoute() {},
          resize() {},
          dispose() {},
          cancelPreview() {},
          previewRoom() {
            previews++;
          },
        };
      },
    },
    "mp",
    { expanded: true, reducedMotion: true },
  );
  try {
    await settle();
    await pick("6107");
    assert.equal(previews, 0);
    assert.ok(
      component.events.some(
        ([name, value]) =>
          name === "preview" && value?.roomId === "6107" && value.phase === "details",
      ),
    );
  } finally {
    component.unmount();
  }
});

test("3D failure exposes its error and can retry on the same canvas", async () => {
  let attempts = 0,
    runtimeCalls = 0;
  const component = mountScript("BuildingMap", {
    console: { error() {} },
    createScopedThreejs() {
      runtimeCalls++;
      return {};
    },
    createBuildingScene() {
      attempts++;
      if (attempts === 1) throw new Error("GPU initialization failed");
      return {
        dispose() {},
        setActive() {},
        setSelection() {},
        setRoute() {},
        resize() {},
      };
    },
  });
  try {
    await settle();
    assert.equal(component.refs[1].value, "GPU initialization failed");
    assert.ok(
      component.events.some(
        (e) => e[0] === "fallback" && e[1] === "GPU initialization failed",
      ),
    );
    await component.handlers.retry();
    await settle();
    assert.equal(component.refs[1].value, "");
    assert.equal(attempts, 2);
    assert.equal(runtimeCalls, 1);
  } finally {
    component.unmount();
  }
});

test("H5 and WeChat execute identical 3D pan, pinch, rotation and double-tap behavior", async () => {
  const outcomes = [];
  const event = (points) => ({
    touches: points.map(([x, y]) => ({ clientX: x, clientY: y })),
  });
  for (const platform of ["h5", "mp"]) {
    const transforms = [];
    const component = mountScript(
      "BuildingMap",
      {
        createBuildingScene() {
          return {
            dispose() {},
            setActive() {},
            setSelection() {},
            setRoute() {},
            resize() {},
            transformView: (value) => transforms.push(value),
            pick: () => null,
          };
        },
      },
      platform,
    );
    try {
      await settle();
      component.handlers.touchStart(event([[50, 50]]));
      component.handlers.touchMove(event([[80, 70]]));
      component.handlers.touchEnd(event([]));
      component.handlers.touchStart(
        event([
          [100, 100],
          [200, 100],
        ]),
      );
      component.handlers.touchMove(
        event([
          [90, 90],
          [220, 120],
        ]),
      );
      component.handlers.touchEnd(event([]));
      for (let i = 0; i < 2; i++) {
        component.handlers.touchStart(event([[40, 50]]));
        component.handlers.touchEnd(event([]));
      }
      assert.equal(component.events.filter((e) => e[0] === "toggle-expand").length, 1);
      assert.ok(transforms[1].scale > 1 && Math.abs(transforms[1].rotation) > 0);
      outcomes.push(transforms);
    } finally {
      component.unmount();
    }
  }
  assert.deepEqual(outcomes[0], outcomes[1]);
});

test("H5 3D works without map buttons: drag pans, right-drag rotates, trackpad scroll pans and pinch zooms, double-click expands only on blank map", async () => {
  const pans = [],
    rotations = [],
    transforms = [];
  let room = null;
  const component = mountScript(
    "BuildingMap",
    {
      createBuildingScene() {
        return {
          dispose() {},
          setActive() {},
          setSelection() {},
          setRoute() {},
          resize() {},
          pan: (...v) => pans.push(v),
          rotate: (v) => rotations.push(v),
          transformView: (v) => transforms.push(v),
          pick: () => room,
        };
      },
    },
    "h5",
  );
  try {
    await settle();
    for (const button of [0, 2]) {
      component.handlers.mouseStart({ clientX: 40, clientY: 40, button });
      component.handlers.mouseMove({ clientX: 70, clientY: 60 });
      component.handlers.mouseEnd({ clientX: 70, clientY: 60 });
    }
    assert.deepEqual(pans, [[30, 20]]);
    assert.ok(rotations[0] > 0);
    component.handlers.wheel({ deltaY: -20, deltaMode: 0, ctrlKey: true });
    assert.ok(transforms[0].scale > 1);
    component.handlers.wheel({ deltaX: 25, deltaY: -20, deltaMode: 0 });
    assert.deepEqual(transforms[1], { dx: -25, dy: 20, scale: 1, rotation: 0 });
    component.handlers.trackpadStart({ scale: 1, rotation: 0 });
    component.handlers.trackpadChange({ scale: 1.2, rotation: 20 });
    component.handlers.trackpadEnd();
    assert.ok(transforms[2].rotation < 0);
    component.handlers.doubleClick({ clientX: 10, clientY: 10 });
    room = "西6102";
    component.handlers.doubleClick({ clientX: 10, clientY: 10 });
    assert.equal(component.events.filter((e) => e[0] === "toggle-expand").length, 1);
  } finally {
    component.unmount();
  }
});

test("H5 direct touch never receives a second native gesture transform", async () => {
  const transforms = [];
  const component = mountScript(
    "BuildingMap",
    {
      createBuildingScene() {
        return {
          dispose() {},
          setActive() {},
          setSelection() {},
          setRoute() {},
          resize() {},
          transformView: (v) => transforms.push(v),
        };
      },
    },
    "h5",
  );
  try {
    await settle();
    component.handlers.touchStart({
      touches: [
        { clientX: 100, clientY: 100 },
        { clientX: 200, clientY: 100 },
      ],
    });
    component.handlers.trackpadStart({ scale: 1, rotation: 0 });
    component.handlers.trackpadChange({ scale: 2, rotation: 30 });
    component.handlers.wheel({ deltaY: -20, ctrlKey: true });
    assert.equal(transforms.length, 0);
    component.handlers.touchMove({
      touches: [
        { clientX: 90, clientY: 100 },
        { clientX: 210, clientY: 100 },
      ],
    });
    component.handlers.touchEnd({ touches: [] });
    assert.equal(transforms.length, 1);
  } finally {
    component.unmount();
  }
});

test("changing between the floor overview and the walkthrough reuses the same scene on both platforms", async () => {
  for (const platform of ["mp", "h5"]) {
    let created = 0,
      disposed = 0;
    const views = [];
    const component = mountScript(
      "BuildingMap",
      {
        createBuildingScene() {
          created++;
          return roamScene({
            setWalkOrigin(origin) {
              views.push(origin?.id);
            },
            dispose() {
              disposed++;
            },
          });
        },
      },
      platform,
    );
    try {
      await settle();
      component.props.walkOrigin = { id: "main-entry", x: -13, z: 29 };
      await settle();
      component.props.walkOrigin = null;
      await settle();
      assert.deepEqual(views.slice(-2), ["main-entry", undefined]);
      assert.equal(created, 1);
      assert.equal(disposed, 0);
    } finally {
      component.unmount();
    }
    assert.equal(disposed, 1);
  }
});

test("a map unloaded during initialization never creates an abandoned native renderer", async () => {
  for (const platform of ["mp", "h5"]) {
    let created = 0;
    const component = mountScript(
      "BuildingMap",
      {
        createBuildingScene() {
          created++;
          return roamScene({});
        },
      },
      platform,
    );
    component.unmount();
    await settle();
    assert.equal(created, 0);
    assert.ok(!component.events.some((e) => e[0] === "fallback"));
  }
});

test("all four map pages use only the 3D scene, including after an initialization failure", () => {
  const read = (path) => readFileSync(new URL("../src/" + path, import.meta.url), "utf8");
  const map = read("components/BuildingMap.vue");
  assert.doesNotMatch(map, /FloorPlan|floor-plan|mode\s*===?\s*["']2d/);
  assert.match(map, /@click\.stop="retry">重新加载/);
  for (const name of ["index", "room", "location", "navigation"]) {
    const page = read("pages/" + name + "/" + name + ".vue");
    assert.match(page, name === "index" ? /<BuildingMap/ : /<BuildingAtlas/);
    assert.doesNotMatch(page, /mode=["']2d["']|<FloorPlan/);
  }
});

test("模拟导航可以跳到指定转弯，拖动进度条会切换路段提示", async () => {
  const data = getFloor(2);
  const route = routeToRoom("hall-report", "wc-east-men", data).segments[0];
  const viewed = [];
  const map = mountScript(
    "BuildingMap",
    {
      createBuildingScene: () => roamScene({ setRoamProgress: (v) => viewed.push(v) }),
    },
    "mp",
    { floor: 2, route, roam: true, selected: "wc-east-men", walkOrigin: route.points[0] },
  );
  try {
    await settle();
    map.exposed.previewDirection(1);
    const cue = motion.walkthroughCues(route)[1];
    assert.equal(viewed.at(-1), cue.progress);
    assert.ok(cue.progress > 0 && cue.progress < 1);
    assert.match(map.handlers.roamInstruction.value, /右转.*东区走廊/);
    map.handlers.seekRoam({ detail: { value: 0 } });
    assert.match(map.handlers.roamInstruction.value, /到东区走廊口右转/);
    map.handlers.seekRoam({ detail: { value: 1000 } });
    assert.match(map.handlers.roamInstruction.value, /模拟到达.*东男厕/);
    assert.ok(!map.events.some((e) => e[0] === "origin"));
  } finally {
    map.unmount();
  }
});
