import { nearbyStop, doorway } from "../services/roamFloors.js";
import { createCollegeInterior } from "./collegeInterior.js";
import { drawFurniture } from "./furniture.js";
import { equipment, facingOf, stairStep } from "../services/mapObjects.js";
import {
  createWalkSpace,
  passageSlabs,
  groundHeight,
  isCollegeHall,
  entranceRise,
  stepTop,
} from "../services/walkSpace.js";
import { calloutFrame, roomCallouts } from "../services/roomCallouts.js";
import {
  originMarkers,
  pickOriginFacility,
  pickOriginPoint,
} from "../services/mapOrigins.js";
import * as defaultFloor from "../data/building.js";
import {
  buildRouteMotion,
  routeArrowPositions,
  previewFrame,
  mixView,
  routeViewBounds,
  walkRoutePose,
  walkStartPose,
  ROUTE_REVEAL_MS,
} from "../services/mapMotion.js";
import {
  roomParts,
  roomOutline,
  curvedStairSections,
} from "../services/floorGeometry.js";

function createFloorGrain(THREE) {
  if (typeof THREE.DataTexture !== "function") return null;
  const size = 128;
  const pixels = new Uint8Array(size * size * 4);
  let seed = 84;
  for (let i = 0; i < pixels.length; i += 4) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const sample = seed >>> 24;
    const tone = sample < 28 ? 184 + sample * 2 : 229 + (sample % 20);
    pixels[i] = tone;
    pixels[i + 1] = tone - 1;
    pixels[i + 2] = tone - 3;
    pixels[i + 3] = 255;
  }
  const texture = new THREE.DataTexture(pixels, size, size, THREE.RGBAFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipMapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

// One scene and one source of geometry for H5 and the WeChat WebGL adapter.
export function createBuildingScene(
  THREE,
  canvas,
  width,
  height,
  pixelRatio,
  callbacks = {},
) {
  const floorData = callbacks.floorData || defaultFloor;
  const { building, rooms, facilities } = floorData;
  const hall = isCollegeHall(building, facilities);
  const modelled = floorData.roamModel || hall;
  let interior, walkSpace, passage, transit, ridePose, approachPose, lastStop;
  const normalFov = () =>
    modelled
      ? Math.min(
          101,
          Math.max(60, (2 * Math.atan((0.64 * height) / width) * 180) / Math.PI),
        )
      : 72;
  let originPicking = !!callbacks.originPicking;
  let reducedMotion = !!callbacks.reducedMotion;
  let revealStarted = 0,
    revealing = false;
  let routePieces = [];
  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
  });
  renderer.setPixelRatio(Math.min(pixelRatio || 1, 2));
  renderer.setSize(width, height, false);
  renderer.setClearColor(0xece4d6, 0);
  const scene = new THREE.Scene(),
    root = new THREE.Group();
  scene.add(root);
  const camera = new THREE.OrthographicCamera(-40, 40, 40, -40, 0.1, 500);
  const walkCamera = new THREE.PerspectiveCamera(72, width / height, 0.07, 160);
  const walkFog = new THREE.Fog("#ece4d6", 12, 75);
  let roamProgress = null;
  let walkOrigin = null,
    walkPose = null,
    walkYaw = 0,
    walkPitch = 0,
    walkFov = normalFov(),
    inWalkView = false;
  scene.add(new THREE.HemisphereLight(0xffffff, 0xaaa69d, 0.7));
  const light = new THREE.DirectionalLight(0xffffff, 0.3);
  light.position.set(-30, 100, 40);
  scene.add(light);
  const interiorLight = new THREE.AmbientLight(0xf8f5ee, 0.28);
  interiorLight.visible = false;
  scene.add(interiorLight);
  const materials = new Set(),
    geometries = new Set(),
    clickable = [],
    roomMeshes = new Map();
  const walkDetails = new THREE.Group();
  walkDetails.visible = false;
  root.add(walkDetails);
  const raisedMeshes = [];
  const walkSurfaces = [];
  const doorLabels = [];
  const outline = [
    ...rooms,
    ...facilities,
    ...building.corridors,
    ...(building.furniture || []),
  ].flatMap(roomOutline);
  let plates = [];
  let defaultAngle = calloutFrame(width, height).angle;
  const defaultZoom = 1;
  let angle = defaultAngle,
    zoom = defaultZoom,
    selected = "",
    route = null,
    disposed = false,
    panX = 0,
    panY = 0;
  let active = true,
    preview = null,
    motion = null,
    routeStart = 0,
    frameId = null,
    lastFrame = -Infinity;
  const now = callbacks.now || Date.now;
  const routeGroup = new THREE.Group();
  root.add(routeGroup);
  const mat = (color, extra = {}) => {
    const m = new THREE.MeshLambertMaterial({ color, ...extra });
    materials.add(m);
    return m;
  };
  function mesh(geometry, material, x, y, z, parent = root) {
    geometries.add(geometry);
    const obj = new THREE.Mesh(geometry, material);
    obj.position.set(x, y, z);
    parent.add(obj);
    return obj;
  }
  const box = (w, h, d, m, x, y, z, parent) =>
    mesh(new THREE.BoxGeometry(w, h, d), m, x, y, z, parent);
  function raiseInWalkView(object, height) {
    const original = object.geometry.parameters.height;
    raisedMeshes.push({ object, y: object.position.y, original, height });
    walkSurfaces.push(object);
    return object;
  }
  const avatar = new THREE.Group();
  avatar.userData.kind = "user-position";
  let previewingPosition = false;
  let positionLabel = "";
  avatar.visible = false;
  root.add(avatar);
  const avatarFill = mat("#4c6d55");
  const avatarWhite = mat("#faf8ee");
  mesh(new THREE.CylinderGeometry(1.25, 1.25, 0.14, 24), avatarWhite, 0, 0.55, 0, avatar);
  mesh(new THREE.CylinderGeometry(1, 1, 0.14, 24), avatarFill, 0, 0.63, 0, avatar);
  for (const x of [-0.24, 0.24]) {
    mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.69, 10), avatarFill, x, 1, 0, avatar);
  }
  mesh(new THREE.CylinderGeometry(0.44, 0.46, 0.84, 12), avatarFill, 0, 1.72, 0, avatar);
  mesh(new THREE.SphereGeometry(0.39, 12, 12), avatarFill, 0, 2.48, 0, avatar);
  const floorGrain = createFloorGrain(THREE);
  const corridorMat = mat("#d9d7ce", { map: floorGrain }),
    edgeMat = mat("#9a7765"),
    baseMat = mat("#c2b4a3");
  const westPalette = [mat("#edc391"), mat("#f6d6aa"), mat("#df9c70")],
    eastPalette = [mat("#9abedd"), mat("#bad4e8"), mat("#79a1c5")],
    wallMat = mat("#eeeae0");
  const doorMat = mat("#8e8273"),
    frameMat = mat("#c9bdb1"),
    stairMat = mat("#bab0a2"),
    stairRailMat = mat("#55544e"),
    liftMat = mat("#a59b8c");
  const washroomMat = mat("#8cbba5");
  const selectedMat = mat("#eba858"),
    selectedWall = mat("#c69959");
  const ceilingMat = mat("#dad7cf");
  const skirtingMat = mat("#897563");
  const ceilingLight = new THREE.MeshBasicMaterial({ color: "#fff9ed" });
  materials.add(ceilingLight);
  const roomWallHeight = 3.15;
  const doorFrameHeight = 2.06;
  const tilePoints = [];
  for (const c of passageSlabs(floorData)) {
    box(c.width + 0.28, 0.4, c.depth + 0.28, baseMat, c.x, -0.12, c.z);
    const floor = new THREE.BoxBufferGeometry(c.width, 0.12, c.depth);
    if (floorGrain) {
      // Use the same grain scale across short halls and long corridors.
      const { position, uv } = floor.attributes;
      for (let i = 0; i < position.count; i++) {
        uv.setXY(i, (position.getX(i) + c.x) / 3, (position.getZ(i) + c.z) / 3);
      }
    }
    mesh(floor, corridorMat, c.x, 0.15, c.z);
    for (let x = Math.ceil(c.x - c.width / 2); x < c.x + c.width / 2; x += 2) {
      tilePoints.push(
        new THREE.Vector3(x, 0.23, c.z - c.depth / 2),
        new THREE.Vector3(x, 0.23, c.z + c.depth / 2),
      );
    }
    for (let z = Math.ceil(c.z - c.depth / 2); z < c.z + c.depth / 2; z += 2) {
      tilePoints.push(
        new THREE.Vector3(c.x - c.width / 2, 0.23, z),
        new THREE.Vector3(c.x + c.width / 2, 0.23, z),
      );
    }
    if (c.width > 20)
      for (const sign of [-1, 1])
        box(c.width, 0.04, 0.15, edgeMat, c.x, 0.24, c.z + sign * (c.depth / 2 - 0.2));
    if (modelled) continue;
    const ceiling = c.id === "entrance-hall" ? 4.55 : 3.4;
    box(c.width, 0.13, c.depth, ceilingMat, c.x, ceiling + 0.065, c.z, walkDetails);
    const alongX = c.width >= c.depth;
    const length = Math.max(c.width, c.depth);
    for (let offset = -length / 2 + 4.5; offset < length / 2 - 3; offset += 9) {
      box(
        alongX ? 1.7 : 0.52,
        0.04,
        alongX ? 0.52 : 1.7,
        ceilingLight,
        c.x + (alongX ? offset : 0),
        ceiling - 0.025,
        c.z + (alongX ? 0 : offset),
        walkDetails,
      );
    }
  }
  const gridMaterial = new THREE.LineBasicMaterial({
    color: "#998b79",
    transparent: true,
    opacity: 0.4,
  });
  materials.add(gridMaterial);
  const grid = new THREE.BufferGeometry().setFromPoints(tilePoints);
  geometries.add(grid);
  root.add(new THREE.LineSegments(grid, gridMaterial));
  const roofHeight = 2.95;
  const roofEdges = [];
  for (const [index, r] of rooms.entries()) {
    const group = new THREE.Group();
    root.add(group);
    const floorMat = r.id.startsWith("wc-")
      ? washroomMat
      : (r.zone === "west" ? westPalette : eastPalette)[index % 3];
    const floors = roomParts(r).map((p) => {
      box(p.width, 0.3, p.depth, baseMat, p.x, -0.02, p.z, group);
      const floor = box(
        p.width - 0.02,
        0.12,
        p.depth - 0.02,
        floorMat,
        p.x,
        0.25,
        p.z,
        group,
      );
      floor.userData.roomId = r.id;
      clickable.push(floor);
      return floor;
    });
    const walls = [];
    const outline = roomOutline(r);
    for (let i = 0; i < outline.length; i++) {
      const a = outline[i],
        b = outline[(i + 1) % outline.length];
      roofEdges.push(
        new THREE.Vector3(a.x, roofHeight + 0.025, a.z),
        new THREE.Vector3(b.x, roofHeight + 0.025, b.z),
      );
      const horizontal = a.z === b.z;
      const fixed = horizontal ? a.z : a.x;
      const start = Math.min(horizontal ? a.x : a.z, horizontal ? b.x : b.z);
      const end = Math.max(horizontal ? a.x : a.z, horizontal ? b.x : b.z);
      const doorCenter = horizontal ? r.doorX : r.doorZ;
      const hasDoor =
        Math.abs(fixed - (horizontal ? r.doorZ : r.doorX)) < 0.001 &&
        doorCenter > start &&
        doorCenter < end;
      const doorWidth = Math.min(1.2, (end - start) * 0.25);
      const wall = (a, b) => {
        if (b <= a) return;
        const wallMesh = horizontal
          ? box(b - a, 1.35, 0.14, wallMat, (a + b) / 2, 0.95, fixed, group)
          : box(0.14, 1.35, b - a, wallMat, fixed, 0.95, (a + b) / 2, group);
        walls.push(raiseInWalkView(wallMesh, roomWallHeight));
        if (hasDoor) {
          box(
            horizontal ? b - a : 0.19,
            0.12,
            horizontal ? 0.19 : b - a,
            skirtingMat,
            horizontal ? (a + b) / 2 : fixed,
            0.34,
            horizontal ? fixed : (a + b) / 2,
            walkDetails,
          );
        }
      };
      if (!hasDoor) {
        wall(start, end);
        continue;
      }
      wall(start, doorCenter - doorWidth / 2);
      wall(doorCenter + doorWidth / 2, end);
      box(
        horizontal ? doorWidth : 0.38,
        0.08,
        horizontal ? 0.38 : doorWidth,
        doorMat,
        r.doorX,
        0.34,
        r.doorZ,
        group,
      );
      for (const offset of [-doorWidth / 2, doorWidth / 2]) {
        const post = box(
          horizontal ? 0.1 : 0.2,
          1.35,
          horizontal ? 0.2 : 0.1,
          frameMat,
          horizontal ? r.doorX + offset : fixed,
          0.95,
          horizontal ? fixed : r.doorZ + offset,
          group,
        );
        raiseInWalkView(post, doorFrameHeight).userData.roomId = r.id;
      }
      const inward = r.doorSide === "north" || r.doorSide === "west" ? 1 : -1;
      const leaf = box(
        doorWidth * 0.7,
        1.05,
        0.09,
        doorMat,
        r.doorX + (horizontal ? -doorWidth * 0.1 : inward * 0.4),
        0.86,
        r.doorZ + (horizontal ? inward * 0.4 : -doorWidth * 0.1),
        group,
      );
      leaf.rotation.y = (horizontal ? 0 : Math.PI / 2) - inward * 0.75;
      raiseInWalkView(leaf, 1.95).userData.roomId = r.id;
      const headHeight = roomWallHeight - doorFrameHeight;
      const doorHead = box(
        horizontal ? doorWidth : 0.14,
        headHeight,
        horizontal ? 0.14 : doorWidth,
        wallMat,
        r.doorX,
        0.275 + doorFrameHeight + headHeight / 2,
        r.doorZ,
        walkDetails,
      );
      walls.push(doorHead);
      doorHead.userData.roomId = r.id;
      walkSurfaces.push(doorHead);
      box(
        horizontal ? doorWidth + 0.1 : 0.17,
        0.12,
        horizontal ? 0.17 : doorWidth + 0.1,
        frameMat,
        r.doorX,
        0.275 + doorFrameHeight,
        r.doorZ,
        walkDetails,
      );
      const outwardX = horizontal ? 0 : -inward;
      const outwardZ = horizontal ? -inward : 0;
      doorLabels.push({
        id: r.id,
        text: r.code,
        point: new THREE.Vector3(
          r.doorX + 0.12 * outwardX,
          2.59,
          r.doorZ + 0.12 * outwardZ,
        ),
        outwardX,
        outwardZ,
      });
    }
    roomMeshes.set(r.id, { floors, walls, floorMat });
  }
  const seams = new THREE.BufferGeometry().setFromPoints(roofEdges);
  const whiteLine = new THREE.LineBasicMaterial({ color: 0xfffdf5 });
  geometries.add(seams);
  materials.add(whiteLine);
  const roofLines = new THREE.LineSegments(seams, whiteLine);
  root.add(roofLines);
  // The overview and walkthrough share the same selectable room meshes.
  // Lower the solids back to the walking surface before entering a corridor.
  let raisedRooms;
  function updateRoomHeight() {
    const show = !inWalkView && !route;
    if (raisedRooms === show) return;
    raisedRooms = show;
    roofLines.visible = show;
    for (const floor of clickable) {
      floor.scale.y = show ? (roofHeight - 0.19) / 0.12 : 1;
      floor.position.y = show ? (roofHeight + 0.19) / 2 : 0.25;
    }
  }
  const finishes = new Map();
  for (const f of building.furniture || []) {
    const group = new THREE.Group();
    group.userData = { kind: f.kind, id: f.id };
    root.add(group);
    drawFurniture(f, 0.25, (x, y, z, w, h, d, color) => {
      if (!finishes.has(color)) finishes.set(color, mat(color));
      box(w, h, d, finishes.get(color), x, y, z, group);
    });
  }
  for (const d of building.blockedDoors || []) {
    const vertical = d.orientation === "vertical";
    const door = box(
      vertical ? 0.18 : d.length,
      1.45,
      vertical ? d.length : 0.18,
      doorMat,
      d.x,
      1,
      d.z,
    );
    raiseInWalkView(door, 2.35).userData.kind = "blocked-door";
  }
  function drawCurvedStair(facility) {
    const group = new THREE.Group();
    group.name = facility.id;
    root.add(group);
    const sections = curvedStairSections(facility);
    const count = sections.length - 1;
    const rise = 3.3;
    const stepRise = rise / count;
    const thickness = stepRise + 0.12;
    const lower = 0.21 - (facility.landing === "upper" ? rise : 0);
    for (let index = 0; index < count; index++) {
      const a = sections[index];
      const b = sections[index + 1];
      const shape = new THREE.Shape(
        [a.left, a.right, b.right, b.left].map((p) => new THREE.Vector2(p.x, -p.z)),
      );
      const tread = new THREE.ExtrudeGeometry(shape, {
        depth: thickness,
        bevelEnabled: false,
      });
      tread.rotateX(-Math.PI / 2);
      mesh(tread, stairMat, 0, lower + (index + 1) * stepRise - thickness, 0, group);
    }
    const railHeight = 0.83;
    const railRadius = 0.08;
    const railCap = new THREE.SphereGeometry(railRadius, 8, 6);
    for (const side of ["left", "right"]) {
      const rail = sections.map((section, index) => {
        const { x, z } = section[side];
        const height = lower + index * stepRise;
        if (index % 3 === 0 || index === count)
          box(0.09, railHeight, 0.09, stairRailMat, x, height + railHeight / 2, z, group);
        return new THREE.Vector3(x, height + railHeight, z);
      });
      const path = new THREE.CatmullRomCurve3(rail);
      mesh(new THREE.TubeGeometry(path, 30, railRadius, 6), stairRailMat, 0, 0, 0, group);
      for (const { x, y, z } of [rail[0], rail.at(-1)])
        mesh(railCap, stairRailMat, x, y, z, group);
    }
  }
  for (const f of facilities) {
    if (f.kind === "curved-stairs") {
      drawCurvedStair(f);
      continue;
    }
    box(f.width, 0.25, f.depth, baseMat, f.x, 0.15, f.z);
    if (f.kind === "exit") {
      const facing = facingOf(f);
      const alongX = facing === "east" || facing === "west";
      const sign = facing === "west" || facing === "north" ? -1 : 1;
      const threshold = box(
        alongX ? 0.24 : f.width,
        0.12,
        alongX ? f.depth : 0.24,
        doorMat,
        f.x + (alongX ? (sign * f.width) / 2 : 0),
        0.32,
        f.z + (alongX ? 0 : (sign * f.depth) / 2),
      );
      threshold.userData = { kind: "exit", id: f.id };
    } else if (f.kind === "lift") {
      const facing = facingOf(f);
      const horizontal = facing === "east" || facing === "west";
      const dir = facing === "west" || facing === "north" ? -1 : 1;
      raiseInWalkView(
        box(
          f.width * 0.96,
          1.6,
          f.depth * 0.96,
          f.liftClosed ? mat("#c44e35") : liftMat,
          f.x,
          1.05,
          f.z,
        ),
        2.4,
      );
      raiseInWalkView(
        box(
          horizontal ? 0.12 : f.width * 0.65,
          1.15,
          horizontal ? f.depth * 0.65 : 0.12,
          frameMat,
          f.x + (horizontal ? (dir * f.width) / 2 : 0),
          1.05,
          f.z + (horizontal ? 0 : (dir * f.depth) / 2),
        ),
        1.95,
      );
    } else {
      for (let i = 0; i < 8; i++) {
        const step = stairStep(f, i);
        box(
          step.width,
          0.18 + i * 0.13,
          step.depth,
          stairMat,
          step.x,
          0.35 + i * 0.065,
          step.z,
        );
      }
    }
  }
  // Entrance doors and the short step flight visible between the entrance hall and corridor.
  if (hall) {
    for (let i = 0; i < 3; i++)
      box(10, 0.1, 0.4, stairMat, -13, 0.28 + i * 0.06, 9.4 + i * 0.42);
    box(7, 0.12, 0.25, doorMat, -13, 0.3, 26.7);
  }
  const entrance = building.corridors.find((corridor) => corridor.id === "entrance-hall");
  if (entrance && !modelled) {
    const minX = entrance.x - entrance.width / 2;
    const maxX = entrance.x + entrance.width / 2;
    const front = entrance.z + entrance.depth / 2;
    const sideLength = entrance.depth - 2;
    const wallY = 2.38;
    for (const x of [minX, maxX]) {
      walkSurfaces.push(
        box(
          0.16,
          4.34,
          sideLength,
          wallMat,
          x,
          wallY,
          front - sideLength / 2,
          walkDetails,
        ),
      );
      box(
        0.21,
        0.12,
        sideLength,
        skirtingMat,
        x,
        0.31,
        front - sideLength / 2,
        walkDetails,
      );
    }
    const entry = floorData.nodes.find((node) => node.id === "main-entry");
    const halfOpening = 3.5;
    for (const [from, to] of [
      [minX, entry.x - halfOpening],
      [entry.x + halfOpening, maxX],
    ]) {
      walkSurfaces.push(
        box(to - from, 4.34, 0.2, wallMat, (from + to) / 2, wallY, front, walkDetails),
      );
    }
    box(7.2, 0.15, 0.24, frameMat, entry.x, 2.62, front, walkDetails);
    for (const side of [-1, 1])
      box(
        0.14,
        2.4,
        0.24,
        frameMat,
        entry.x + side * halfOpening,
        1.41,
        front,
        walkDetails,
      );
    box(7, 1.85, 0.2, wallMat, entry.x, 3.63, front, walkDetails);
  }
  const routeMaterial = mat("#a1432e"),
    startMaterial = mat("#a1432e"),
    destinationMaterial = mat("#b3813b"),
    white = mat("#ffffff");
  const arrowShape = new THREE.Shape();
  arrowShape.moveTo(-1.1, 0.65);
  arrowShape.lineTo(0, -0.9);
  arrowShape.lineTo(1.1, 0.65);
  arrowShape.lineTo(0.75, 0.9);
  arrowShape.lineTo(0, -0.3);
  arrowShape.lineTo(-0.75, 0.9);
  arrowShape.closePath();
  const arrowGeometry = new THREE.ShapeGeometry(arrowShape);
  arrowGeometry.rotateX(Math.PI / 2);
  geometries.add(arrowGeometry);
  const arrowMaterial = new THREE.MeshBasicMaterial({
    color: "#ffffff",
    side: THREE.DoubleSide,
  });
  const arrowOutline = new THREE.MeshBasicMaterial({
    color: "#783021",
    side: THREE.DoubleSide,
  });
  materials.add(arrowMaterial);
  materials.add(arrowOutline);
  const arrowPool = Array.from({ length: 8 }, () => {
    const group = new THREE.Group();
    root.add(group);
    group.userData.kind = "route-arrow";
    group.visible = false;
    const outline = mesh(arrowGeometry, arrowOutline, 0, 0, 0, group);
    outline.scale.set(1.15, 1, 1.15);
    mesh(arrowGeometry, arrowMaterial, 0, 0.04, 0, group);
    return group;
  });
  function updateArrows(time) {
    const positions = routeArrowPositions(motion, reducedMotion ? 0 : time - routeStart);
    const amount = reducedMotion
      ? 1
      : Math.min(1, (time - revealStarted) / ROUTE_REVEAL_MS);
    const size = Math.min(2.4, ((camera.right - camera.left) / width) * 5.5);
    arrowPool.forEach((group, index) => {
      const point = positions[index];
      group.visible = !inWalkView && !!point && point.distance <= motion.length * amount;
      if (point) {
        group.position.set(point.x, 0.82, point.z);
        group.rotation.y = Math.atan2(-point.dx, -point.dz);
        group.scale.set(size, 1, size);
      }
    });
  }
  function clearRoute() {
    routePieces = [];
    for (const child of [...routeGroup.children]) {
      routeGroup.remove(child);
      if (child.geometry) {
        child.geometry.dispose();
        geometries.delete(child.geometry);
      }
    }
  }
  function disc(p, radius, m, y) {
    const o = mesh(new THREE.CircleGeometry(radius, 24), m, p.x, y, p.z, routeGroup);
    o.rotation.x = -Math.PI / 2;
    return o;
  }
  function drawRoute() {
    clearRoute();
    if (!motion?.length) return;
    const points = motion.points;
    let distance = 0;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1],
        b = points[i];
      const length = Math.hypot(b.x - a.x, b.z - a.z);
      if (length < 0.001) continue;
      const path = new THREE.PlaneBufferGeometry(0.44, length);
      path.rotateX(-Math.PI / 2);
      const strip = mesh(
        path,
        routeMaterial,
        (a.x + b.x) / 2,
        0.65,
        (a.z + b.z) / 2,
        routeGroup,
      );
      strip.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
      const cap = disc(b, 0.22, routeMaterial, 0.65);
      routePieces.push({ strip, cap, a, b, start: distance, length });
      distance += length;
    }
    for (const [p, m] of [
      [route.points[0], startMaterial],
      [route.points[route.points.length - 1], destinationMaterial],
    ]) {
      disc(p, 0.9, white, 0.72);
      disc(p, 0.6, m, 0.76);
    }
  }
  function updateRouteReveal(time) {
    const amount = reducedMotion
      ? 1
      : Math.min(1, Math.max(0, (time - revealStarted) / ROUTE_REVEAL_MS));
    const distance = (motion?.length || 0) * amount;
    for (const piece of routePieces) {
      const fraction = Math.max(0, Math.min(1, (distance - piece.start) / piece.length));
      piece.strip.visible = fraction > 0;
      piece.strip.scale.z = Math.max(0.0001, fraction);
      piece.strip.position.set(
        piece.a.x + ((piece.b.x - piece.a.x) * fraction) / 2,
        0.65,
        piece.a.z + ((piece.b.z - piece.a.z) * fraction) / 2,
      );
      piece.cap.visible = fraction === 1;
    }
    revealing = amount < 1;
  }
  function updateCamera() {
    root.rotation.y = angle;
    camera.position.set(0, 115, 65);
    camera.lookAt(new THREE.Vector3(0, 0, 0));
    camera.left = -1;
    camera.right = 1;
    camera.top = 1;
    camera.bottom = -1;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    root.updateMatrixWorld(true);
    // Frame the actual footprint, including the two staggered wings. The
    // enclosing survey rectangle would leave most of a tilted floor empty.
    const b = routeViewBounds(route?.points, building.bounds);
    const plan = route
      ? roomOutline({
          x: (b.minX + b.maxX) / 2,
          z: (b.minZ + b.maxZ) / 2,
          width: b.maxX - b.minX,
          depth: b.maxZ - b.minZ,
        })
      : outline;
    const corners = plan.map(({ x, z }) => {
      const p = new THREE.Vector3(x, 0, z);
      root.localToWorld(p);
      return p.applyMatrix4(camera.matrixWorldInverse);
    });
    const minX = Math.min(...corners.map((p) => p.x)),
      maxX = Math.max(...corners.map((p) => p.x));
    const minY = Math.min(...corners.map((p) => p.y)),
      maxY = Math.max(...corners.map((p) => p.y));
    const { inset, landscape } = calloutFrame(width, height);
    const usableW = Math.max(60, width - 2 * (landscape ? 10 : inset));
    const usableH = Math.max(60, height - 2 * (landscape ? inset : 10));
    const aspect = width / height,
      viewWidth =
        Math.max(
          ((maxX - minX + 6) * width) / usableW,
          ((maxY - minY + 6) * width) / usableH,
        ) / zoom;
    const limitX = Math.max(0, (maxX - minX + viewWidth) / 2 - 8);
    const limitY = Math.max(0, (maxY - minY + viewWidth / aspect) / 2 - 8);
    panX = Math.max(-limitX, Math.min(limitX, panX));
    panY = Math.max(-limitY, Math.min(limitY, panY));
    const cx = (minX + maxX) / 2 + panX,
      cy = (minY + maxY) / 2 + panY;
    camera.left = cx - viewWidth / 2;
    camera.right = cx + viewWidth / 2;
    camera.top = cy + viewWidth / (2 * aspect);
    camera.bottom = cy - viewWidth / (2 * aspect);
    camera.updateProjectionMatrix();
  }
  function cameraView() {
    return {
      left: camera.left,
      right: camera.right,
      top: camera.top,
      bottom: camera.bottom,
    };
  }
  function applyView(view) {
    Object.assign(camera, view);
    camera.updateProjectionMatrix();
  }
  function cancelPreview() {
    if (!preview) return;
    if (!preview.walk) applyView(preview.from);
    preview = null;
    callbacks.preview?.(null);
  }
  function animate(time) {
    const hadPreview = !!preview;
    if (preview) {
      const frame = previewFrame(time - preview.start);
      if (preview.walk) preview.amount = frame.amount;
      else applyView(mixView(preview.from, preview.to, frame.amount));
      if (frame.phase === "done") {
        preview = null;
        callbacks.preview?.(null);
      } else if (preview.phase !== frame.phase) {
        preview.phase = frame.phase;
        callbacks.preview?.({ roomId: preview.roomId, phase: frame.phase });
      }
    }
    updateRouteReveal(time);
    updateArrows(time);
    render(hadPreview);
  }
  function stopFrames() {
    if (frameId !== null) callbacks.cancelFrame?.(frameId);
    frameId = null;
    lastFrame = -Infinity;
  }
  function schedule() {
    if (
      disposed ||
      !active ||
      (!preview && (inWalkView || (!revealing && (!motion?.count || reducedMotion)))) ||
      !callbacks.requestFrame ||
      frameId !== null
    )
      return;
    frameId = callbacks.requestFrame(() => {
      frameId = null;
      if (disposed || !active) return;
      const time = now();
      if (time - lastFrame >= 30) {
        lastFrame = time;
        animate(time);
      }
      schedule();
    });
  }
  function projected(p) {
    const v = new THREE.Vector3(p.x, p.y ?? 1.8, p.z);
    root.localToWorld(v);
    v.project(camera);
    return { x: ((v.x + 1) * width) / 2, y: ((-v.y + 1) * height) / 2 };
  }
  function updateWalkStyle() {
    const enabled = Boolean(walkPose || (roamProgress !== null && motion?.length));
    if (enabled === inWalkView) return;
    inWalkView = enabled;
    routeGroup.visible = !enabled;
    if (enabled) stopFrames();
    else schedule();
    walkDetails.visible = enabled && !modelled;
    interiorLight.visible = enabled;
    for (const { object, y, original, height } of raisedMeshes) {
      object.scale.y = enabled ? height / original : 1;
      object.position.y = enabled ? y + (height - original) / 2 : y;
    }
    scene.fog = enabled ? walkFog : null;
    renderer.setClearColor(0xece4d6, enabled ? 1 : 0);
    if (!enabled) updateCamera();
  }
  const walkLabelRay = new THREE.Raycaster();
  function publishWalkLabels() {
    const eye = walkCamera.position;
    const possible = [];
    for (const { id, text, point, outwardX, outwardZ } of doorLabels) {
      const direction = new THREE.Vector3().subVectors(point, eye);
      const distance = direction.length();
      if (distance > 19 || direction.x * outwardX + direction.z * outwardZ >= 0) continue;
      const projected = point.clone().project(walkCamera);
      if (
        Math.abs(projected.x) > 0.9 ||
        Math.abs(projected.y) > 0.88 ||
        Math.abs(projected.z) > 1
      )
        continue;
      possible.push({
        id,
        text,
        direction,
        distance,
        x: ((projected.x + 1) * width) / 2,
        y: ((1 - projected.y) * height) / 2,
      });
    }
    const labels = [];
    possible.sort((a, b) => a.distance - b.distance);
    for (const { id, text, direction, distance, x, y } of possible) {
      if (
        labels.some((label) => Math.abs(label.x - x) < 72 && Math.abs(label.y - y) < 22)
      )
        continue;
      walkLabelRay.set(eye, direction.normalize());
      walkLabelRay.far = distance - 0.18;
      if (walkLabelRay.intersectObjects(walkSurfaces).length) continue;
      labels.push({
        id,
        text,
        x,
        y,
        kind: id === selected ? "walk-room selected" : "walk-room",
      });
      if (labels.length === 3) break;
    }
    callbacks.labels?.(labels);
  }
  let wasInInterior = false;
  function renderWalk(updateLabels) {
    let pose = walkPose;
    if (roamProgress !== null && motion?.length)
      pose = walkRoutePose(motion, roamProgress);
    if (passage) pose = ridePose;
    else if (callbacks.nearby && modelled) {
      const stop = nearbyStop(building.floor, pose);
      const side = pose.z < -0.03 ? -1 : 1;
      const key = (stop?.id || "") + side;
      if (key !== lastStop) {
        lastStop = key;
        callbacks.nearby(stop ? { ...stop, side } : null);
      }
    }
    let pitch = walkPitch + (pose.pitch ?? (modelled ? 0.008 : -0.07));
    let yaw = pose.yaw + walkYaw;
    let fov = walkFov;
    // A landscape view would crop the nameplate off above the door.
    if (modelled && pose.plate) {
      const adjust = pose.plate * Math.max(0, (92 - normalFov()) / 32);
      pitch += 0.185 * adjust;
      fov += 20 * adjust;
    }
    if (preview?.walk) {
      const delta = preview.yaw - yaw;
      yaw += Math.atan2(Math.sin(delta), Math.cos(delta)) * preview.amount;
      pitch *= 1 - preview.amount;
      fov -= Math.min(14, fov - 38) * preview.amount;
    }
    pitch = Math.max(-1.27, Math.min(1.27, pitch));
    // Tie a small vertical movement to actual travelled distance. A held
    // joystick against a wall and an idle camera stay completely still.
    const stride = reducedMotion
      ? 0
      : 0.017 * Math.sin(((pose.travelled || 0) * 2 * Math.PI) / 0.98);
    const eye =
      pose.eye ??
      (modelled
        ? 1.77 + (building.floor > 1 ? 0.32 : groundHeight(pose.z)) + stride
        : 1.68);
    root.rotation.y = 0;
    walkCamera.position.set(pose.x, eye, pose.z);
    walkCamera.lookAt(
      pose.x + Math.sin(yaw) * Math.cos(pitch),
      eye + Math.sin(pitch),
      pose.z - Math.cos(yaw) * Math.cos(pitch),
    );
    if (fov !== walkCamera.fov) {
      walkCamera.fov = fov;
      walkCamera.updateProjectionMatrix();
    }
    if (transit) {
      walkCamera.updateMatrixWorld(true);
      transit.render(renderer, walkCamera, pose.open, pose.floor);
      return;
    }
    if (modelled) {
      if (!interior) {
        interior = createCollegeInterior(THREE, canvas, floorData, () => {
          if (!disposed && active && inWalkView) render(false);
        });
      }
      walkCamera.updateMatrixWorld(true);
      interior.render(renderer, walkCamera);
      if (updateLabels && !wasInInterior) callbacks.labels?.([]);
      wasInInterior = true;
      return;
    }
    const wasVisible = avatar.visible;
    avatar.visible = false;
    scene.updateMatrixWorld(true);
    walkCamera.updateMatrixWorld(true);
    renderer.render(scene, walkCamera);
    avatar.visible = wasVisible;
    if (updateLabels) publishWalkLabels();
  }
  // Keep the location bubble to the side of the first route leg. Centering
  // it above the avatar can conceal the whole leg for a nearby lift or stair.
  function positionTag() {
    const p = projected({
      x: avatar.position.x,
      y: 3.3 * avatar.scale.y,
      z: avatar.position.z,
    });
    if (route?.points?.length) {
      const next = route.points.find(
        (q) => Math.hypot(q.x - avatar.position.x, q.z - avatar.position.z) > 1.5,
      );
      const dx = next ? projected(next).x - p.x : 0;
      const side = Math.abs(dx) > 3 ? (dx < 0 ? 1 : -1) : p.x < width / 2 ? 1 : -1;
      const margin = calloutFrame(width, height).labelWidth + 36;
      p.x = Math.max(margin, Math.min(width - margin, p.x + side * 42));
      p.y += 8;
    }
    return { id: "user-position", text: positionLabel, kind: "user-position", ...p };
  }
  function render(updateLabels = true) {
    if (disposed) return;
    const wasWalking = inWalkView;
    updateWalkStyle();
    updateRoomHeight();
    if (wasWalking !== inWalkView) updateArrows(now());
    if (inWalkView) return renderWalk(updateLabels);
    if (floorData.roamModel) return;
    wasInInterior = false;
    if (updateLabels && route) {
      const unitsPerPixel = (camera.right - camera.left) / width;
      const thickness = Math.max(1, Math.min(4, unitsPerPixel * 7.5));
      for (const { strip, cap } of routePieces) {
        strip.scale.x = thickness;
        cap.scale.x = cap.scale.y = thickness;
      }
    }
    if (avatar.visible) {
      const pixelsPerUnit = width / (camera.right - camera.left);
      const scale = Math.max(1, 5 / pixelsPerUnit);
      avatar.scale.setScalar(
        previewingPosition ? Math.min(scale, 10 / pixelsPerUnit) : scale,
      );
    }
    scene.updateMatrixWorld(true);
    renderer.render(scene, camera);
    if (!updateLabels || !callbacks.labels) return;
    plates = roomCallouts(
      rooms,
      (p) => projected({ ...p, y: raisedRooms ? roofHeight : 0.31 }),
      width,
      height,
      selected,
    );
    callbacks.labels([
      ...building.labels.map((l) => ({
        ...l,
        ...projected(l),
        // At floor scale the features themselves are visible. Keep the
        // entrance and closure, but don't print names across room leaders.
        hidden: l.id !== "entry-label" && l.id !== "east-locked-label",
        symbol: l.id === "east-locked-label" ? "blocked" : "",
      })),
      ...equipment(floorData).map((f) => ({
        id: f.id,
        text: f.name || "设备",
        kind: "amenity",
        ...projected(f),
      })),
      ...facilities.map((f) => ({
        id: f.id,
        text: f.label || f.name || (f.kind === "lift" ? "电梯" : "楼梯"),
        kind: "facility",
        symbol:
          f.navigationDisabled || f.liftClosed
            ? "blocked"
            : f.kind === "lift"
              ? "elevator"
              : f.kind === "exit"
                ? ""
                : "stairs",
        ...projected(f),
      })),
      ...(originPicking
        ? originMarkers(floorData).map((n) => ({
            id: `origin:${n.id}`,
            nodeId: n.id,
            text: callbacks.compactOrigins ? "●" : `◎ ${n.name}`,
            symbol: callbacks.compactOrigins ? "point" : "",
            name: n.name,
            kind: "origin",
            ...projected(n),
          }))
        : []),
      ...plates,
      ...(avatar.visible ? [positionTag()] : []),
    ]);
  }
  updateCamera();
  render();
  function resetWalkLook() {
    walkYaw = 0;
    walkPitch = 0;
    walkFov = normalFov();
  }
  return {
    setPassage(trip, progress = 0) {
      if (disposed) return;
      if (passage !== trip) {
        transit?.dispose();
        transit = null;
        approachPose = null;
        if (trip && trip.id !== "lift") {
          const pose =
            roamProgress === null
              ? walkPose
              : motion?.length
                ? walkRoutePose(motion, roamProgress)
                : null;
          const start = trip.sample(0);
          if (
            pose &&
            Math.hypot(pose.x - start.x, pose.z - start.z) <
              (trip.id === "hall" ? 1.8 : 3.6)
          )
            approachPose = {
              x: pose.x,
              z: pose.z,
              yaw: pose.yaw + walkYaw,
              pitch: (pose.pitch ?? 0.008) + walkPitch,
            };
        }
        passage = trip;
        resetWalkLook();
        if (trip && !(modelled && trip.id === "hall"))
          transit = createCollegeInterior(
            THREE,
            canvas,
            {
              passage: trip,
              building: {},
              rooms: [],
              facilities: [],
            },
            () => {
              if (!disposed && active && passage) render(false);
            },
          );
      }
      ridePose = trip?.sample(progress, approachPose);
      if (modelled && trip?.id === "hall" && building.floor === 2)
        ridePose.eye -= entranceRise - stepTop;
      render(false);
      return ridePose?.floor;
    },
    setPosition(position) {
      avatar.visible = !!position;
      previewingPosition = !!position?.preview;
      positionLabel = position?.label || (previewingPosition ? "演示位置" : "你在这里");
      if (position) avatar.position.set(position.x, 0, position.z);
      render();
    },
    setWalkOrigin(origin) {
      if (
        origin?.id === walkOrigin?.id &&
        origin?.x === walkOrigin?.x &&
        origin?.z === walkOrigin?.z
      )
        return;
      cancelPreview();
      walkOrigin = origin || null;
      walkPose = walkOrigin && walkStartPose(floorData, walkOrigin, route?.points);
      resetWalkLook();
      render();
    },
    setRoamProgress(value) {
      const enabled = Number.isFinite(value);
      const wasEnabled = roamProgress !== null;
      roamProgress = enabled ? Math.max(0, Math.min(1, value)) : null;
      if (enabled !== wasEnabled) {
        cancelPreview();
        resetWalkLook();
      }
      render();
    },
    alignWalk: resetWalkLook,
    takeControl() {
      if (!walkOrigin || roamProgress === null || !motion?.length) return;
      cancelPreview();
      walkPose = walkRoutePose(motion, roamProgress);
      roamProgress = null;
      render();
    },
    moveWalk({ right = 0, forward = 0, turn = 0 }, distance, seconds) {
      if (!active || disposed || !walkPose || roamProgress !== null) return;
      cancelPreview();
      walkYaw += turn * 2.1 * seconds;
      if (!walkSpace) walkSpace = createWalkSpace(floorData);
      const { x, z } = walkPose;
      walkSpace.move(walkPose, walkPose.yaw + walkYaw, right, forward, distance);
      walkPose.travelled =
        (walkPose.travelled || 0) + Math.hypot(walkPose.x - x, walkPose.z - z);
      render();
      if (floorData.roamModel)
        return doorway(building.floor, walkPose, walkPose.yaw + walkYaw, forward);
    },
    getContext: () => renderer.getContext(),
    focusPosition() {
      if (inWalkView) {
        cancelPreview();
        if (walkOrigin) walkPose = walkStartPose(floorData, walkOrigin, route?.points);
        resetWalkLook();
        render();
        return;
      }
      if (!avatar.visible) return;
      cancelPreview();
      const point = projected({
        x: avatar.position.x,
        y: 1.2 * avatar.scale.y,
        z: avatar.position.z,
      });
      panX += ((point.x - width / 2) * (camera.right - camera.left)) / width;
      panY -= ((point.y - height / 2) * (camera.top - camera.bottom)) / height;
      updateCamera();
      render();
    },
    previewRoom(id) {
      if (reducedMotion) return false;
      const room = rooms.find((r) => r.id === id);
      if (!room || !active) return false;
      cancelPreview();
      if (inWalkView) {
        preview = {
          walk: true,
          roomId: id,
          start: now(),
          phase: "zoom-in",
          amount: 0,
          yaw: Math.atan2(
            room.doorX - walkCamera.position.x,
            walkCamera.position.z - room.doorZ,
          ),
        };
        callbacks.preview?.({ roomId: id, phase: "zoom-in" });
        schedule();
        return true;
      }
      const corners = [];
      for (const x of [room.x - room.width / 2, room.x + room.width / 2])
        for (const z of [room.z - room.depth / 2, room.z + room.depth / 2]) {
          const p = new THREE.Vector3(x, 0.3, z);
          root.localToWorld(p);
          p.applyMatrix4(camera.matrixWorldInverse);
          corners.push(p);
        }
      const xs = corners.map((p) => p.x),
        ys = corners.map((p) => p.y),
        aspect = width / height;
      const w = Math.max(
        (Math.max(...xs) - Math.min(...xs)) / 0.6,
        ((Math.max(...ys) - Math.min(...ys)) * aspect) / 0.36,
        12,
      );
      const h = w / aspect,
        cx = (Math.max(...xs) + Math.min(...xs)) / 2,
        cy = (Math.max(...ys) + Math.min(...ys)) / 2 - h * 0.15;
      preview = {
        roomId: id,
        start: now(),
        phase: "zoom-in",
        from: cameraView(),
        to: {
          left: cx - w / 2,
          right: cx + w / 2,
          top: cy + h / 2,
          bottom: cy - h / 2,
        },
      };
      callbacks.preview?.({ roomId: id, phase: "zoom-in" });
      schedule();
      return true;
    },
    cancelPreview() {
      cancelPreview();
      render();
    },
    setSelection(id) {
      selected = id;
      for (const [key, p] of roomMeshes) {
        p.floors.forEach((f) => {
          f.material = key === id ? selectedMat : p.floorMat;
        });
        p.walls.forEach((w) => {
          w.material = key === id ? selectedWall : wallMat;
        });
      }
      render();
    },
    setRoute(value) {
      cancelPreview();
      route = value;
      if (walkOrigin) walkPose = walkStartPose(floorData, walkOrigin, value?.points);
      panX = 0;
      panY = 0;
      zoom = defaultZoom;
      updateCamera();
      motion = buildRouteMotion(value?.points);
      routeStart = now();
      revealStarted = routeStart;
      drawRoute();
      updateRouteReveal(reducedMotion ? routeStart + ROUTE_REVEAL_MS : routeStart);
      updateArrows(routeStart);
      render();
      if (motion.count || preview) schedule();
      else stopFrames();
    },
    setReducedMotion(value) {
      reducedMotion = !!value;
      cancelPreview();
      if (value) revealStarted = now() - ROUTE_REVEAL_MS;
      updateRouteReveal(now());
      updateArrows(now());
      render();
      stopFrames();
      schedule();
    },
    setActive(value) {
      active = value;
      if (active) {
        render();
        schedule();
      } else {
        cancelPreview();
        render();
        stopFrames();
      }
    },
    rotate(delta) {
      if (inWalkView) {
        cancelPreview();
        walkYaw += delta;
        render();
        return;
      }
      cancelPreview();
      angle += delta;
      updateCamera();
      render();
    },
    zoomBy(factor) {
      if (inWalkView) {
        cancelPreview();
        walkFov = Math.max(42, Math.min(110, walkFov / factor));
        render();
        return;
      }
      cancelPreview();
      zoom = Math.min(2.5, Math.max(0.7, zoom * factor));
      updateCamera();
      render();
    },
    pan(dx, dy) {
      if (inWalkView) {
        this.transformView({ dx, dy });
        return;
      }
      cancelPreview();
      panX -= (dx * (camera.right - camera.left)) / width;
      panY += (dy * (camera.top - camera.bottom)) / height;
      updateCamera();
      render();
    },
    transformView({ dx = 0, dy = 0, scale = 1, rotation = 0 }) {
      cancelPreview();
      if (inWalkView) {
        walkYaw = (walkYaw + dx * 0.008 + rotation) % (2 * Math.PI);
        walkPitch = Math.max(-1.2, Math.min(1.35, walkPitch - dy * 0.007));
        walkFov = Math.max(42, Math.min(110, walkFov / scale));
        render();
        return;
      }
      panX -= (dx * (camera.right - camera.left)) / width;
      panY += (dy * (camera.top - camera.bottom)) / height;
      zoom = Math.min(2.5, Math.max(0.7, zoom * scale));
      angle += rotation;
      updateCamera();
      render();
    },
    reset() {
      cancelPreview();
      if (walkOrigin) walkPose = walkStartPose(floorData, walkOrigin, route?.points);
      resetWalkLook();
      angle = defaultAngle;
      zoom = defaultZoom;
      panX = 0;
      panY = 0;
      updateCamera();
      render();
    },
    setOriginPicking(value) {
      originPicking = !!value;
      render();
    },
    pick(x, y) {
      if (passage) return null;
      if (inWalkView) {
        const ray = new THREE.Raycaster();
        ray.setFromCamera(
          new THREE.Vector2((x / width) * 2 - 1, 1 - (y / height) * 2),
          walkCamera,
        );
        const id = interior
          ? interior.pick(ray)
          : ray.intersectObjects(walkSurfaces)[0]?.object.userData.roomId;
        if (id) callbacks.select?.(id);
        return id || null;
      }
      const plate = plates.find(
        (p) => Math.abs(x - p.x) <= p.w / 2 + 2 && Math.abs(y - p.y) <= p.h / 2 + 1.5,
      );
      if (plate) {
        callbacks.select?.(plate.id);
        return plate.id;
      }
      if (originPicking) {
        const facility = pickOriginFacility(floorData, x, y, projected);
        if (facility) {
          if (facility.disabled) return null;
          callbacks.origin?.(facility.id);
          return facility.id;
        }
      }
      const ray = new THREE.Raycaster();
      ray.setFromCamera(
        new THREE.Vector2((x / width) * 2 - 1, -(y / height) * 2 + 1),
        camera,
      );
      const hit = ray.intersectObjects(clickable)[0];
      if (hit) {
        callbacks.select?.(hit.object.userData.roomId);
        return hit.object.userData.roomId;
      }
      if (originPicking) {
        const point = pickOriginPoint(floorData, x, y, projected);
        if (point) {
          callbacks.origin?.(point.id);
          return point.id;
        }
      }
      return null;
    },
    resize(w, h) {
      if (w === width && h === height) return;
      cancelPreview();
      const wasDefault = Math.abs(angle - defaultAngle) < 0.001;
      const defaultLens = walkFov === normalFov();
      width = w;
      height = h;
      if (defaultLens) walkFov = normalFov();
      defaultAngle = calloutFrame(width, height).angle;
      if (wasDefault) angle = defaultAngle;
      renderer.setSize(w, h, false);
      walkCamera.aspect = w / h;
      walkCamera.updateProjectionMatrix();
      updateCamera();
      render();
    },
    dispose() {
      disposed = true;
      stopFrames();
      cancelPreview();
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      transit?.dispose();
      interior?.dispose();
      floorGrain?.dispose();
      // A retained native canvas reuses GL state even after buffer disposal.
      renderer.state?.reset?.();
      renderer.dispose();
    },
  };
}
