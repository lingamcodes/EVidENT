import { useSyncExternalStore } from 'react';

/** Whether Home has its lists on screen yet this launch: the opening animation waits for it. */
let ready = false;
const listeners = new Set<() => void>();

/** Home calls this once your events and invites are in (fresh, saved or failed). */
export function markHomeReady() {
  if (ready) return;
  ready = true;
  listeners.forEach((l) => l());
}

export function useHomeReady() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => ready,
  );
}
