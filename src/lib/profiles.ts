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
  /** Instagram handle (no @). */
  instagram: string | null;
  /** Full linkedin.com/in|company/… URL. */
  linkedin: string | null;
  account_type: 'individual' | 'org';
  is_me: boolean;
  /** Private: others see only the friends and events they share with this person. */
  is_private: boolean;
  /** You see everything: it's you, a public profile, or you're a friend / accepted follower. */
  sees_all: boolean;
  /** An org we've checked (set by us in the database); shown with a tick. */
  verified: boolean;
  relation: Relation;
  /** You blocked them: the profile shows only Unblock. (If they blocked you, there's no profile.) */
  blocked_by_me: boolean;
  /** Friends (people) or followers (orgs) — the real number, even on private profiles. */
  followers_count: number;
  /** Events they host or go to that you're shown (see get_profile_events). */
  upcoming_count: number;
  past_count: number;
  /** Past events they were going to: all of yours; only public ones for anyone else. */
  attended_count: number;
  /** Their friends/followers you're friends with (or follow). */
  mutual_count: number;
  mutuals: { id: string; name: string; avatar_url: string | null }[];
};

/** null = no such (onboarded) account. */
export async function loadProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase.rpc('get_profile', { p_user: userId });
  if (error) throw error;
  return (data as unknown as Profile | null) ?? null;
}

/**
 * How you relate to someone. People become friends by request + accept; orgs are
 * followed instantly (private orgs: by request). 'requested' = you asked and they haven't answered yet;
 * 'incoming' = they asked you.
 */
export type Relation = 'me' | 'friends' | 'following' | 'requested' | 'incoming' | 'none';

/** "Followers" for orgs, "Friends" for people. */
export const followersLabel = (p: Pick<Profile, 'account_type'>) => (p.account_type === 'org' ? 'Followers' : 'Friends');

/** The button for a person/org you see, by relation. */
export function relationButton(relation: Relation, accountType: 'individual' | 'org') {
  if (accountType === 'org') {
    // Private orgs: following is a request they accept.
    if (relation === 'following') return { label: 'Following', variant: 'secondary' as const };
    if (relation === 'requested') return { label: 'Requested', variant: 'secondary' as const };
    if (relation === 'incoming') return { label: 'Accept request', variant: 'primary' as const };
    return { label: 'Follow', variant: 'primary' as const };
  }
  switch (relation) {
    case 'friends':
      return { label: 'Friends', variant: 'secondary' as const };
    case 'requested':
      return { label: 'Requested', variant: 'secondary' as const };
    case 'incoming':
      return { label: 'Accept request', variant: 'primary' as const };
    default:
      return { label: 'Add friend', variant: 'primary' as const };
  }
}

export type ProfileEvent = {
  id: string;
  title: string;
  date_time: string | null;
  ends_at: string | null;
  location: string | null;
  cover_image: string | null;
  /** They host it (otherwise they're going). */
  hosting: boolean;
  /** Past posts the owner hid from others (only the owner gets these). */
  hidden: boolean;
  /**
   * More photos after cover_image. Past posts follow the owner's memory (their chosen
   * photos, or cover + their own photos + the shared album); cover_image is the first.
   */
  album: string[];
  /**
   * Who went (past) / is going (upcoming): everyone incl. the host, and up to 5 faces
   * you may see (everyone if you're going / went, otherwise your friends/follows and the host).
   */
  host: { id: string; name: string; avatar_url: string | null } | null;
  went: { count: number; faces: { id: string; name: string; avatar_url: string | null }[] } | null;
};

/**
 * Events someone hosts or goes to: upcoming soonest first, past newest first.
 * Public profiles show what you can see; private ones only events you share.
 */
/** Archive / Upcoming pages: newest past first, soonest upcoming first. */
export const PROFILE_EVENTS_PAGE = 30;

export async function loadProfileEvents(
  userId: string,
  when: 'upcoming' | 'past',
  limit = PROFILE_EVENTS_PAGE,
  offset = 0,
): Promise<ProfileEvent[]> {
  const { data, error } = await supabase.rpc('get_profile_events', {
    p_user: userId,
    p_when: when,
    p_limit: limit,
    p_offset: offset,
  });
  if (error) throw error;
  return (data as unknown as ProfileEvent[]) ?? [];
}

/** Follow an org, or ask a person to be friends (accepts their request if they asked you). */
export async function follow(targetId: string): Promise<Relation> {
  const { data, error } = await supabase.rpc('follow_user', { p_target: targetId });
  if (error) throw error;
  markDataChanged();
  return data as Relation;
}

/** Unfollow an org, cancel a request, or remove a friend (from both sides). */
export async function unfollow(targetId: string): Promise<Relation> {
  const { data, error } = await supabase.rpc('unfollow_user', { p_target: targetId });
  if (error) throw error;
  markDataChanged();
  return data as Relation;
}

/** An org removes one of its followers (people use unfollow, which ends a friendship both ways). */
export async function removeFollower(followerId: string): Promise<void> {
  const { error } = await supabase.rpc('remove_follower', { p_follower: followerId });
  if (error) throw error;
  markDataChanged();
}

/** Accept or decline someone's friend request (declining removes it; they can ask again). */
export async function respondToRequest(requesterId: string, accept: boolean): Promise<Relation> {
  const { data, error } = await supabase.rpc('respond_to_request', { p_requester: requesterId, p_accept: accept });
  if (error) throw error;
  markDataChanged();
  return data as Relation;
}

export type Follower = {
  id: string;
  name: string;
  username: string | null;
  avatar_url: string | null;
  account_type: 'individual' | 'org';
  relation: Relation;
};

export async function loadFollowers(userId: string, limit = 50, offset = 0): Promise<Follower[]> {
  const { data, error } = await supabase.rpc('get_followers', { p_user: userId, p_limit: limit, p_offset: offset });
  if (error) throw error;
  return (data as unknown as Follower[]) ?? [];
}
