import { personalStorage, reportStorageIssue } from "./personalStorage.js";
import { destinationFor } from "../data/building.js";
import { versionInfo } from "./passages.js";
import { scopedKey } from "../data/catalogSnapshot.js";
import { getFloor } from "../data/building.js";
import { describeTrip, reviewTrip } from "./tripRecovery.js";
import { getOrigin } from "./navigationOrigin.js";
const KEY = scopedKey("indoorpath-shuangli-session-v2");
function normalizePosition(position) {
  if (!position) return null;
  const floor = getFloor(position.floor);
  return floor.building.floor === position.floor && getOrigin(floor, position.id)
    ? { floor: position.floor, id: position.id }
    : null;
}
function normalize(saved = {}, restoring = true) {
  const data = getFloor(saved.floor);
  const review = restoring ? reviewTrip(saved) : null;
  const resume = review?.kind === "resume" ? review : null;
  const recovery = resume ? null : review;
  const validDestination =
    data.building.floor === Number(saved.floor) && !!destinationFor(data, saved.roomId);
  const startFloor = getFloor(resume?.startFloor ?? saved.startFloor ?? saved.floor);
  const startId = resume?.startId ?? saved.startId;
  return {
    ...versionInfo(),
    startFloor: startFloor.building.floor,
    travelMode: saved.travelMode === "lift" ? "lift" : "stairs",
    floor: data.building.floor,
    destinationConfirmed:
      saved.destinationConfirmed === true && validDestination && !recovery,
    ...(recovery && { recovery }),
    ...(resume && {
      resumedFrom: { startFloor: saved.startFloor, startId: saved.startId },
    }),
    pendingDestination:
      saved.pendingDestination &&
      getFloor(saved.pendingDestination.floor).building.floor ===
        saved.pendingDestination.floor &&
      getFloor(saved.pendingDestination.floor).rooms.some(
        (r) => r.id === saved.pendingDestination.roomId,
      )
        ? saved.pendingDestination
        : null,
    startId: getOrigin(startFloor, startId) ? startId : "",
    position: normalizePosition(
      saved.position === undefined
        ? { floor: startFloor.building.floor, id: saved.startId }
        : saved.position,
    ),
    roomId: recovery
      ? saved.roomId
      : validDestination
        ? saved.roomId
        : data.defaultRoomId,
  };
}
export function readSession() {
  try {
    return normalize(personalStorage.getStorageSync(KEY) || {});
  } catch {
    reportStorageIssue("没能读取上次行程，请重新确认位置");
    return normalize();
  }
}
export function saveSession(patch) {
  let raw;
  try {
    raw = personalStorage.getStorageSync(KEY);
  } catch {
    reportStorageIssue("上次行程读取失败，请稍后重试");
    return null;
  }
  const previous = normalize(raw || {});
  const switched = patch.floor !== undefined && Number(patch.floor) !== previous.floor;
  const state = normalize(
    {
      ...previous,
      ...(switched
        ? {
            startId: "",
            startFloor: patch.floor,
            roomId: "",
            destinationConfirmed: false,
          }
        : {}),
      ...patch,
    },
    false,
  );
  // Preserve the old destination and its release metadata until the visitor
  // accepts the change, chooses a different trip or explicitly dismisses it.
  const keepRecovery =
    previous.recovery &&
    patch.destinationConfirmed === undefined &&
    patch.roomId === undefined &&
    !switched;
  const snapshot = !keepRecovery && describeTrip(state);
  const record = keepRecovery
    ? { ...raw, ...patch }
    : snapshot
      ? { ...state, snapshot }
      : state;
  try {
    personalStorage.setStorageSync(KEY, record);
  } catch {
    reportStorageIssue("没能保存位置和路线，请检查存储空间");
    return null;
  }
  return keepRecovery ? normalize(record) : state;
}

export function saveCurrentPosition(floor, id, destination) {
  const position = normalizePosition({ floor, id });
  if (!position) {
    uni.showToast?.({ title: "这个起点已不可用，请重新选择", icon: "none" });
    return null;
  }
  return saveSession({
    ...(destination && {
      floor: destination.floor,
      roomId: destination.roomId,
      destinationConfirmed: true,
    }),
    position,
    startFloor: floor,
    startId: id,
  });
}

// Selecting a destination keeps the explicitly floor-qualified origin intact.
export function saveDestination(floor, roomId) {
  const previous = readSession();
  return saveSession({
    floor,
    roomId,
    destinationConfirmed: true,
    startFloor: previous.startFloor,
    startId: previous.startId,
  });
}
