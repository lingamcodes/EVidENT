import { markDataChanged } from './freshness';
import { pickAndUploadImage } from './images';
import { supabase } from './supabase';

export type ProfilePhoto = { id: string; url: string };

/**
 * Pick a photo and make it your main profile photo. Earlier photos stay in your
 * profile slideshow (the database adds each new avatar_url to profile_photos).
 * Square 1080px JPEG at 75%, stored at avatars/<userId>/photo-<ts>.jpg.
 * Returns the new URL, or null if the user cancelled.
 */
export async function addProfilePhoto(userId: string): Promise<string | null> {
  const url = await pickAndUploadImage({
    bucket: 'avatars',
    path: `${userId}/photo-${Date.now()}.jpg`,
    aspect: [1, 1],
    width: 1080,
    quality: 0.75,
  });
  if (!url) return null;
  await setMainPhoto(userId, url);
  return url;
}

export async function setMainPhoto(userId: string, url: string) {
  const { error } = await supabase.from('users').update({ avatar_url: url }).eq('id', userId);
  if (error) throw error;
  markDataChanged();
}

/** Remove a photo (the next newest becomes main if needed), then its file. */
export async function deleteProfilePhoto(photoId: string) {
  const { data: url, error } = await supabase.rpc('delete_profile_photo', { p_photo: photoId });
  if (error) throw error;
  markDataChanged();
  // .../storage/v1/object/public/avatars/<userId>/<file>.jpg?v=… → <userId>/<file>.jpg
  const path = String(url).split('/avatars/')[1]?.split('?')[0];
  if (path) await supabase.storage.from('avatars').remove([path]);
}
