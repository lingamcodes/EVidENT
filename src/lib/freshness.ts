/**
 * Screens that reload on focus (Home) skip the reload if they loaded under
 * RELOAD_AFTER ago — unless the app changed data since (RSVP, event saved,
 * invite sent…), which every write in src/lib calls markDataChanged() for.
 */
const RELOAD_AFTER = 30_000;
let changedAt = 0;

export const markDataChanged = () => {
  changedAt = Date.now();
};

/** `loadedAt` = when the screen last loaded (0 = never). */
export const needsReload = (loadedAt: number) =>
  !loadedAt || changedAt >= loadedAt || Date.now() - loadedAt > RELOAD_AFTER;
