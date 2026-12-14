import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { ActivityRow, Bold, Button, Chevron, IconButton, PersonListSkeleton, Screen, Tag, Text } from '@/components';
import { useAuth } from '@/lib/auth';
import { formatDate } from '@/lib/format';
import { loadMyAllEvents, MY_EVENTS_PAGE, restoreToArchive, type MyEventEntry } from '@/lib/memories';
import { spacing } from '@/theme/tokens';

/**
 * Every event you hosted or went to, newest first — including ones you deleted from your
 * archive, so they can always be found again and put back.
 */
export default function YourEventsScreen() {
  const { showNotice } = useAuth();
  const [events, setEvents] = useState<MyEventEntry[] | null>(null);
  const [more, setMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      setFailed(false);
      loadMyAllEvents()
        .then((list) => {
          setEvents(list);
          setMore(list.length === MY_EVENTS_PAGE);
        })
        .catch(() => {
          setFailed(true);
          setEvents([]);
        });
    }, []),
  );

  const loadMore = async () => {
    if (!events) return;
    setLoadingMore(true);
    try {
      const next = await loadMyAllEvents(events.length);
      setEvents([...events, ...next.filter((n) => !events.some((e) => e.id === n.id))]);
      setMore(next.length === MY_EVENTS_PAGE);
    } catch {
      showNotice("Couldn't load more. Try again.");
    } finally {
      setLoadingMore(false);
    }
  };

  const restore = async (e: MyEventEntry) => {
    setBusy(e.id);
    try {
      await restoreToArchive(e.id);
      setEvents((list) => list?.map((x) => (x.id === e.id ? { ...x, deleted: false } : x)) ?? null);
      showNotice(`${e.title} is back on your profile.`);
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Could not restore it.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <IconButton icon={<Chevron direction="left" />} onPress={() => router.back()} accessibilityLabel="Back" variant="ghost" />
        <Text variant="title">Your events</Text>
      </View>
      <Text variant="body" tone="muted">
        Everything you've hosted or gone to, including events you deleted from your archive. Restore one to put it back on
        your profile.
      </Text>

      {events === null && <PersonListSkeleton rows={4} />}
      {failed && <Text variant="body" tone="muted">Couldn't load your events. Check your connection and try again.</Text>}
      {events?.length === 0 && !failed && <Text variant="body" tone="muted">No events yet.</Text>}

      {!!events?.length && (
        <View style={{ gap: spacing.lg }}>
          {events.map((e) => (
            <ActivityRow
              key={e.id}
              time={[e.date_time ? formatDate(new Date(e.date_time)) : null, e.hosting ? 'Hosted' : null].filter(Boolean).join(' · ')}
              thumbUrl={e.cover_image}
              onPress={() => router.push({ pathname: '/events/[id]', params: { id: e.id } })}
              actions={
                e.deleted ? (
                  <>
                    <Tag label="Deleted from archive" variant="neutral" />
                    <Button label="Restore" variant="secondary" size="sm" onPress={() => restore(e)} disabled={busy === e.id} />
                  </>
                ) : undefined
              }
            >
              <Bold>{e.title}</Bold>
            </ActivityRow>
          ))}
          {more && <Button label="Show more" variant="secondary" onPress={loadMore} loading={loadingMore} />}
        </View>
      )}
    </Screen>
  );
}
