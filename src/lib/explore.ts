import { categoryLabel, weekendRange } from './categories';
import { supabase } from './supabase';
import type { Relation } from './profiles';

/**
 * Explore tab: search people / orgs / public events, public events this week,
 * and orgs you don't follow yet. Plain queries under the existing RLS
 * (users rows are readable unless blocked; events through can_view_event).
 * Only PUBLIC, published events show here — no discovery of private ones.
 *
 * Event lists (For you, On this week, filters) come from get_explore_events: rules-based,
 * never AI — friends going, hosts you follow, categories of events you went to — and every
 * suggestion says why ("Rachel + 2 friends going").
 */

export type ExplorePerson = {
  id: string;
  name: string;
  username: string | null;
  avatar_url: string | null;
  bio: string | null;
  account_type: 'individual' | 'org';
  relation: Relation;
  /** Orgs to follow: "Music · 3 friends follow". */
  reason?: string;
};

type Face = { id: string; name: string; avatar_url: string | null };

/** An upcoming public event with why it might suit you (get_explore_events). */
export type ExploreEvent = {
  id: string;
  title: string;
  date_time: string;
  ends_at: string | null;
  location: string | null;
  location_type: string;
  cover_image: string | null;
  categories: string[];
  tags: string[];
  cost: number | null;
  host: Face | null;
  going_count: number;
  friends_count: number;
  /** Up to 3 people you follow who are going. */
  friends: Face[];
  host_followed: boolean;
  /** A past event of yours sharing a category. */
  because: string | null;
  /** You're invited and haven't answered yet ("Invited" tag). */
  invited: boolean;
};

/** Search results: just what an event card needs. */
export type SearchEvent = {
  id: string;
  title: string;
  date_time: string | null;
  ends_at: string | null;
  location: string | null;
  cover_image: string | null;
  host: { id: string; name: string; avatar_url: string | null } | null;
  /** You're invited and haven't answered yet. */
  invited?: boolean;
};

const PERSON_COLS = 'id, name, username, avatar_url, bio, account_type';
const EVENT_COLS =
  'id, title, date_time, ends_at, location, cover_image, host:users!events_host_id_fkey(id, name, avatar_url)';

/** Strips characters that would break a PostgREST `or` filter (incl. quotes) or act as wildcards. */
const clean = (q: string) => q.trim().replace(/[%_,()*\\"“”:]/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * Your relation to each person, from the follows rows you can read (yours, both ways).
 * Same rules as the server's private.relation: your accepted follow = "following" for an
 * org, "friends" for a person; any other row of yours = "requested"; their pending
 * request = "incoming".
 */
async function relationsFor(myId: string, people: { id: string; account_type: 'individual' | 'org' }[]): Promise<Map<string, Relation>> {
  const ids = people.map((p) => p.id);
  const map = new Map<string, Relation>();
  if (ids.length === 0) return map;
  const [out, inc] = await Promise.all([
    supabase.from('follows').select('target_id, status').eq('follower_id', myId).in('target_id', ids),
    supabase.from('follows').select('follower_id, status').eq('target_id', myId).in('follower_id', ids),
  ]);
  if (out.error) throw out.error;
  if (inc.error) throw inc.error;
  const outgoing = new Map(out.data.map((r) => [r.target_id, r.status]));
  const incoming = new Map(inc.data.map((r) => [r.follower_id, r.status]));
  for (const { id, account_type } of people) {
    const o = outgoing.get(id);
    const i = incoming.get(id);
    if (o === 'accepted') map.set(id, account_type === 'org' ? 'following' : 'friends');
    else if (o) map.set(id, 'requested');
    else if (i === 'pending') map.set(id, 'incoming');
    else map.set(id, 'none');
  }
  return map;
}

async function withRelations(myId: string, rows: Omit<ExplorePerson, 'relation'>[]): Promise<ExplorePerson[]> {
  const relations = await relationsFor(myId, rows);
  return rows.map((r) => ({ ...r, relation: relations.get(r.id) ?? 'none' }));
}

/** People and orgs whose name or username matches. */
export async function searchPeople(myId: string, query: string, limit = 20): Promise<ExplorePerson[]> {
  const q = clean(query).replace(/^@/, '');
  if (!q) return [];
  const { data, error } = await supabase
    .from('users')
    .select(PERSON_COLS)
    .not('onboarded_at', 'is', null)
    .neq('id', myId)
    .or(`name.ilike.%${q}%,username.ilike.%${q}%`)
    .order('name')
    .limit(limit);
  if (error) throw error;
  return withRelations(myId, data as Omit<ExplorePerson, 'relation'>[]);
}

/** Upcoming public events whose title or place matches. */
export async function searchEvents(myId: string, query: string, limit = 20): Promise<SearchEvent[]> {
  const q = clean(query);
  if (!q) return [];
  const { data, error } = await supabase
    .from('events')
    .select(EVENT_COLS)
    .eq('status', 'published')
    .eq('visibility', 'public')
    .gte('date_time', new Date().toISOString())
    .or(`title.ilike.%${q}%,location.ilike.%${q}%`)
    .order('date_time')
    .limit(limit);
  if (error) throw error;
  const rows = data as unknown as SearchEvent[];
  // Invited and not answered yet: your own invites and RSVPs are readable.
  const ids = rows.map((r) => r.id);
  if (!ids.length) return rows;
  const [{ data: inv }, { data: answered }] = await Promise.all([
    supabase.from('event_invites').select('event_id').eq('invitee_id', myId).in('event_id', ids),
    supabase.from('rsvps').select('event_id').eq('user_id', myId).in('event_id', ids),
  ]);
  const replied = new Set((answered ?? []).map((r) => r.event_id));
  const invited = new Set((inv ?? []).map((r) => r.event_id).filter((id) => !replied.has(id)));
  return rows.map((r) => ({ ...r, invited: invited.has(r.id) }));
}

const DAY_MS = 24 * 60 * 60 * 1000;

async function exploreEvents(args: {
  from?: Date;
  to?: Date | null;
  categories?: string[];
  tag?: string | null;
  free?: boolean;
  order: 'date' | 'friends' | 'score';
  limit?: number;
}): Promise<ExploreEvent[]> {
  const { data, error } = await supabase.rpc('get_explore_events', {
    p_from: (args.from ?? new Date()).toISOString(),
    p_to: args.to ? args.to.toISOString() : undefined,
    p_categories: args.categories ?? [],
    p_tag: args.tag ?? undefined,
    p_free: args.free ?? false,
    p_order: args.order,
    p_limit: args.limit ?? 40,
  });
  if (error) throw error;
  return (data as unknown as ExploreEvent[]).map((e) => ({ ...e, cost: e.cost === null ? null : Number(e.cost) }));
}

/** "For you": upcoming public events with a reason (not yours, not ones you've answered), best first. */
export const loadForYou = () =>
  exploreEvents({ to: new Date(Date.now() + 60 * DAY_MS), order: 'score', limit: 10 });

/**
 * Your own order for the category chips: categories with the most friends going to
 * upcoming public events first, then those of your most recent events. Categories
 * with neither aren't listed (the chip row keeps the usual order for them).
 */
export async function loadCategoryOrder(): Promise<string[]> {
  const { data, error } = await supabase.rpc('get_category_order');
  if (error) throw error;
  return ((data as { category: string }[] | null) ?? []).map((c) => c.category);
}

/** Public events starting in the next 7 days, soonest first. */
export const loadThisWeek = () => exploreEvents({ to: new Date(Date.now() + 7 * DAY_MS), order: 'date', limit: 40 });

/**
 * Upcoming public events for the category rows on Explore's All page (next 60 days, soonest
 * first, at most 100: the RPC's cap). The app sorts them into rows by category.
 */
export const loadUpcoming = () => exploreEvents({ to: new Date(Date.now() + 60 * DAY_MS), order: 'date', limit: 100 });

/** How many cards a category row shows before "See all". */
export const CATEGORY_ROW_MAX = 10;

export type ExploreFilters = { categories: string[]; weekend: boolean; free: boolean; tag: string | null };

export const hasFilters = (f: ExploreFilters) => f.categories.length > 0 || f.weekend || f.free || !!f.tag;

/** Upcoming public events matching the chips (any of the categories), friends' picks first. */
export function loadFiltered(f: ExploreFilters) {
  const weekend = f.weekend ? weekendRange() : null;
  return exploreEvents({
    from: weekend?.from,
    to: weekend?.to ?? null,
    categories: f.categories,
    tag: f.tag,
    free: f.free,
    order: 'friends',
    limit: 50,
  });
}

/** Why an event is suggested, in a few words — or null. */
export function eventReason(e: ExploreEvent) {
  if (e.friends_count > 0) {
    const first = e.friends[0]?.name.split(' ')[0] ?? 'A friend';
    const others = e.friends_count - 1;
    return others > 0 ? `${first} + ${others} ${others === 1 ? 'friend' : 'friends'} going` : `${first} is going`;
  }
  if (e.host_followed && e.host) return `From ${e.host.name}, who you follow`;
  if (e.because) return `Because you went to ${e.because}`;
  if (e.going_count > 0) return `${e.going_count} going`;
  return null;
}

/** Org accounts you don't follow yet — ones your friends follow first — with why. */
export async function loadSuggestedOrgs(myId: string, limit = 8): Promise<ExplorePerson[]> {
  const { data, error } = await supabase.rpc('get_suggested_orgs', { p_limit: limit });
  if (error) throw error;
  const rows = (data ?? []).map(({ friends_follow, top_category, ...p }) => {
    const n = Number(friends_follow);
    const reason = [top_category ? categoryLabel(top_category) : null, n > 0 ? `${n} ${n === 1 ? 'friend follows' : 'friends follow'}` : null]
      .filter(Boolean)
      .join(' · ');
    return { ...p, reason: reason || undefined };
  });
  return withRelations(myId, rows as Omit<ExplorePerson, 'relation'>[]);
}

/** Tags already used on public events that start with what's typed, most used first. */
export async function loadPopularTags(prefix: string): Promise<{ tag: string; uses: number }[]> {
  const p = prefix.trim().toLowerCase();
  if (!p) return [];
  const { data, error } = await supabase.rpc('get_popular_tags', { p_prefix: p, p_limit: 6 });
  if (error) throw error;
  return (data ?? []).map((r) => ({ tag: r.tag, uses: Number(r.uses) }));
}
