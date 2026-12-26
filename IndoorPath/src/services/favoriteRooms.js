import { personalStorage } from "./personalStorage.js";
import { scopedKey } from "../data/catalogSnapshot.js";
import { shallowRef } from "vue";
import { roomsByKey } from "../data/building.js";

const KEY = scopedKey("indoorpath-favorite-rooms-v1");
export const favoriteRooms = shallowRef([]);

function roomKey(room) {
  return `${room?.floor}:${room?.id}`;
}

function readSavedRooms() {
  const saved = personalStorage.getStorageSync(KEY);
  const keys = new Set(Array.isArray(saved) ? saved.map(roomKey) : []);
  return Array.from(keys, (key) => roomsByKey.get(key)).filter(Boolean);
}

export function refreshFavoriteRooms() {
  try {
    favoriteRooms.value = readSavedRooms();
    return true;
  } catch {
    // Keep the last known list when local storage is temporarily unavailable.
    return false;
  }
}

export function isFavoriteRoom(room) {
  const key = roomKey(room);
  return favoriteRooms.value.some((item) => roomKey(item) === key);
}

export function toggleFavoriteRoom(room) {
  const key = roomKey(room);
  const destination = roomsByKey.get(key);
  if (!destination) return false;
  const current = readSavedRooms();
  const next = current.some((item) => roomKey(item) === key)
    ? current.filter((item) => roomKey(item) !== key)
    : [destination, ...current];
  personalStorage.setStorageSync(
    KEY,
    next.map(({ floor, id }) => ({ floor, id })),
  );
  favoriteRooms.value = next;
  return true;
}
