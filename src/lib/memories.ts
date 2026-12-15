import { markDataChanged } from './freshness';
import { pickAndUploadImages, THUMB_WIDTH, withThumbPath } from './images';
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
    pathFor: (i) => `${userId}/${eventId}-m${stamp}-${i}.m.jpg`,
    max: Math.min(max, 30),
    width: 1600,
    quality: 0.75,
    thumbWidth: THUMB_WIDTH,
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
  if (path) await supabase.storage.from('event-media').remove(withThumbPath(path));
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
/** Shown after deleting from your archive. */
export const RESTORE_HINT = 'Deleted from your archive. To bring it back, go to Settings → Your events.';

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

/** One photo on your memory page: the shared album plus your post-only photos. */
export type MemoryPagePhoto = {
  id: string;
  url: string;
  createdAt: string;
  /** You added it (to the album, or post-only). */
  mine: boolean;
  /** 'album' = shared with the event; 'post' = only on your post. */
  source: 'album' | 'post';
};

export type MemoryPage = {
  id: string;
  title: string;
  dateTime: string | null;
  endsAt: string | null;
  locationType: string | null;
  location: string | null;
  coverUrl: string | null;
  host: { id: string; name: string; avatar_url: string | null } | null;
  /** The host and everyone confirmed going. */
  went: { id: string; name: string; avatar_url: string | null }[];
  /** Newest first. */
  photos: MemoryPagePhoto[];
};

/** Your memory page of an event you hosted or went to (only ever your own). */
export async function loadMemoryPage(eventId: string, userId: string): Promise<MemoryPage | null> {
  const [{ data: e, error }, { data: album, error: albumError }, { data: own, error: ownError }, { data: going }] =
    await Promise.all([
      supabase
        .from('events')
        .select('id, title, date_time, ends_at, location, location_type, cover_image, host:users!events_host_id_fkey(id, name, avatar_url)')
        .eq('id', eventId)
        .maybeSingle(),
      supabase.from('media').select('id, url, uploader_id, created_at').eq('event_id', eventId).eq('type', 'photo'),
      supabase.from('memory_photos').select('id, url, created_at').eq('event_id', eventId).eq('user_id', userId),
      supabase.rpc('get_event_participants', { p_event_id: eventId }),
    ]);
  if (error) throw error;
  if (albumError) throw albumError;
  if (ownError) throw ownError;
  if (!e) return null;
  const guests = (going as unknown as MemoryPage['went'] | null) ?? [];
  const photos: MemoryPagePhoto[] = [
    ...(album ?? []).map((m) => ({ id: m.id, url: m.url, createdAt: m.created_at, mine: m.uploader_id === userId, source: 'album' as const })),
    ...(own ?? []).map((m) => ({ id: m.id, url: m.url, createdAt: m.created_at, mine: true, source: 'post' as const })),
  ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return {
    id: e.id,
    title: e.title,
    dateTime: e.date_time,
    endsAt: e.ends_at,
    locationType: e.location_type,
    location: e.location,
    coverUrl: e.cover_image,
    host: e.host,
    went: [...(e.host ? [e.host] : []), ...guests.filter((g) => g.id !== e.host?.id)],
    photos,
  };
}
