import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { ActivityRow, Bold, Chevron, IconButton, PersonListSkeleton, Screen, Text } from '@/components';
import { timeAgo } from '@/lib/format';
import { loadNotifications, markUpdatesRead, type AppNotification } from '@/lib/notifications';
import { requestNotAcceptedText } from '@/lib/rsvp';
import { spacing } from '@/theme/tokens';

/** How much of an update to show before "…" (the full text is on the event page). */
const PREVIEW_CHARS = 120;

/** Read once you've seen them here (photo reviews and requests wait for the host). */
const SEEN_ON_OPEN = new Set(['announcement', 'request_accepted', 'request_declined']);

const preview = (text: string) => (text.length > PREVIEW_CHARS ? `${text.slice(0, PREVIEW_CHARS).trimEnd()}…` : text);

/**
 * The bell on Home: hosts' updates on events you're going to, and (for hosts) photos
 * waiting for review. Opening this screen marks the updates read.
 */
export default function NotificationsScreen() {
  const [items, setItems] = useState<AppNotification[] | null>(null);
  const [failed, setFailed] = useState(false);

  useFocusEffect(
    useCallback(() => {
      setFailed(false);
      loadNotifications()
        .then((list) => {
          setItems(list);
          markUpdatesRead(list.filter((n) => !n.read && SEEN_ON_OPEN.has(n.type)).map((n) => n.id)).catch(() => {});
        })
        .catch(() => {
          setFailed(true);
          setItems([]);
        });
    }, []),
  );

  const open = (n: AppNotification) =>
    n.event &&
    router.push({
      pathname: '/events/[id]',
      params:
        n.type === 'photos_added'
          ? { id: n.event.id, review: '1' }
          : n.type === 'join_requests'
            ? { id: n.event.id, requests: '1' }
            : { id: n.event.id },
    });

  return (
    <Screen>
      <IconButton icon={<Chevron direction="left" />} onPress={() => router.back()} accessibilityLabel="Back" variant="ghost" />
      <Text variant="title">Notifications</Text>

      {items === null && <PersonListSkeleton rows={4} />}
      {failed && <Text variant="body" tone="muted">Couldn't load your notifications. Check your connection and try again.</Text>}
      {items?.length === 0 && !failed && (
        <Text variant="body" tone="muted">Nothing yet. Updates from hosts of events you're going to show up here.</Text>
      )}

      {!!items?.length && (
        <View style={{ gap: spacing.lg }}>
          {items.map((n) => (
            <ActivityRow
              key={n.id}
              time={`${timeAgo(n.created_at)}${n.read ? '' : ' · New'}`}
              thumbUrl={n.event?.cover_image}
              onPress={() => open(n)}
            >
              {n.type === 'photos_added' ? (
                <>
                  New photos to review on <Bold>{n.event?.title}</Bold>
                </>
              ) : n.type === 'join_requests' ? (
                n.read || !n.requestCount ? (
                  <>
                    People asked to join <Bold>{n.event?.title}</Bold>
                  </>
                ) : (
                  <>
                    {n.requestCount === 1 ? '1 person' : `${n.requestCount} people`} asked to join <Bold>{n.event?.title}</Bold>
                  </>
                )
              ) : n.type === 'request_accepted' ? (
                <>
                  You're in! <Bold>{n.event?.title}</Bold>
                </>
              ) : n.type === 'request_declined' ? (
                requestNotAcceptedText(n.event?.title ?? 'this event')
              ) : (
                <>
                  <Bold>{n.event?.host?.name ?? 'The host'}</Bold> posted an update on <Bold>{n.event?.title}</Bold>
                  {n.announcement ? `: “${preview(n.announcement.content)}”` : ''}
                </>
              )}
            </ActivityRow>
          ))}
        </View>
      )}
    </Screen>
  );
}
