import { markDataChanged } from './freshness';
import { pickAndUploadImages } from './images';
import { supabase } from './supabase';

/**
 * An event's shared album (MVP feature 6): photos added by the host and guests going
 * (any time). They also show on attendees' Archive posts.
 */
export type EventPhoto = { id: string; url: string; uploaderId: string; createdAt: string };

/** Per person per event (matches the insert policy). */
export const MAX_EVENT_PHOTOS = 100;
const BUCKET = 'event-media';

export async function loadEventPhotos(eventId: string): Promise<EventPhoto[]> {
  const { data, error } = await supabase
    .from('media')
    .select('id, url, uploader_id, created_at')
    .eq('event_id', eventId)
    .eq('type', 'photo')
    .order('created_at');
  if (error) throw error;
  return data.map((m) => ({ id: m.id, url: m.url, uploaderId: m.uploader_id, createdAt: m.created_at }));
}

/** Pick photos from the phone and add them to the album. Returns how many were added. */
export async function addEventPhotos(userId: string, eventId: string, max: number): Promise<number> {
  const stamp = Date.now();
  const urls = await pickAndUploadImages({
    bucket: BUCKET,
    pathFor: (i) => `${userId}/${eventId}-${stamp}-${i}.jpg`,
    max: Math.min(max, 30),
    width: 1600,
    quality: 0.75,
  });
  if (!urls.length) return 0;
  const { error } = await supabase
    .from('media')
    .insert(urls.map((url) => ({ event_id: eventId, uploader_id: userId, type: 'photo' as const, url })));
  if (error) {
    await supabase.storage.from(BUCKET).remove(urls.map(storagePath).filter((p): p is string => !!p));
    throw error;
  }
  markDataChanged();
  return urls.length;
}

/** Remove a photo (yours, or any on your event as host). Your own file is deleted too. */
export async function deleteEventPhoto(photo: EventPhoto, userId: string) {
  const { error } = await supabase.from('media').delete().eq('id', photo.id);
  if (error) throw error;
  const path = storagePath(photo.url);
  if (photo.uploaderId === userId && path) await supabase.storage.from(BUCKET).remove([path]);
  markDataChanged();
}

/** "…/object/public/event-media/<user>/<file>.jpg?v=1" → "<user>/<file>.jpg". */
function storagePath(url: string) {
  const marker = `/object/public/${BUCKET}/`;
  const i = url.indexOf(marker);
  return i < 0 ? null : url.slice(i + marker.length).split('?')[0];
}
