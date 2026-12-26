export function cameraTranslation(matrix) {
  if (
    !matrix ||
    matrix.length !== 16 ||
    Math.abs(matrix[15] - 1) > 0.01 ||
    !Array.from(matrix).every(Number.isFinite)
  )
    return null;
  // The VisionKit view matrix is column-major. Invert its rigid transform (R, t).
  const [tx, ty, tz] = matrix.slice(12, 15);
  return {
    x: -(matrix[0] * tx + matrix[1] * ty + matrix[2] * tz),
    z: -(matrix[8] * tx + matrix[9] * ty + matrix[10] * tz),
  };
}

export function alongCalibration(start, end, sample) {
  const dx = end.x - start.x;
  const dz = end.z - start.z;
  const length = Math.hypot(dx, dz);
  if (length < 1) return null;
  const x = sample.x - start.x;
  const z = sample.z - start.z;
  const progress = (x * dx + z * dz) / (length * length);
  const offset = Math.abs(x * dz - z * dx) / length;
  return { progress, offset };
}

export function calibratedPosition([mapStart, mapEnd], firstPose, secondPose, pose) {
  const span = alongCalibration(firstPose, secondPose, pose);
  if (!span || span.offset > 1 || span.progress < -0.1 || span.progress > 1.1)
    return null;
  const fraction = Math.max(0, Math.min(1, span.progress));
  return {
    x: mapStart.x + (mapEnd.x - mapStart.x) * fraction,
    z: mapStart.z + (mapEnd.z - mapStart.z) * fraction,
  };
}

export function startVisionTracking(api, canvas, gl, callbacks) {
  const session = api.createVKSession({
    version: "v2",
    track: { plane: { mode: 1, force: true } },
    gl,
  });
  let active = true;
  let frameId = null;
  let lastFrame = -Infinity;
  const stop = () => {
    if (!active) return;
    active = false;
    if (frameId !== null) session.cancelAnimationFrame(frameId);
    session.destroy();
  };
  function fail(error) {
    stop();
    callbacks.error(error);
  }
  function tick() {
    frameId = null;
    if (!active) return;
    try {
      const time = Date.now();
      if (time - lastFrame >= 50) {
        lastFrame = time;
        const frame = session.getVKFrame(canvas.width, canvas.height);
        const ready = session.state === undefined || session.state === 1;
        callbacks.sample(
          ready ? cameraTranslation(frame?.camera?.viewMatrix) : null,
          time,
        );
      }
      if (active) frameId = session.requestAnimationFrame(tick);
    } catch (error) {
      fail(error);
    }
  }
  try {
    session.start((error) => {
      if (!active) return;
      if (error || session.version !== "v2")
        fail(error || new Error("VisionKit v2 unavailable"));
      else frameId = session.requestAnimationFrame(tick);
    });
  } catch (error) {
    stop();
    throw error;
  }
  return stop;
}
