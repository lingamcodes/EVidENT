import Constants from 'expo-constants';
import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';

import { supabase } from './supabase';

/**
 * "Please update": the database holds the oldest app version still allowed
 * (app_config.min_version). Older apps show the update screen instead of the app.
 * Raise it only when an old app would break (e.g. a database change it can't handle):
 *   update public.app_config set min_version = '1.2.0';
 */

/** This app's version (app.json "version"). */
export const appVersion = () => Constants.expoConfig?.version ?? '0.0.0';

/** "1.2.0" < "1.10.0": compares each number in turn. */
export function isOlder(version: string, than: string) {
  const a = version.split('.').map((n) => parseInt(n, 10) || 0);
  const b = than.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) < (b[i] ?? 0);
  }
  return false;
}

async function updateRequired() {
  const { data, error } = await supabase.from('app_config').select('min_version').maybeSingle();
  // Can't tell (offline, table not there yet): let the app run.
  if (error || !data) return false;
  return isOlder(appVersion(), data.min_version);
}

/** Checks on start and whenever the app comes back to the front (at most every 10 minutes). */
export function useUpdateRequired() {
  const [required, setRequired] = useState(false);
  useEffect(() => {
    let last = 0;
    const check = () => {
      if (Date.now() - last < 10 * 60 * 1000) return;
      last = Date.now();
      updateRequired().then(setRequired, () => {});
    };
    check();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && check());
    return () => sub.remove();
  }, []);
  return required;
}

/** The store page to update from (EXPO_PUBLIC_IOS_STORE_URL / EXPO_PUBLIC_ANDROID_STORE_URL), once the app is listed. */
export const storeUrl = () =>
  (Platform.OS === 'ios' ? process.env.EXPO_PUBLIC_IOS_STORE_URL : process.env.EXPO_PUBLIC_ANDROID_STORE_URL)?.trim() || null;
