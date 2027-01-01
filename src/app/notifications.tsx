import { costLabel } from '@/lib/categories';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { Chevron, IconButton, PlainRow, PersonListSkeleton, RowBold, RowText, Screen, Text } from '@/components';
import { timeAgo } from '@/lib/format';
import { loadNotifications, markUpdatesRead, type AppNotification } from '@/lib/notifications';
import { removedText, requestNotAcceptedText } from '@/lib/rsvp';

/** How much of an update to show before "…" (the full text is on the event page). */
const PREVIEW_CHARS = 120;

/** Read once you've seen them here (photo reviews and requests wait for the host). */
const SEEN_ON_OPEN = new Set([
  'announcement', 'request_accepted', 'request_declined', 'removed_from_event', 'reminder', 'invite_accepted',
  'rsvp_closing_day', 'rsvp_closing_soon', 'rsvp_closed',
]);

const preview = (text: string) => (text.length > PREVIEW_CHARS ? `${text.slice(0, PREVIEW_CHARS).trimEnd()}…` : text);

/** The bold-and-plain line for one notification. */
function sentence(n: AppNotification) {
  const title = <RowBold>{n.event?.title}</RowBold>;
  switch (n.type) {
    case 'photos_added':
      return <>New photos to review on {title}</>;
    case 'join_requests':
      return n.read || !n.requestCount ? (
        <>People asked to join {title}</>
      ) : (
        <>
          <RowBold>{n.requestCount === 1 ? '1 person' : `${n.requestCount} people`} asked to join</RowBold> {n.event?.title}
        </>
      );
    case 'request_accepted':
      // Asking for payment: point them at How to pay on the event page.
      if (n.event?.event_payments || n.event?.cost) {
        const pay = n.event.cost ? `Pay ${costLabel(Number(n.event.cost))}` : 'How to pay';
        return <><RowBold>You're in!</RowBold> {`${n.event.title}. ${pay} is on the event page.`}</>;
      }
      return <><RowBold>You're in!</RowBold> {n.event?.title}</>;
    case 'reminder':
      return <><RowBold>{n.event?.host?.name ?? 'The host'}</RowBold> is waiting for your reply to {title}</>;
    case 'rsvp_closing_day':
      return <><RowBold>RSVPs close in 24 hours</RowBold> for {n.event?.title}. Reply now</>;
    case 'rsvp_closing_soon':
      return <><RowBold>RSVPs close in 2 hours</RowBold> for {n.event?.title}. Reply now</>;
    case 'rsvp_closed':
      return <><RowBold>RSVPs have closed</RowBold> for {n.event?.title}</>;
    case 'end_event_prompt':
      return <>Is {title} over? <RowBold>Tap to end it</RowBold>, so it moves to your archive</>;
    case 'added_to_past_event':
      return <><RowBold>{n.actor?.name ?? 'Someone'}</RowBold> added you to {title}. Did you go?</>;
    case 'invite_accepted':
      return <><RowBold>{n.actor?.name ?? 'Someone'}</RowBold> accepted your invite to {title}</>;
    case 'request_declined':
      return requestNotAcceptedText(n.event?.title ?? 'this event');
    case 'removed_from_event':
      return removedText(n.event?.title ?? 'this event');
    default:
      return <><RowBold>{n.event?.host?.name ?? 'The host'}</RowBold> posted an update on {title}</>;
  }
}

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
          : n.type === 'join_requests' || n.type === 'invite_accepted'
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

      {!!items?.length &&
        [
          { label: 'New', list: items.filter((n) => !n.read) },
          { label: 'Earlier', list: items.filter((n) => n.read) },
        ]
          .filter((g) => g.list.length)
          .map((g) => (
            <View key={g.label}>
              <Text variant="eyebrow" tone="muted">{g.label}</Text>
              {g.list.map((n) => (
                <PlainRow
                  key={n.id}
                  thumbUrl={n.event?.cover_image}
                  meta={timeAgo(n.created_at)}
                  unread={!n.read}
                  onPress={() => open(n)}
                >
                  <RowText>{sentence(n)}</RowText>
                  {n.type === 'announcement' && n.announcement && (
                    <RowText tone="strong" lines={2}>{`“${preview(n.announcement.content)}”`}</RowText>
                  )}
                </PlainRow>
              ))}
            </View>
          ))}
    </Screen>
  );
}
