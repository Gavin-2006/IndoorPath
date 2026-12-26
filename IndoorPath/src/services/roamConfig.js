import { status } from "./passages.js";
import { computed, shallowRef } from "vue";
import { effectiveRoam } from "./roamFloors.js";
import { apiRoot, get, liveCatalog } from "./catalogSync.js";
import { buildingId, scopedKey } from "../data/catalogSnapshot.js";

const key = scopedKey("indoorpath-walk-v3");
function surveyDoors(config) {
  if (buildingId !== "shuangli") return config;
  const numbers = {
    6814: "6816",
    6816: "6818",
    6815: "6817",
    6817: "6819",
    6819: "6821",
  };
  const doors = {};
  for (const [key, edit] of Object.entries(config.doors)) {
    const [floor, id] = key.split("/");
    const rename = (value) =>
      floor === "8"
        ? value.replace(/^681[45679](?=-2$|$)/, (n) => numbers[n])
        : floor === "5" && value === "west-utility"
          ? "西6510"
          : value;
    doors[floor + "/" + rename(id)] = edit?.target
      ? { ...edit, target: rename(edit.target) }
      : edit;
  }
  return { ...config, doors };
}
function oldSurveySettings(config) {
  if (buildingId !== "shuangli") return config;
  const changes = { 6712: "6710", 6714: "6712", 6716: "6714" };
  const rename = (id) => id?.replace(/^671[246](?=-2$|$)/, (code) => changes[code]);
  const doors = {};
  for (const [key, door] of Object.entries(config.doors)) {
    if (!key.startsWith("7/")) doors[key] = door;
    else if (key !== "7/6713-2" && door) {
      doors["7/" + rename(key.slice(2))] = door.target
        ? { ...door, target: rename(door.target) }
        : door;
    }
  }
  return { ...config, doors };
}
// The former second entrance of 西6502 now has its own surveyed plate.
function archiveDoor(config) {
  const old = "5/西6502-2";
  if (buildingId !== "shuangli" || !config.doors[old]) return config;
  const doors = { ...config.doors };
  doors["5/西6504"] ??= doors[old];
  delete doors[old];
  for (const [id, edit] of Object.entries(doors)) {
    if (id.startsWith("5/") && edit?.target === "西6502-2")
      doors[id] = { ...edit, target: "西6504" };
  }
  return { ...config, doors };
}
function valid(c) {
  return (
    Number.isSafeInteger(c?.revision) &&
    c.revision >= 0 &&
    Array.isArray(c.closedFloors) &&
    Array.isArray(c.closedLinks) &&
    c.doors &&
    typeof c.doors === "object"
  );
}
function read() {
  try {
    const c = uni.getStorageSync(key);
    if (valid(c)) return c;
    const old = uni.getStorageSync(scopedKey("indoorpath-walk-v2"));
    if (valid(old)) return surveyDoors(archiveDoor(old));
    const previous = uni.getStorageSync(scopedKey("indoorpath-walk-v1"));
    if (valid(previous)) return surveyDoors(archiveDoor(oldSurveySettings(previous)));
  } catch {
    /* No device cache during prerendering. */
  }
  return { revision: 0, closedFloors: [], closedLinks: [], doors: {} };
}
const settings = shallowRef(read());
export const roamConfig = computed(() =>
  effectiveRoam(settings.value, liveCatalog.value, status.value?.closed),
);
let generation = 0;
export async function syncRoam(base = apiRoot(), fetch = get) {
  if (!base || buildingId !== "shuangli") return;
  const id = ++generation;
  try {
    const c = await fetch(base + "/roam");
    if (id !== generation || !valid(c) || c.revision <= roamConfig.value.revision) return;
    settings.value = c;
    uni.setStorageSync(key, c);
  } catch {
    /* The last known walk model also works offline. */
  }
}
