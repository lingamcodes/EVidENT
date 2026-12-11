import { supabase } from './supabase';
import type { Relation } from './profiles';

/**
 * Explore tab: search people / orgs / public events, public events this week,
 * and orgs you don't follow yet. Plain queries under the existing RLS
 * (users rows are readable unless blocked; events through can_view_event).
 * Only PUBLIC, published events show here — no discovery of private ones.
 */

export type ExplorePerson = {
  id: string;
  name: string;
  username: string | null;
  avatar_url: string | null;
  bio: string | null;
  account_type: 'individual' | 'org';
  relation: Relation;
};

export type ExploreEvent = {
  id: string;
  title: string;
  date_time: string | null;
  ends_at: string | null;
  location: string | null;
  cover_image: string | null;
  host: { id: string; name: string; avatar_url: string | null } | null;
};

const PERSON_COLS = 'id, name, username, avatar_url, bio, account_type';
const EVENT_COLS =
  'id, title, date_time, ends_at, location, cover_image, host:users!events_host_id_fkey(id, name, avatar_url)';

/** Strips characters that would break a PostgREST `or` filter or act as wildcards. */
const clean = (q: string) => q.trim().replace(/[%_,()*\\]/g, ' ').replace(/\s+/g, ' ').trim();

/** Your relation to each person, from the follows rows you can read (yours, both ways). */
async function relationsFor(myId: string, ids: string[]): Promise<Map<string, Relation>> {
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
  for (const id of ids) {
    const o = outgoing.get(id);
    const i = incoming.get(id);
    if (o === 'accepted' && i === 'accepted') map.set(id, 'friends');
    else if (o === 'accepted') map.set(id, 'following');
    else if (o === 'pending') map.set(id, 'requested');
    else if (i === 'pending') map.set(id, 'incoming');
    else map.set(id, 'none');
  }
  return map;
}

async function withRelations(myId: string, rows: Omit<ExplorePerson, 'relation'>[]): Promise<ExplorePerson[]> {
  const relations = await relationsFor(myId, rows.map((r) => r.id));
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
export async function searchEvents(query: string, limit = 20): Promise<ExploreEvent[]> {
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
  return data as unknown as ExploreEvent[];
}

/** Public events starting in the next 7 days, soonest first. */
export async function loadThisWeek(limit = 20): Promise<ExploreEvent[]> {
  const now = new Date();
  const weekOut = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const { data, error } = await supabase
    .from('events')
    .select(EVENT_COLS)
    .eq('status', 'published')
    .eq('visibility', 'public')
    .gte('date_time', now.toISOString())
    .lt('date_time', weekOut.toISOString())
    .order('date_time')
    .limit(limit);
  if (error) throw error;
  return data as unknown as ExploreEvent[];
}

/** Org accounts you don't follow yet (newest first). */
export async function loadSuggestedOrgs(myId: string, limit = 8): Promise<ExplorePerson[]> {
  const { data: mine, error: e1 } = await supabase
    .from('follows')
    .select('target_id')
    .eq('follower_id', myId);
  if (e1) throw e1;
  const followed = mine.map((r) => r.target_id);
  let query = supabase
    .from('users')
    .select(PERSON_COLS)
    .eq('account_type', 'org')
    .not('onboarded_at', 'is', null)
    .neq('id', myId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (followed.length) query = query.not('id', 'in', `(${followed.join(',')})`);
  const { data, error } = await query;
  if (error) throw error;
  return withRelations(myId, data as Omit<ExplorePerson, 'relation'>[]);
}
