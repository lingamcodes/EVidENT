import { markDataChanged } from './freshness';
import { pickAndUploadImages } from './images';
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
  /** Everything the post can show: cover, your photos, then the shared album. */
  choices: { url: string; mine: boolean }[];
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

/** Pick photos from the phone and add them to your memory. Returns their URLs. */
export async function addMemoryPhotos(userId: string, eventId: string, max: number): Promise<string[]> {
  const stamp = Date.now();
  const urls = await pickAndUploadImages({
    bucket: 'event-media',
    pathFor: (i) => `${userId}/${eventId}-${stamp}-${i}.jpg`,
    max,
    width: 1600,
    quality: 0.75,
  });
  for (const url of urls) {
    const { error } = await supabase.rpc('add_memory_photo', { p_event: eventId, p_url: url });
    if (error) throw error;
  }
  if (urls.length) markDataChanged();
  return urls;
}
