import * as AppleAuthentication from 'expo-apple-authentication';
import type { User } from '@supabase/supabase-js';
import { Platform } from 'react-native';

import { signOut } from './auth';
import { reportError } from './observe';
import { supabase } from './supabase';

/** Is this account linked to Sign in with Apple (and can this phone show Apple's sheet)? */
export const usesApple = (user: User | undefined) =>
  Platform.OS === 'ios' && !!user?.identities?.some((i) => i.provider === 'apple');

/**
 * Before deleting an Apple-linked account: confirm with Apple once more, then the server
 * (Edge Function apple-revoke) revokes Evlore's access to their Apple ID (App Store rule).
 * Returns false if they cancelled Apple's sheet. If Apple or our server fails, the
 * deletion still goes ahead — nobody should be stuck with an account — and it's reported.
 */
export async function revokeApple(): Promise<boolean> {
  let code: string | null;
  try {
    const credential = await AppleAuthentication.signInAsync({ requestedScopes: [] });
    code = credential.authorizationCode;
  } catch (e) {
    if ((e as { code?: string }).code === 'ERR_REQUEST_CANCELED') return false;
    reportError(e);
    return true;
  }
  if (code) {
    const { error } = await supabase.functions.invoke('apple-revoke', { body: { code } });
    if (error) reportError(error);
  }
  return true;
}

// Every bucket with a folder per user (event-payments: hosts' PayNow QR codes).
const BUCKETS = ['avatars', 'event-covers', 'event-media', 'event-payments'] as const;
const PAGE = 1000;

/** Every file in the user's own folder of a bucket (they may only list their own), page by page. */
async function ownFiles(bucket: string, userId: string) {
  const paths: string[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await supabase.storage.from(bucket).list(userId, { limit: PAGE, offset });
    if (error) throw error;
    paths.push(...(data ?? []).filter((f) => f.id).map((f) => `${userId}/${f.name}`));
    if (!data || data.length < PAGE) return paths;
  }
}

/**
 * Permanently deletes the signed-in account. Files are listed first, then the account
 * (which removes their events, RSVPs, follows and invites with it), then the files — so a
 * failed delete never leaves a live account with its photos gone. If removing a file fails
 * afterwards it's left for the storage clean-up job (pre-launch checklist).
 */
export async function deleteMyAccount(userId: string) {
  const files: [string, string[]][] = [];
  for (const bucket of BUCKETS) files.push([bucket, await ownFiles(bucket, userId)]);
  const { error } = await supabase.rpc('delete_my_account');
  if (error) throw error;
  for (const [bucket, paths] of files) {
    for (let i = 0; i < paths.length; i += PAGE) {
      await supabase.storage.from(bucket).remove(paths.slice(i, i + PAGE)).catch(() => {});
    }
  }
  await signOut();
}

/**
 * "Not you? Sign out" during onboarding (StartOverButton): the unfinished account is
 * deleted the same way, so signing in again starts from scratch. Only called while
 * onboarded_at is still empty. Apple access isn't revoked here (no Apple sheet on sign-out);
 * the next Apple sign-in simply makes a new account.
 */
export const discardUnfinishedAccount = deleteMyAccount;
