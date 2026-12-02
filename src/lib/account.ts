import { signOut } from './auth';
import { supabase } from './supabase';

/** Every file in the user's own folder of a bucket (they may only list their own). */
async function ownFiles(bucket: string, userId: string) {
  const { data } = await supabase.storage.from(bucket).list(userId, { limit: 1000 });
  return (data ?? []).filter((f) => f.id).map((f) => `${userId}/${f.name}`);
}

/**
 * Permanently deletes the signed-in account: photos first (Storage API), then the
 * account itself, which removes their events, RSVPs, follows and invites with it.
 */
export async function deleteMyAccount(userId: string) {
  for (const bucket of ['avatars', 'event-covers', 'event-media']) {
    const paths = await ownFiles(bucket, userId);
    if (paths.length) await supabase.storage.from(bucket).remove(paths);
  }
  const { error } = await supabase.rpc('delete_my_account');
  if (error) throw error;
  await signOut();
}
