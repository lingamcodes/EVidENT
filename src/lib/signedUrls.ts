import { useEffect, useState } from 'react';

import { supabase } from './supabase';

/**
 * Event photos ('event-media' bucket) are private files (2026-12-16). The database still
 * stores each photo's address as ".../object/public/event-media/<path>" — that's its id —
 * but opening the file needs a signed link, which only works for people allowed to see
 * the photo. Anything else (covers, profile photos, outside links) is shown as it is.
 *
 * Links are asked for in batches (one request for a whole grid) and reused until shortly
 * before they expire. Show them with `cacheKey: url` so the phone's image cache keeps
 * the picture across new links.
 */

const BUCKET = 'event-media';
const MARKER = `/object/public/${BUCKET}/`;
const LIFETIME_S = 60 * 60;
/** Ask again 10 minutes before a link runs out. */
const RENEW_MS = (LIFETIME_S - 10 * 60) * 1000;

/** The file's path in the private bucket, or null if the address isn't a private photo. */
export function privatePhotoPath(url: string | null | undefined): string | null {
  if (!url) return null;
  const i = url.indexOf(MARKER);
  return i < 0 ? null : url.slice(i + MARKER.length).split('?')[0];
}

type Entry = { signed: string | null; at: number };
const cache = new Map<string, Entry>();
const waiting = new Map<string, ((signed: string | null) => void)[]>();
let flushQueued = false;

function flush() {
  flushQueued = false;
  const paths = [...waiting.keys()];
  if (!paths.length) return;
  const callbacks = new Map(waiting);
  waiting.clear();
  const done = (path: string, signed: string | null) => {
    // Not allowed (or gone): remembered briefly, so a grid doesn't ask again and again.
    cache.set(path, { signed, at: signed ? Date.now() : Date.now() - RENEW_MS + 60_000 });
    callbacks.get(path)?.forEach((cb) => cb(signed));
  };
  supabase.storage
    .from(BUCKET)
    .createSignedUrls(paths, LIFETIME_S)
    .then(({ data, error }) => {
      if (error || !data) return paths.forEach((p) => done(p, null));
      const byPath = new Map(data.map((d) => [d.path, d.error ? null : d.signedUrl]));
      paths.forEach((p) => done(p, byPath.get(p) ?? null));
    }, () => paths.forEach((p) => done(p, null)));
}

function fresh(path: string) {
  const hit = cache.get(path);
  return hit && Date.now() - hit.at < RENEW_MS ? hit : null;
}

/** A link that opens this photo now (signed if it's private), or null if it can't be opened. */
export function signedPhotoUrl(url: string): Promise<string | null> {
  const path = privatePhotoPath(url);
  if (!path) return Promise.resolve(url);
  const hit = fresh(path);
  if (hit) return Promise.resolve(hit.signed);
  return new Promise((resolve) => {
    waiting.set(path, [...(waiting.get(path) ?? []), resolve]);
    if (!flushQueued) {
      flushQueued = true;
      // Every photo asked for in the same moment (one render of a grid) goes in one request.
      setTimeout(flush, 0);
    }
  });
}

/** For <Image source>: the address to show (null while a private link is on its way). */
export function useSignedUri(url: string | null | undefined): string | null {
  const path = privatePhotoPath(url);
  const initial = !url ? null : !path ? url : (fresh(path)?.signed ?? null);
  const [state, setState] = useState<{ url: string | null | undefined; signed: string | null }>({ url, signed: initial });
  useEffect(() => {
    if (!url || !path) return;
    let live = true;
    signedPhotoUrl(url).then((signed) => live && setState({ url, signed }));
    return () => {
      live = false;
    };
  }, [url, path]);
  if (!url) return null;
  if (!path) return url;
  return state.url === url ? state.signed : initial;
}

/** Image source for a photo address: a signed link when private, cached under the stable address. */
export function photoSource(url: string, signed: string | null) {
  return signed ? { uri: signed, cacheKey: privatePhotoPath(url) ?? url } : null;
}
