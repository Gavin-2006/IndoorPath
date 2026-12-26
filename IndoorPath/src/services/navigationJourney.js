import { personalStorage, reportStorageIssue } from "./personalStorage.js";
import { isGuest } from "./account.js";
import { destinationFor } from "../data/building.js";
import { versionInfo } from "./passages.js";
import { scopedKey } from "../data/catalogSnapshot.js";
import { getFloor } from "../data/building.js";
import { getOrigin } from "./navigationOrigin.js";
import { routeBetweenFloors } from "./routing.js";
export { overviewDirections } from "./routeDirections.js";
import { readSession, saveSession } from "./session.js";

const COMPLETION_KEY = scopedKey("indoorpath-last-arrival-v1");
const HISTORY_KEY = scopedKey("indoorpath-navigation-history-v1");
const HISTORY_LIMIT = 30;
const PROGRESS_KEY = scopedKey("indoorpath-manual-steps-v1");
export function journeyKey(state) {
  return [
    state.startFloor,
    state.startId,
    state.floor,
    state.roomId,
    state.travelMode,
  ].join("|");
}
export function journeyRoute(state, passage) {
  return state?.destinationConfirmed
    ? routeBetweenFloors(
        state.startFloor,
        state.startId,
        state.floor,
        state.roomId,
        state.travelMode,
        undefined,
        undefined,
        passage,
      )
    : null;
}
// Progress is explicit user input, never a phone position or a distance estimate.
export function manualSteps(route) {
  if (!route) return [];
  return route.segments.flatMap((segment, segmentIndex) =>
    segment.directions.map((instruction, legIndex) => ({
      ...instruction,
      id: `${segmentIndex}-${instruction.kind}-${instruction.position?.id || "end"}`,
      segmentIndex,
      legIndex,
    })),
  );
}
export function readManualProgress(state, savedKey = journeyKey(state)) {
  try {
    const saved = personalStorage.getStorageSync(PROGRESS_KEY);
    if (saved?.key !== savedKey || !Number.isInteger(saved.index) || saved.index < 0)
      return 0;
    const steps = manualSteps(journeyRoute(state));
    if (saved.stepId)
      return Math.max(
        0,
        steps.findIndex((s) => s.id === saved.stepId),
      );
    // Older sessions stored just a walk and a transfer per floor. Resume
    // at the beginning of that stretch, not a newly inserted turn.
    if (!saved.index) return 0;
    const index = steps.findIndex(
      (s) =>
        s.segmentIndex === Math.floor(saved.index / 2) &&
        (saved.index % 2 === 0 || s.kind === "transfer"),
    );
    return Math.max(0, index);
  } catch {
    reportStorageIssue("没能读取导航进度，请核对当前位置");
    return 0;
  }
}
export function saveManualProgress(state, index) {
  const stepId = manualSteps(journeyRoute(state))[index]?.id;
  try {
    personalStorage.setStorageSync(PROGRESS_KEY, {
      ...versionInfo(),
      key: journeyKey(state),
      index,
      stepId,
    });
  } catch {
    reportStorageIssue("导航进度未保存，返回时请核对位置");
  }
}
export function completeJourney(expectedState, now = Date.now()) {
  const current = readSession();
  // Do not complete another route if the destination was changed elsewhere.
  const sameTrip =
    journeyKey(current) === journeyKey(expectedState) ||
    (current.resumedFrom &&
      journeyKey({ ...current, ...current.resumedFrom }) === journeyKey(expectedState));
  if (!sameTrip || !journeyRoute(current)) return null;
  const record = {
    ...current,
    ...versionInfo(),
    completedAt: new Date(now).toISOString(),
  };
  const key = isGuest.value ? COMPLETION_KEY : HISTORY_KEY;
  const previous = personalStorage.getStorageSync(key);
  const next = isGuest.value
    ? record
    : [record, ...savedHistory(previous)].slice(0, HISTORY_LIMIT);
  personalStorage.setStorageSync(key, next);
  const saved = saveSession({
    destinationConfirmed: false,
    pendingDestination: null,
    position: {
      floor: current.floor,
      id: current.roomId === "@main-entry" ? "main-entry" : `room:${current.roomId}`,
    },
  });
  if (!saved) {
    // Retrying arrival must not create a second copy of this walk.
    if (previous == null || previous === "") personalStorage.removeStorageSync(key);
    else personalStorage.setStorageSync(key, previous);
    return false;
  }
  saveManualProgress(current, 0);
  return record;
}
function validCompletion(record) {
  const floor = getFloor(record?.floor);
  return (
    floor.building.floor === record?.floor &&
    destinationFor(floor, record.roomId) &&
    getFloor(record.startFloor).building.floor === record.startFloor &&
    getOrigin(getFloor(record.startFloor), record.startId) &&
    Number.isFinite(Date.parse(record.completedAt))
  );
}
function savedHistory(records) {
  if (Array.isArray(records))
    return records.filter(validCompletion).slice(0, HISTORY_LIMIT);
  const legacy = personalStorage.getStorageSync(COMPLETION_KEY);
  return validCompletion(legacy) ? [legacy] : [];
}
export function readJourneyHistory(onFailure) {
  if (isGuest.value) return [];
  try {
    return savedHistory(personalStorage.getStorageSync(HISTORY_KEY));
  } catch {
    onFailure?.();
    return [];
  }
}
export function clearJourneyHistory() {
  personalStorage.setStorageSync(HISTORY_KEY, []);
}
export function readCompletedJourney(timestamp) {
  if (isGuest.value) {
    const latest = personalStorage.getStorageSync(COMPLETION_KEY);
    return timestamp === undefined && validCompletion(latest) ? latest : null;
  }
  const history = readJourneyHistory(() =>
    reportStorageIssue("导航记录读取失败，请稍后重试"),
  );
  return (
    (timestamp === undefined
      ? history[0]
      : history.find((record) => Date.parse(record.completedAt) === Number(timestamp))) ||
    null
  );
}
