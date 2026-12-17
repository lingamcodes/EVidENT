import type { Href } from 'expo-router';

import { markDataChanged } from './freshness';
import { supabase } from './supabase';

/**
 * Host announcements on an event: one-way updates, no replies (in-app chat is out
 * of scope). RLS: readable by anyone who can see the event; only the host posts,
 * edits or deletes.
 */

/** Longest announcement the composer accepts. */
export const ANNOUNCEMENT_MAX = 1000;
/** Show "N characters left" once this few are left. */
export const ANNOUNCEMENT_HINT_AT = 100;

export type Announcement = {
  id: string;
  content: string;
  created_at: string;
  poster: { id: string; name: string; avatar_url: string | null } | null;
};

/** The host's "Post an update" screen. */
export const announceHref = (eventId: string) => `/events/${eventId}/announce` as Href;

/** An event's announcements, newest first. */
export async function loadAnnouncements(eventId: string): Promise<Announcement[]> {
  const { data, error } = await supabase
    .from('announcements')
    .select('id, content, created_at, poster:users!announcements_posted_by_fkey(id, name, avatar_url)')
    .eq('event_id', eventId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data as unknown as Announcement[];
}

export async function postAnnouncement(eventId: string, userId: string, content: string): Promise<void> {
  const text = content.trim();
  if (!text) throw new Error('Write something first.');
  if (text.length > ANNOUNCEMENT_MAX) throw new Error(`Keep it under ${ANNOUNCEMENT_MAX} characters.`);
  const { error } = await supabase.from('announcements').insert({ event_id: eventId, posted_by: userId, content: text });
  if (error) throw error;
  markDataChanged();
}

export async function deleteAnnouncement(id: string): Promise<void> {
  const { error } = await supabase.from('announcements').delete().eq('id', id);
  if (error) throw error;
  markDataChanged();
}
