// Positions and hit rectangles are in CSS pixels, independent of the WebGL DPR.
export function calloutFrame(width, height) {
  const landscape = width >= 920 && width > height * 1.3;
  const margin = landscape ? 8 : Math.max(5, (width - 560) / 2);
  const labelWidth = width < 310 ? 51 : width < 365 ? 58 : 61;
  return {
    landscape,
    margin,
    labelWidth,
    inset: landscape ? 54 : margin + labelWidth + (width < 330 ? 14 : 18),
    angle: landscape ? -0.12 : -1.35,
  };
}

// Fit ordered labels to their anchors with a minimum separation. Merge only
// adjacent rows that collide, so a sparse stretch of corridor stays aligned.
function spread(items, length, size, gap) {
  const pitch = Math.min(size + gap, (length - 10) / items.length);
  const first = pitch / 2 + 5;
  const last = length - first - (items.length - 1) * pitch;
  const blocks = [];
  items.forEach(({ along }, i) => {
    blocks.push({ start: i, end: i, sum: along - i * pitch, count: 1 });
    while (blocks.length > 1) {
      const b = blocks[blocks.length - 1],
        a = blocks[blocks.length - 2];
      if (a.sum / a.count <= b.sum / b.count) break;
      a.sum += b.sum;
      a.count += b.count;
      a.end = b.end;
      blocks.pop();
    }
  });
  for (const block of blocks) {
    const start = Math.max(first, Math.min(last, block.sum / block.count));
    for (let i = block.start; i <= block.end; i++) {
      items[i].target = start + i * pitch;
    }
  }
}

// For two overlapping doglegs, route the one that ends first closer to
// the label column. Reverse that order for leaders going the other way.
function assignTracks(items) {
  let maxTrack = 0;
  for (const sign of [1, -1]) {
    const lanes = [];
    for (const item of sign === 1 ? items : [...items].reverse()) {
      if ((item.target - item.along) * sign <= 0) continue;
      let track = 0;
      for (const other of lanes) {
        if ((other.target - item.along) * sign > -1)
          track = Math.max(track, other.track + 1);
      }
      item.track = track;
      lanes.push(item);
      maxTrack = Math.max(maxTrack, track);
    }
  }
  return maxTrack + 1;
}

export function roomCallouts(
  rooms,
  project,
  width,
  height,
  selected,
  horizontal = false,
) {
  const frame = calloutFrame(width, height);
  const landscape = horizontal || frame.landscape;
  const margin = horizontal ? 4 : frame.margin;
  const labelWidth = horizontal ? 45 : frame.labelWidth;
  const length = landscape ? width : height;
  const breadth = landscape ? height : width;
  const sides = [[], []];
  // Find which edge faces each room in the current projection, including
  // after turning the floor around. Keep both sides visible.
  const north = project({ x: 0, z: -1 }),
    south = project({ x: 0, z: 1 });
  const reversed = landscape ? north.y > south.y : north.x > south.x;
  for (const r of rooms) {
    const p = project({ x: r.labelX ?? r.x, z: r.labelZ ?? r.z });
    if (p.x < 0 || p.y < 0 || p.x > width || p.y > height) continue;
    const southSide = r.z >= r.doorZ;
    const side = Number(southSide !== reversed);
    const along = landscape ? p.x : p.y;
    const across = landscape ? p.y : p.x;
    sides[side].push({ r, along, across, track: 0 });
  }
  const maxCount = Math.max(1, ...sides.map((s) => s.length));
  const row = (length - 10) / maxCount;
  const w = landscape ? Math.min(labelWidth, Math.floor(row) - 3) : labelWidth;
  const h = landscape
    ? 23
    : Math.max(1, Math.min(25, Math.floor(row) - (row < 19 ? 1 : 3)));
  const fontSize = Math.max(
    9,
    Math.min(14, Math.floor((w - 5) / (horizontal ? 2.65 : 3.5)), h - 2),
  );
  const size = landscape ? h : w;
  const coords = (along, across) =>
    landscape ? { x: along, y: across } : { x: across, y: along };
  const labels = [];
  sides.forEach((items, side) => {
    if (!items.length) return;
    items.sort((a, b) => a.along - b.along);
    spread(items, length, landscape ? w : h, 5);
    const tracks = assignTracks(items);
    const edge = margin + size;
    const near = Math.min(
      ...items.map(({ across }) => (side ? breadth - across : across)),
    );
    const channel = Math.max(4, Math.min(52, near - edge - 7));
    const axis = (v) => (side ? breadth - v : v);
    for (const { r, along, across, target, track } of items) {
      const center = coords(target, axis(margin + size / 2));
      const bend = axis(edge + 3 + (channel * (track + 0.5)) / tracks);
      const pin = coords(along, across);
      const line = [
        coords(target, axis(edge)),
        coords(target, bend),
        coords(along, bend),
        pin,
      ];
      const segments = [];
      for (let i = 1; i < line.length; i++) {
        const a = line[i - 1],
          b = line[i];
        const dx = Math.abs(a.x - b.x),
          dy = Math.abs(a.y - b.y);
        if (dx < 0.01 && dy < 0.01) continue;
        segments.push({
          x: Math.min(a.x, b.x),
          y: Math.min(a.y, b.y),
          width: dx + 1,
          height: dy + 1,
        });
      }
      labels.push({
        id: r.id,
        text: horizontal && !r.id.startsWith("wc") ? r.code.slice(1) : r.code,
        kind: r.id === selected ? "selected" : "room",
        zone: r.id.startsWith("wc-") ? "wc" : r.zone,
        ...center,
        w,
        h,
        fontSize: r.id.startsWith("wc-")
          ? Math.min(fontSize, Math.floor((w - 6) / 3))
          : fontSize,
        pin,
        segments,
      });
    }
  });
  return labels;
}
