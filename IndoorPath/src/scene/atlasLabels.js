// Mini program Canvas 2D. Use arcTo for older clients without roundRect.
export function paintAtlasLabels(ctx, tags) {
  if (!tags.length) return;
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 1;
  for (const { x, y, width, height, large, landmark, color, font, text } of tags) {
    const left = x - width / 2,
      top = y - height / 2;
    const right = left + width,
      bottom = top + height;
    const radius = Math.min(height / 2, large || landmark ? 9 : 5);
    ctx.beginPath();
    ctx.moveTo(left + radius, top);
    ctx.arcTo(right, top, right, bottom, radius);
    ctx.arcTo(right, bottom, left, bottom, radius);
    ctx.arcTo(left, bottom, left, top, radius);
    ctx.arcTo(left, top, right, top, radius);
    ctx.closePath();
    ctx.fillStyle = large ? color : "#ffffff";
    ctx.shadowColor = "rgba(40,45,53,0.18)";
    ctx.shadowBlur = large || landmark ? 10 : 4;
    ctx.shadowOffsetY = large || landmark ? 4 : 2;
    ctx.fill();
    ctx.shadowColor = "transparent";
    if (!large && !landmark) {
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.4;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = large ? "#ffffff" : landmark ? "#2c302e" : color;
    const size = font || (large ? (landmark ? 14 : 15) : 13);
    ctx.font = "bold " + size + "px sans-serif";
    ctx.fillText(text, x, y + 0.5, width - 4);
  }
  ctx.restore();
}
