import { request } from "../api.js";

// The preview has a fixed vertical field of view. Search for its central
// square at different scales so the screenshot may include the surrounding UI.
const side = 16;
function sampler(canvas) {
  // Downsample in halves so thin railings don't alias into different pixels
  // when a full-page screenshot and a cropped preview are compared.
  const levels = [canvas];
  const out = document.createElement("canvas");
  const ctx = out.getContext("2d", { willReadFrequently: true });
  return (w, h, crop = 0, cx = canvas.width / 2, cy = canvas.height / 2) => {
    let level = 0;
    while ((crop || canvas.width) / (2 ** level * w) >= 2) {
      if (!levels[level + 1]) {
        const prev = levels[level];
        const next = document.createElement("canvas");
        next.width = Math.ceil(prev.width / 2);
        next.height = Math.ceil(prev.height / 2);
        next.getContext("2d").drawImage(prev, 0, 0, prev.width / 2, prev.height / 2);
        levels.push(next);
      }
      level++;
    }
    const step = 2 ** level;
    out.width = w;
    out.height = h;
    ctx.drawImage(
      levels[level],
      crop ? (cx - crop / 2) / step : 0,
      crop ? (cy - crop / 2) / step : 0,
      (crop || canvas.width) / step,
      (crop || canvas.height) / step,
      0,
      0,
      w,
      h,
    );
    return ctx.getImageData(0, 0, w, h).data;
  };
}

function errorAt(pixels, start, width, ref, limit) {
  let sum = 0,
    i = 0;
  for (let y = 0; y < side; y++) {
    let j = start + 4 * width * y;
    for (let x = 0; x < side; x++, j += 4, i += 4) {
      sum +=
        Math.abs(pixels[j] - ref[i]) +
        Math.abs(pixels[j + 1] - ref[i + 1]) +
        Math.abs(pixels[j + 2] - ref[i + 2]);
    }
    if (sum > limit) return Infinity;
  }
  return sum;
}

function contrast(pixels) {
  let sum = 0,
    squares = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    const light = (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3;
    sum += light;
    squares += light * light;
  }
  const count = pixels.length / 4;
  return Math.sqrt(Math.max(0, squares / count - (sum / count) ** 2));
}

function matchPreview(source, views, sample) {
  const size = Math.min(source.width, source.height);
  if (!views.length || size < 64 || Math.max(source.width, source.height) > size * 4)
    return;
  const refs = views
    .map(({ id, frame }) => {
      const ref = sampler(frame)(side, side, Math.min(frame.width, frame.height) * 0.76);
      return { id, ref, contrast: contrast(ref) };
    })
    .filter((r) => r.contrast > 10);
  if (!refs.length) return;
  const scale = 3 * side ** 2;
  for (const entry of refs) entry.best = 28 * scale;
  // Test a centred crop directly before searching. A half-cell displacement
  // in the coarse strip search is enough to misalign a thin railing.
  for (const fraction of [0.64, 0.7, 0.76, 0.82, 0.88, 0.94]) {
    const centre = sample(side, side, fraction * size);
    for (const entry of refs)
      entry.best = Math.min(entry.best, errorAt(centre, 0, side, entry.ref, entry.best));
  }
  for (let patch = size; patch >= Math.max(48, size / 6); patch /= 1.05) {
    const w = Math.round((source.width * side) / patch);
    const h = Math.round((source.height * side) / patch);
    const pixels = sample(w, h);
    for (const entry of refs) {
      if (entry.best < 4 * scale) continue;
      for (let y = 0; y <= h - side; y++) {
        for (let x = 0; x <= w - side; x++) {
          const error = errorAt(pixels, 4 * (y * w + x), w, entry.ref, entry.best);
          if (error < entry.best) {
            entry.best = error;
            entry.region = {
              cx: ((x + side / 2) * source.width) / w,
              cy: ((y + side / 2) * source.height) / h,
              patch,
            };
          }
        }
      }
    }
  }
  // Refine the best location on the original image. The overview grid rounds
  // positions to a full cell and scale to 5% steps.
  const scores = new Map();
  for (const { id, ref, region, best, contrast } of refs) {
    let score = best;
    if (region && score > 4 * scale) {
      const { cx, cy, patch } = region;
      const step = (patch / side) * 0.4;
      for (const dx of [-step, 0, step]) {
        for (const dy of [-step, 0, step]) {
          for (const zoom of [0.975, 1, 1.025]) {
            const area = sample(side, side, patch * zoom, cx + dx, cy + dy);
            score = Math.min(score, errorAt(area, 0, side, ref, score));
          }
        }
      }
    }
    // For dim scenes, require an error below half the reference contrast.
    score *= Math.max(1, 24 / contrast);
    scores.set(id, Math.min(scores.get(id) ?? Infinity, score));
  }
  const [first, second] = [...scores].sort((a, b) => a[1] - b[1]);
  // An inconclusive match can benefit from the vision model. If the image
  // contains two matches, the administrator must disambiguate the target.
  if (second && second[1] < 12 * scale) return null;
  if (first[1] < 12 * scale && (!second || second[1] - first[1] > 6 * scale))
    return first[0];
}

// Supply a labelled strip of the actual 3D stairs below the uploaded photo.
// Only the rendered scene is included, never the admin UI or chat history.
function comparison(source, refs) {
  const width = Math.min(1440, Math.max(840, source.width));
  const ratio = Math.min(1, width / source.width, 1350 / source.height);
  const height = Math.round(source.height * ratio);
  const panel = document.createElement("canvas");
  panel.width = width;
  panel.height = height + 284;
  const ctx = panel.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, panel.height);
  const w = Math.round(source.width * ratio);
  ctx.drawImage(source, (width - w) / 2, 0, w, height);
  ctx.fillStyle = "#252522";
  ctx.fillRect(0, height, width, 284);
  ctx.fillStyle = "#fff";
  ctx.textAlign = "center";
  ctx.font = "bold 22px sans-serif";
  const cell = width / refs.length;
  refs.forEach(([id, frame], i) => {
    const x = (i + 0.5) * cell;
    const zoom = Math.min((cell - 10) / frame.width, 234 / frame.height);
    const fw = Math.round(frame.width * zoom),
      fh = Math.round(frame.height * zoom);
    ctx.fillText("Reference: " + id, x, height + 29);
    ctx.drawImage(frame, x - fw / 2, height + 40, fw, fh);
  });
  return panel.toDataURL("image/jpeg", 0.86);
}

export async function identifyStair({
  source,
  image,
  context,
  floor,
  signal,
  onPreview,
}) {
  const sample = sampler(source);
  // A blank upload must never be identified from the labelled examples alone.
  if (contrast(sample(32, 32)) < 2) return "";
  let views = [];
  try {
    views = context.stairReferences?.(floor) || [];
    const match = matchPreview(source, views, sample);
    if (match) return match;
    if (views.length) {
      const refs = [...new Map(views.map(({ id, frame }) => [id, frame]))];
      for (const [id, frame] of refs)
        onPreview?.(id, frame.toDataURL("image/jpeg", 0.78));
      if (match === null) return null;
      const panel = comparison(source, refs);
      if (panel.length <= 2796200) image = panel;
      else views = [];
    }
  } catch {
    // The preview may be unavailable when WebGL is disabled or a tab closes.
    views = [];
  }
  signal.throwIfAborted();
  const data = await request(
    "/admin/xiaozhu/ask",
    "POST",
    {
      page: context.page,
      text: "辨认图中的楼梯",
      stairFloor: floor,
      stairReferences: !!views.length,
      image,
    },
    false,
    signal,
  );
  return data.stair;
}
