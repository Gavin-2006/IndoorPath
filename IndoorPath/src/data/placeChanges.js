import { bindCatalog } from "./catalogSnapshot.js";
// Publish confirmed changes here with each directory update, oldest first.
// Each release increments revision. Keys are "floor:roomId". Each entry has
// {revision, from, kind, to?, note}. Use updated, moved or deleted. The note
// is shared between the building update list and affected trips.
export let placeChanges;
bindCatalog((catalog) => {
  placeChanges = catalog?.changes ?? [];
});
