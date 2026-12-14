import { markDataChanged } from './freshness';
import { pickAndUploadImages } from './images';
import { storagePath } from './media';
import { supabase } from './supabase';

/**
 * Your memory of a past event (Edit memory on your Archive posts): which photos your
 * post shows, whether it's hidden from others, and your own photos of it. Your
 * photos only appear on your post, never in the event's shared album.
 */
export type Memory = {
  hidden: boolean;
  /** Chosen photos in order; null = the default (all of them). */
  photos: string[] | null;
  /**
   * Everything the post can show: cover, your post-only photos, then the shared album.
   * mine = you uploaded it (post-only, or to the album), so you can remove it.
   */
  choices: { url: string; source: 'cover' | 'post' | 'album'; mine: boolean }[];
};

export async function loadMemory(eventId: string): Promise<Memory | null> {
  const { data, error } = await supabase.rpc('get_memory', { p_event: eventId });
  if (error) throw error;
  return data as unknown as Memory | null;
}

export async function saveMemory(eventId: string, hidden: boolean, photos: string[] | null) {
  const { error } = await supabase.rpc('save_memory', {
    p_event: eventId,
    p_hidden: hidden,
    // null = back to the default (the generated type doesn't know it's nullable).
    p_photos: photos as string[],
  });
  if (error) throw error;
  markDataChanged();
}

/** Pick photos from the phone and add them to your memory, one by one. Returns their URLs. */
export async function addMemoryPhotos(
  userId: string,
  eventId: string,
  max: number,
  onProgress?: (done: number, total: number) => void,
): Promise<string[]> {
  const stamp = Date.now();
  return pickAndUploadImages({
    bucket: 'event-media',
    pathFor: (i) => `${userId}/${eventId}-m${stamp}-${i}.jpg`,
    max: Math.min(max, 30),
    width: 1600,
    quality: 0.75,
    onUploaded: async (url) => {
      const { error } = await supabase.rpc('add_memory_photo', { p_event: eventId, p_url: url });
      if (error) throw error;
    },
    onProgress,
  }).finally(() => markDataChanged());
}

/** Remove one of your own (post-only) photos, file included. */
export async function deleteMemoryPhoto(eventId: string, url: string) {
  const { error } = await supabase.rpc('delete_memory_photo', { p_event: eventId, p_url: url });
  if (error) throw error;
  const path = storagePath(url);
  if (path) await supabase.storage.from('event-media').remove([path]);
  markDataChanged();
}

/**
 * Delete a past event for yourself: it leaves your profile and Archive (and your
 * post-only photos go); the event and everyone else's memories stay.
 */
export async function deleteFromArchive(eventId: string) {
  // Your photos are kept (nothing to remove), so restoring brings everything back.
  const { error } = await supabase.rpc('delete_from_archive', { p_event: eventId });
  if (error) throw error;
  markDataChanged();
}

/** An event on Settings → Your events (hosted or went; deleted ones can be restored). */
export type MyEventEntry = {
  id: string;
  title: string;
  date_time: string | null;
  ends_at: string | null;
  cover_image: string | null;
  hosting: boolean;
  /** Deleted from your archive (hidden from your profile and Archive). */
  deleted: boolean;
  /** Everyone who went (host + confirmed going) and up to 5 faces, friends first. */
  went: { count: number; faces: { id: string; name: string; avatar_url: string | null }[] } | null;
};

export const MY_EVENTS_PAGE = 30;

export async function loadMyAllEvents(offset = 0): Promise<MyEventEntry[]> {
  const { data, error } = await supabase.rpc('get_my_all_events', { p_limit: MY_EVENTS_PAGE, p_offset: offset });
  if (error) throw error;
  return (data ?? []) as unknown as MyEventEntry[];
}

/** Puts an event you deleted back on your profile and Archive. */
export async function restoreToArchive(eventId: string) {
  const { error } = await supabase.rpc('restore_to_archive', { p_event: eventId });
  if (error) throw error;
  markDataChanged();
}
