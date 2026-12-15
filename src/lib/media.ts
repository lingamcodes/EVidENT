import { markDataChanged } from './freshness';
import { pickAndUploadImages, THUMB_WIDTH, withThumbPath } from './images';
import { supabase } from './supabase';

/**
 * An event's shared album (MVP feature 6): photos added by the host and guests going
 * (any time). They also show on attendees' Archive posts.
 */
export type EventPhoto = {
  id: string;
  url: string;
  uploaderId: string;
  createdAt: string;
  /** false = a guest's photo the host hasn't reviewed yet (host sees "New"). */
  reviewed: boolean;
  /** Who added it (null if you can't see them, e.g. a block). */
  uploader: { name: string; avatarUrl: string | null } | null;
};

/** Per person per event, album uploads + post-only photos together (matches the database). */
export const MAX_EVENT_PHOTOS = 50;
const BUCKET = 'event-media';

export async function loadEventPhotos(eventId: string): Promise<EventPhoto[]> {
  const { data, error } = await supabase
    .from('media')
    .select('id, url, uploader_id, created_at, reviewed_at, uploader:users!media_uploader_id_fkey(name, avatar_url)')
    .eq('event_id', eventId)
    .eq('type', 'photo')
    .order('created_at');
  if (error) throw error;
  return data.map((m) => ({
    id: m.id,
    url: m.url,
    uploaderId: m.uploader_id,
    createdAt: m.created_at,
    reviewed: m.reviewed_at !== null,
    uploader: m.uploader ? { name: m.uploader.name, avatarUrl: m.uploader.avatar_url } : null,
  }));
}

/** Your photos of this event, album + post-only together (the limit counts both). */
export async function loadMyPhotoCount(eventId: string): Promise<number> {
  const { data, error } = await supabase.rpc('my_event_photo_count', { p_event: eventId });
  if (error) throw error;
  return Number(data ?? 0);
}

/** Pick photos from the phone and add them to the album, one by one. Returns how many were added. */
export async function addEventPhotos(
  userId: string,
  eventId: string,
  max: number,
  onProgress?: (done: number, total: number) => void,
): Promise<number> {
  const stamp = Date.now();
  const urls = await pickAndUploadImages({
    bucket: BUCKET,
    pathFor: (i) => `${userId}/${eventId}-${stamp}-${i}.m.jpg`,
    max: Math.min(max, 30),
    width: 1600,
    quality: 0.75,
    thumbWidth: THUMB_WIDTH,
    onUploaded: async (url) => {
      const { error } = await supabase
        .from('media')
        .insert({ event_id: eventId, uploader_id: userId, type: 'photo', url });
      // Refused by the rules: almost always the 50-photo limit.
      if (error?.code === '42501') throw new Error(`You can add up to ${MAX_EVENT_PHOTOS} photos per event.`);
      if (error) throw error;
    },
    onProgress,
  }).finally(() => markDataChanged());
  return urls.length;
}

/** Host: keep guests' new photos (these ids, or all of them). They stay; "New" goes. */
export async function keepEventPhotos(eventId: string, ids?: string[]) {
  const { error } = await supabase.rpc('keep_event_photos', { p_event: eventId, p_ids: ids });
  if (error) throw error;
  markDataChanged();
}

/** Remove a photo you added to an event's album, by its URL (Edit memory). */
export async function deleteMyAlbumPhoto(eventId: string, userId: string, url: string) {
  const { data, error } = await supabase
    .from('media')
    .delete()
    .eq('event_id', eventId)
    .eq('uploader_id', userId)
    .eq('url', url)
    .select('id');
  if (error) throw error;
  if (!data.length) throw new Error('Photo not found');
  const path = storagePath(url);
  if (path) await supabase.storage.from(BUCKET).remove(withThumbPath(path));
  markDataChanged();
}

/** After leaving an event (the database removes your album photos), delete their files. */
export async function removeMyEventPhotoFiles(urls: string[]) {
  const paths = urls.map(storagePath).filter((p): p is string => !!p).flatMap(withThumbPath);
  if (paths.length) await supabase.storage.from(BUCKET).remove(paths);
}

/** Remove a photo (yours, or any on your event as host). Your own file is deleted too. */
export async function deleteEventPhoto(photo: EventPhoto, userId: string) {
  const { error } = await supabase.from('media').delete().eq('id', photo.id);
  if (error) throw error;
  const path = storagePath(photo.url);
  if (photo.uploaderId === userId && path) await supabase.storage.from(BUCKET).remove(withThumbPath(path));
  markDataChanged();
}

/** "…/object/public/event-media/<user>/<file>.jpg?v=1" → "<user>/<file>.jpg". */
export function storagePath(url: string) {
  const marker = `/object/public/${BUCKET}/`;
  const i = url.indexOf(marker);
  return i < 0 ? null : url.slice(i + marker.length).split('?')[0];
}
