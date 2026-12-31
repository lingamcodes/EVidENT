import { markDataChanged } from './freshness';
import { supabase } from './supabase';

/**
 * In-app notifications (the bell on Home), written only by the database:
 *  - 'announcement': the host posted an update on an event you're going to (removed if
 *    the update is deleted)
 *  - 'photos_added': guests added photos to an event you host (until you review them)
 *  - 'join_requests': people asked to join an event you host (until you answer them)
 *  - 'request_accepted' / 'request_declined': the host answered your request
 *  - 'removed_from_event': the host took you off the guest list
 *  - 'invite_accepted': someone invited to your event accepted (actor = who)
 *  - 'rsvp_closing_day' / 'rsvp_closing_soon': replies close in 24 / 2 hours (invited, no reply yet)
 *  - 'rsvp_closed': the host's RSVP-by time has passed
 *  - 'end_event_prompt': host, an event with no end time is 3 / 6 / 9 hours in — end it?
 * Push notifications come later (Expo Push, with the development build).
 */
export type AppNotification = {
  id: string;
  type: 'announcement' | 'photos_added' | 'join_requests' | 'request_accepted' | 'request_declined' | 'reminder' | 'invite_accepted' | string;
  read: boolean;
  created_at: string;
  event: {
    id: string;
    title: string;
    cover_image: string | null;
    cost: number | null;
    host: { name: string } | null;
    /** How to pay, if the host asks and you're confirmed going (hidden from everyone else). */
    event_payments: { event_id: string } | null;
  } | null;
  announcement: { content: string } | null;
  /** Who did it (invite_accepted). Null if they're blocked or gone. */
  actor: { name: string } | null;
  /** join_requests: how many are still waiting. */
  requestCount?: number;
};

const LIMIT = 50;

export async function loadNotifications(): Promise<AppNotification[]> {
  const { data, error } = await supabase
    .from('notifications')
    .select(
      'id, type, read, created_at, ' +
        'event:events!notifications_related_event_id_fkey(id, title, cover_image, cost, host:users!events_host_id_fkey(name), event_payments(event_id)), ' +
        'announcement:announcements!notifications_announcement_id_fkey(content), ' +
        'actor:users!notifications_actor_id_fkey(name)',
    )
    .order('created_at', { ascending: false })
    .limit(LIMIT);
  if (error) throw error;
  // Events you can no longer see (left a private one, blocked) drop out.
  const list = (data as unknown as AppNotification[]).filter((n) => n.event);
  // Hosts: how many requests are still waiting on each event (you can read your events' RSVPs).
  const requestEvents = [...new Set(list.filter((n) => n.type === 'join_requests' && !n.read).map((n) => n.event!.id))];
  if (requestEvents.length) {
    const { data: rows } = await supabase.from('rsvps').select('event_id').eq('status', 'requested').in('event_id', requestEvents);
    const counts = new Map<string, number>();
    for (const r of rows ?? []) counts.set(r.event_id, (counts.get(r.event_id) ?? 0) + 1);
    for (const n of list) if (n.type === 'join_requests') n.requestCount = counts.get(n.event!.id) ?? 0;
  }
  return list;
}

/** For the dot on the bell. */
export async function loadUnreadCount(): Promise<number> {
  const { count, error } = await supabase
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .eq('read', false);
  if (error) throw error;
  return count ?? 0;
}

/** Marks updates and request answers as read (seen on the Notifications screen). Photo
 * reviews and requests stay unread until the host deals with them. */
export async function markUpdatesRead(ids: string[]): Promise<void> {
  if (!ids.length) return;
  const { error } = await supabase.from('notifications').update({ read: true }).in('id', ids);
  if (error) throw error;
  markDataChanged();
}
