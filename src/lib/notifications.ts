import { markDataChanged } from './freshness';
import { supabase } from './supabase';

/**
 * In-app notifications (the bell on Home), written only by the database:
 *  - 'announcement': the host posted an update on an event you're going to / maybe /
 *    waitlisted for (removed if the update is deleted)
 *  - 'photos_added': guests added photos to an event you host (until you review them)
 * Push notifications come later (provider still undecided).
 */
export type AppNotification = {
  id: string;
  type: 'announcement' | 'photos_added' | string;
  read: boolean;
  created_at: string;
  event: { id: string; title: string; cover_image: string | null; host: { name: string } | null } | null;
  announcement: { content: string } | null;
};

const LIMIT = 50;

export async function loadNotifications(): Promise<AppNotification[]> {
  const { data, error } = await supabase
    .from('notifications')
    .select(
      'id, type, read, created_at, ' +
        'event:events!notifications_related_event_id_fkey(id, title, cover_image, host:users!events_host_id_fkey(name)), ' +
        'announcement:announcements!notifications_announcement_id_fkey(content)',
    )
    .order('created_at', { ascending: false })
    .limit(LIMIT);
  if (error) throw error;
  // Events you can no longer see (left a private one, blocked) drop out.
  return (data as unknown as AppNotification[]).filter((n) => n.event);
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

/** Marks updates as read (seen on the Notifications screen). Photo reviews stay unread
 * until the host reviews them, like the Home item. */
export async function markUpdatesRead(ids: string[]): Promise<void> {
  if (!ids.length) return;
  const { error } = await supabase.from('notifications').update({ read: true }).in('id', ids);
  if (error) throw error;
  markDataChanged();
}
