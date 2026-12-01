import type { Href } from 'expo-router';

import { markDataChanged } from './freshness';
import { supabase } from './supabase';

export const profileHref = (userId: string) => `/profile/${userId}` as Href;
export const followersHref = (userId: string) => `/profile/${userId}/followers` as Href;

export type Profile = {
  id: string;
  name: string;
  username: string | null;
  avatar_url: string | null;
  bio: string | null;
  city: string | null;
  account_type: 'individual' | 'org';
  is_me: boolean;
  is_following: boolean;
  /** You blocked them: the profile shows only Unblock. (If they blocked you, there's no profile.) */
  blocked_by_me: boolean;
  followers_count: number;
  /** Only events you can see (public, or private ones you're part of). */
  upcoming_count: number;
  past_count: number;
  /** Past events they were going to: all of yours; only public ones for anyone else. */
  attended_count: number;
  /** People you follow who follow this profile ("Followed by N friends"). */
  mutual_count: number;
  mutuals: { id: string; name: string; avatar_url: string | null }[];
};

/** null = no such (onboarded) account. */
export async function loadProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase.rpc('get_profile', { p_user: userId });
  if (error) throw error;
  return (data as unknown as Profile | null) ?? null;
}

/** "Followers" for orgs, "Friends" for people — same number. */
export const followersLabel = (p: Pick<Profile, 'account_type'>) => (p.account_type === 'org' ? 'Followers' : 'Friends');

export type ProfileEvent = {
  id: string;
  title: string;
  date_time: string | null;
  ends_at: string | null;
  location: string | null;
  cover_image: string | null;
};

/** A host's published events you can see (RLS decides): upcoming soonest first, past newest first. */
export async function loadProfileEvents(userId: string, when: 'upcoming' | 'past', limit = 60): Promise<ProfileEvent[]> {
  const now = new Date().toISOString();
  let q = supabase
    .from('events')
    .select('id, title, date_time, ends_at, location, cover_image')
    .eq('host_id', userId)
    .eq('status', 'published')
    .limit(limit);
  // Ongoing events (started, not ended) count as upcoming, like the counts do.
  q =
    when === 'upcoming'
      ? q.or(`ends_at.gte.${now},and(ends_at.is.null,date_time.gte.${now})`).order('date_time', { ascending: true })
      : q.or(`ends_at.lt.${now},and(ends_at.is.null,date_time.lt.${now})`).order('date_time', { ascending: false });
  const { data, error } = await q;
  if (error) throw error;
  return data ?? [];
}

export async function follow(myId: string, targetId: string) {
  const { error } = await supabase.from('follows').insert({ follower_id: myId, target_id: targetId });
  // Already following (double tap) is fine.
  if (error && error.code !== '23505') throw error;
  markDataChanged();
}

export async function unfollow(myId: string, targetId: string) {
  const { error } = await supabase.from('follows').delete().eq('follower_id', myId).eq('target_id', targetId);
  if (error) throw error;
  markDataChanged();
}

export type Follower = {
  id: string;
  name: string;
  username: string | null;
  avatar_url: string | null;
  account_type: 'individual' | 'org';
  /** You follow them back. */
  i_follow: boolean;
};

export async function loadFollowers(userId: string, limit = 50, offset = 0): Promise<Follower[]> {
  const { data, error } = await supabase.rpc('get_followers', { p_user: userId, p_limit: limit, p_offset: offset });
  if (error) throw error;
  return (data as unknown as Follower[]) ?? [];
}
