// UV islands sampled from IMG_1755 and IMG_1756. Only permanent fixtures,
// finishes and displays are included. The doorplates use the active catalog.
const atlas = {
  college: [0, 0, 768, 448],
  honours: [768, 0, 512, 256],
  steel: [1280, 0, 320, 448],
  granite: [1600, 0, 96, 448],
  window: [1696, 0, 224, 448],
  porcelain: [1920, 0, 128, 448],
  lintel: [768, 256, 512, 192],
  red: [0, 448, 512, 320],
  notice: [512, 448, 384, 256],
  paper: [896, 448, 384, 256],
  mural: [1280, 448, 384, 256],
  chart: [1664, 448, 384, 256],
  dark: [0, 768, 256, 256],
  exit: [256, 768, 256, 256],
  award: [512, 704, 128, 320],
  lab: [640, 704, 256, 320],
  plan: [896, 704, 384, 320],
  call: [1280, 704, 64, 320],
  timber: [1344, 704, 192, 320],
  stone: [1536, 704, 512, 128],
  poster: [1536, 832, 256, 192],
  clock: [1792, 832, 256, 192],
};
// Upper floors share one 1024 x 1024 sheet. Top half holds the lobby finishes.
for (const [name, rect] of Object.entries({
  campus: [0, 0, 448, 256],
  motto: [448, 0, 376, 112],
  research: [448, 112, 214, 144],
  banner: [662, 112, 162, 144],
  tree: [824, 0, 200, 256],
  faculty: [0, 256, 224, 200],
  teal: [224, 256, 112, 256],
  marble: [336, 256, 88, 256],
  brushed: [424, 256, 160, 256],
  studyDoor: [584, 256, 200, 256],
  fireDoor: [784, 256, 128, 200],
  tread: [0, 456, 224, 56],
  honourSheet: [912, 256, 112, 144],
  study: [912, 400, 112, 64],
  schedule: [784, 456, 128, 56],
  muralRun: [0, 512, 512, 256],
  muralWave: [512, 512, 512, 256],
  centre: [0, 768, 384, 182],
  riser: [0, 950, 384, 37],
  worn: [0, 987, 384, 37],
  lime: [384, 768, 192, 168],
  escape: [384, 936, 192, 88],
  terrazzo: [576, 768, 192, 100],
  speckle: [576, 868, 192, 80],
  oak: [576, 948, 192, 76],
  smoke: [768, 768, 128, 90],
  noticeUpper: [768, 858, 128, 166],
  locked: [896, 768, 128, 256],
}))
  atlas[name] = rect.map((v, i) => (i % 2 ? v : v * 2));
export const finish = {
  paint: 0,
  metal: 1,
  glaze: 2,
  lit: 3,
  floor: 4,
  door: 5,
  ceiling: 6,
  concrete: 7,
  plaster: 8,
  landing: 9,
  wood: 10,
  sandstone: 11,
};
function directory(ctx, level) {
  const x = 256 * (level % 4);
  ctx.save();
  ctx.translate(x, 800);
  ctx.fillStyle = "#f2f1ef";
  ctx.fillRect(0, 0, 256, 224);
  ctx.textAlign = "center";
  // Only the heading and the silhouette of the posted plan are visible.
  ctx.fillStyle = "#b62327";
  ctx.font = "bold 10px sans-serif";
  ctx.fillText("双理楼" + "一二三四五六七八"[level - 1] + "层平面消防疏散图", 77, 17);
  ctx.strokeStyle = "#b2a9a5";
  ctx.lineWidth = 0.82;
  for (let j = 0; j < 2; j++) {
    if (j === 0 && level >= 7) continue;
    const k = 12 + 60 * j,
      t = 31 + j * 16;
    ctx.strokeRect(k, t, 65, 21);
    ctx.strokeRect(k, t + 8, 65, 5);
    for (let i = 1; i < 7; i++) {
      ctx.fillStyle = "#b4adaa";
      ctx.fillRect(k + i * 9, t, 0.6, 8);
      ctx.fillRect(k + i * 9, t + 13, 0.6, 8);
    }
  }
  ctx.fillStyle = "#b93b2f";
  ctx.fillRect(74, 42, 4, 6);
  for (const a of [5, 149])
    for (const b of [6, 89]) {
      ctx.fillStyle = "#777";
      ctx.fillRect(a, b, 2, 2);
    }
  ctx.fillStyle = "#174983";
  ctx.fillRect(156, 0, 100, 51);
  ctx.fillStyle = "#fff";
  ctx.font = "bold 14px sans-serif";
  ctx.fillText("双理楼", 206, 32);
  ctx.fillStyle = "#1c558f";
  ctx.font = "bold 39px serif";
  ctx.fillText(level + "F", 204, 100);
  ctx.fillStyle = "#626567";
  ctx.font = "11px sans-serif";
  ctx.fillText("楼层索引", 205, 126);
  ctx.fillStyle = "#244778";
  ctx.fillRect(158, 110, 96, 2);
  ctx.beginPath();
  ctx.moveTo(157, 183);
  ctx.lineTo(256, 159);
  ctx.lineTo(256, 194);
  ctx.lineTo(157, 194);
  ctx.fill();
  ctx.fillStyle = "#ba9a46";
  ctx.beginPath();
  ctx.arc(49, 149, 45, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#302621";
  ctx.font = "bold 54px serif";
  ctx.fillText(String(level), 42, 166);
  ctx.font = "bold 17px sans-serif";
  ctx.fillText("楼", 68, 167);
  ctx.restore();
}
function decal(id) {
  if (typeof id !== "string") return;
  const [key, n] = id.split("-");
  if (!n) return;
  if (key === "mini") return [(n % 4) * 256, Math.floor(n / 4) * 100, 256, 31];
  const x = 256 * (Number(n) % 4);
  if (key === "plan") return [x, 800, 154, 95];
  if (key === "disc") return [x, 902, 98, 95];
  if (key === "floor") return [x + 156, 800, 100, 195];
}

export function makeDoorplates(THREE, rooms, levels = []) {
  let canvas;
  // #ifdef H5
  if (typeof document !== "undefined") canvas = document.createElement("canvas");
  // #endif
  // #ifdef MP-WEIXIN
  if (typeof wx !== "undefined")
    canvas = wx.createOffscreenCanvas?.({ type: "2d", width: 1024, height: 1024 });
  // #endif
  if (!canvas) return null;
  canvas.width = canvas.height = 1024;
  const ctx = canvas.getContext("2d");
  if (!ctx?.getImageData) return null;
  ctx.fillStyle = "#f7f6f4";
  ctx.fillRect(0, 0, 1024, 1024);
  rooms.slice(0, 40).forEach((room, i) => {
    const x = (i % 4) * 256,
      y = Math.floor(i / 4) * 100;
    if (room.brass) {
      ctx.fillStyle = "#b49655";
      ctx.fillRect(x, y, 256, 100);
      ctx.fillStyle = "#221a10";
      ctx.textAlign = "center";
      ctx.font = "italic bold 60px serif";
      ctx.fillText(room.code, x + 128, y + 70, 218);
      return;
    }
    ctx.fillStyle = "#144692";
    ctx.fillRect(x + 4, y + 32, 248, 56);
    ctx.fillRect(x + 4, y + 93, 198, 2);
    ctx.textAlign = "left";
    ctx.font = "bold 17px sans-serif";
    ctx.fillText("双理楼", x + 11, y + 24);
    ctx.textAlign = "right";
    ctx.font = "bold 23px sans-serif";
    ctx.fillText(room.plateCode || room.code, x + 243, y + 25);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 29px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(
      room.floor >= 3 ? room.name : room.name.replace(/（.*?）/g, ""),
      x + 128,
      y + 70,
      231,
    );
  });
  if (rooms.length <= 32) for (const n of levels) directory(ctx, n);
  const bytes = ctx.getImageData(0, 0, 1024, 1024).data;
  const tex = new THREE.DataTexture(
    new Uint8Array(bytes.buffer),
    1024,
    1024,
    THREE.RGBAFormat,
  );
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipMapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

// Batch by surface pass, not by room. Each quad uses the same pair of
// triangles, so a ray hit can still resolve the actual door by face index.
export function indoorMesh(THREE) {
  const positions = [],
    normals = [],
    tints = [],
    coords = [],
    faces = new Map();
  const vec = (p) => new THREE.Vector3(...p);
  function quad(
    a,
    b,
    c,
    d,
    color,
    kind = 0,
    texture = null,
    roomId = null,
    uv = [0, 0, 1, 1],
  ) {
    const n = vec(b)
      .sub(vec(a))
      .cross(vec(d).sub(vec(a)))
      .normalize();
    const rgb = [(color >> 16) & 255, (color >> 8) & 255, color & 255].map(
      (v) => v / 255,
    );
    const data = decal(texture);
    const plate = !!data || typeof texture === "number";
    const bounds =
      data ||
      (plate
        ? [(texture % 4) * 256, Math.floor(texture / 4) * 100, 256, 100]
        : atlas[texture]);
    const [x, y, w, h] = bounds || [0, 0, 0, 0];
    if (roomId) faces.set(positions.length / 18, roomId);
    const corners = [a, b, c, d];
    for (const index of [0, 1, 2, 0, 2, 3]) {
      positions.push(...corners[index]);
      normals.push(n.x, n.y, n.z);
      tints.push(...rgb, kind);
      if (!bounds) coords.push(-1, -1);
      else {
        const u = index === 2 ? (uv[4] ?? uv[2]) : index === 1 ? uv[2] : uv[0];
        const v = index < 2 ? uv[3] : uv[1];
        const px = x + 4 + (w - 8) * u,
          py = y + 4 + (h - 8) * v;
        if (plate) coords.push(2 + px / 1024, py / 1024);
        else coords.push(px / 2048, 1 - py / 1024);
      }
    }
  }
  function box(x, y, z, w, h, d, color, kind = 0, roomId = null) {
    const l = x - w / 2,
      r = x + w / 2,
      lo = y - h / 2,
      hi = y + h / 2,
      f = z + d / 2,
      b = z - d / 2;
    const a = [l, lo, f],
      e = [r, lo, f],
      c = [r, hi, f],
      g = [l, hi, f];
    const p = [l, lo, b],
      q = [r, lo, b],
      s = [r, hi, b],
      t = [l, hi, b];
    const face = (a, b, c, d) => quad(a, b, c, d, color, kind, null, roomId);
    face(a, e, c, g);
    face(q, p, t, s);
    face(p, a, g, t);
    face(e, q, s, c);
    face(g, c, s, t);
    face(p, q, e, a);
  }
  function rod(a, b, r, color, kind = 0, sides = 8) {
    const v = vec(b).sub(vec(a)).normalize();
    const u = new THREE.Vector3(
      0,
      Math.abs(v.y) > 0.9 ? 0 : 1,
      Math.abs(v.y) > 0.9 ? 1 : 0,
    )
      .cross(v)
      .normalize();
    const w = v.clone().cross(u);
    function at(p, i) {
      const angle = (i * 2 * Math.PI) / sides;
      return vec(p)
        .addScaledVector(u, r * Math.cos(angle))
        .addScaledVector(w, r * Math.sin(angle))
        .toArray();
    }
    for (let i = 0; i < sides; i++)
      quad(at(a, i), at(a, i + 1), at(b, i + 1), at(b, i), color, kind);
  }
  function mesh(material) {
    const geo = new THREE.BufferGeometry();
    for (const [name, values, size] of [
      ["position", positions, 3],
      ["normal", normals, 3],
      ["tone", tints, 4],
      ["uv", coords, 2],
    ]) {
      geo.addAttribute(name, new THREE.Float32BufferAttribute(values, size));
      values.length = 0;
    }
    const object = new THREE.Mesh(geo, material);
    object.userData.doorAt = (face) => faces.get(Math.floor(face / 2));
    return object;
  }
  return { quad, box, rod, mesh };
}
