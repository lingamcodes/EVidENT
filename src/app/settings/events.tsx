import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { AvatarStack, Button, Chevron, IconButton, PlainRow, PersonListSkeleton, RowText, Screen, SegmentedControl, Tag, Text } from '@/components';
import { useAuth } from '@/lib/auth';
import { formatDate, formatTime } from '@/lib/format';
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
  const [filter, setFilter] = useState<'all' | 'year' | 'hosted'>('all');
  const year = new Date().getFullYear();
  const shown = events?.filter((e) =>
    filter === 'hosted' ? e.hosting : filter === 'year' ? !!e.date_time && new Date(e.date_time).getFullYear() === year : true,
  );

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
      <SegmentedControl
        options={[
          { key: 'all', label: 'All' },
          { key: 'year', label: 'This year' },
          { key: 'hosted', label: 'Yours' },
        ]}
        value={filter}
        onChange={setFilter}
      />

      {events === null && <PersonListSkeleton rows={4} />}
      {failed && <Text variant="body" tone="muted">Couldn't load your events. Check your connection and try again.</Text>}
      {events && shown?.length === 0 && !failed && (
        <Text variant="body" tone="muted">
          {filter === 'hosted' ? "You haven't hosted an event yet." : filter === 'year' ? 'No events this year yet.' : 'No events yet.'}
        </Text>
      )}

      {!!shown?.length && (
        <View>
          {shown.map((e) => (
            <PlainRow
              key={e.id}
              thumbSize="lg"
              thumbUrl={e.cover_image}
              dimmed={e.deleted}
              title={e.title}
              titleTag={e.hosting ? <Tag label="Hosted" variant="secondary" /> : undefined}
              onPress={() => router.push({ pathname: '/events/[id]', params: { id: e.id } })}
              accessibilityLabel={e.title}
            >
              {e.date_time && <RowText tone="strong">{`${formatDate(new Date(e.date_time))} · ${formatTime(new Date(e.date_time))}`}</RowText>}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' }}>
                {!!e.went?.count && (
                  <AvatarStack
                    people={e.went.faces.map((f) => ({ id: f.id, name: f.name, avatarUrl: f.avatar_url }))}
                    label={`${e.went.count} went`}
                  />
                )}
              </View>
              {e.deleted && (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                  <Text variant="small" tone="muted">Deleted from archive</Text>
                  <Button label="Restore" variant="secondary" size="sm" onPress={() => restore(e)} disabled={busy === e.id} />
                </View>
              )}
            </PlainRow>
          ))}
          {more && (
            <View style={{ marginTop: spacing.lg }}>
              <Button label="Show more" variant="secondary" onPress={loadMore} loading={loadingMore} />
            </View>
          )}
        </View>
      )}
    </Screen>
  );
}
