import type { Href } from 'expo-router';

import { markDataChanged } from './freshness';
import { supabase } from './supabase';

/* Block & report. Blocking hides both people from each other everywhere (the
 * database enforces it) and removes follows; reports go to a review queue. */

export async function blockUser(myId: string, userId: string) {
  const { error } = await supabase.from('blocks').insert({ blocker_id: myId, blocked_id: userId });
  if (error && error.code !== '23505') throw error;
  markDataChanged();
}

export async function unblockUser(myId: string, userId: string) {
  const { error } = await supabase.from('blocks').delete().eq('blocker_id', myId).eq('blocked_id', userId);
  if (error) throw error;
  markDataChanged();
}

export type BlockedPerson = { id: string; name: string; username: string | null; avatar_url: string | null };

export async function loadBlocked(myId: string): Promise<BlockedPerson[]> {
  const { data, error } = await supabase
    .from('blocks')
    .select('created_at, user:users!blocks_blocked_id_fkey(id, name, username, avatar_url)')
    .eq('blocker_id', myId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((r) => r.user).filter((u): u is BlockedPerson => !!u);
}

export const REPORT_REASONS = [
  { key: 'spam', label: 'Spam or scam' },
  { key: 'harassment', label: 'Harassment or bullying' },
  { key: 'inappropriate', label: 'Inappropriate content' },
  // Events only: a photo in the event's album.
  { key: 'photo', label: 'Inappropriate photo' },
  { key: 'impersonation', label: 'Pretending to be someone else' },
  { key: 'safety', label: 'Safety concern' },
  { key: 'other', label: 'Something else' },
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number]['key'];

export async function sendReport(
  myId: string,
  target: { userId?: string; eventId?: string; photo?: string },
  reason: ReportReason,
  details: string,
) {
  const { error } = await supabase.from('reports').insert({
    reporter_id: myId,
    target_user_id: target.userId ?? null,
    target_event_id: target.eventId ?? null,
    target_photo: target.photo ?? null,
    reason,
    details: details.trim() || null,
  });
  if (error) throw error;
}

/** The report screen for a person or an event. */
/**
 * The report screen. A post = someone's memory of an event (userId + eventId); a photo =
 * one photo (its url) in an event's album or on someone's post.
 */
export const reportHref = (target: { userId?: string; eventId?: string; photo?: string; post?: boolean; name: string }) => {
  // (Built by hand: React Native's URLSearchParams can't set values.)
  const parts = [
    target.userId && `user=${encodeURIComponent(target.userId)}`,
    target.eventId && `event=${encodeURIComponent(target.eventId)}`,
    target.photo && `photo=${encodeURIComponent(target.photo)}`,
    target.post && 'post=1',
    `name=${encodeURIComponent(target.name)}`,
  ].filter(Boolean);
  return `/report?${parts.join('&')}` as Href;
};
