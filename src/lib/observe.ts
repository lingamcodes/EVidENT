import Constants, { ExecutionEnvironment } from 'expo-constants';
import type { ComponentType } from 'react';

/**
 * Crash and performance reports (EAS Observe). It's native code that Expo Go doesn't
 * have, so it loads only in our own builds; in Expo Go everything here does nothing.
 * Reports appear at expo.dev → project → Observe. Never put personal details in them.
 */
type ObserveLib = typeof import('expo-observe');

const lib: ObserveLib | null =
  Constants.executionEnvironment === ExecutionEnvironment.StoreClient ? null : require('expo-observe');

// Development builds send reports too, tagged "development", so they can be checked
// while testing. Filter the dashboard by environment to see only real users.
lib?.Observe.configure({
  environment: __DEV__ ? 'development' : 'production',
  dispatchInDebug: true,
});

/** Wraps the root layout so start-up time and crashes are measured. */
export function observeRoot(Root: ComponentType<Record<string, unknown>>) {
  return lib ? lib.ObserveRoot.wrap(Root) : Root;
}

/** Marks the app as ready to use (first screen shown). Only the first call counts. */
export function markReady() {
  lib?.AppMetrics.markInteractive();
}

/** Records an error the app caught and recovered from. */
export function reportError(error: unknown) {
  lib?.Observe.reportError(error);
}
