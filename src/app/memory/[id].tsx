import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import {
  AvatarStack,
  Button,
  Chevron,
  CoverGrid,
  CoverImage,
  IconButton,
  InviteFriendsDialog,
  PhotoViewer,
  ProfileSkeleton,
  Screen,
  SegmentedControl,
  Text,
} from '@/components';
import { useAuth } from '@/lib/auth';
import { placeLabel } from '@/lib/events';
import { formatEventWhen } from '@/lib/format';
import { addEventPhotos, deleteMyAlbumPhoto, loadMyPhotoCount, MAX_EVENT_PHOTOS } from '@/lib/media';
import { deleteMemoryPhoto, loadMemoryPage, type MemoryPage, type MemoryPagePhoto } from '@/lib/memories';
import { addToPastEvent } from '@/lib/rsvp';
import { spacing } from '@/theme/tokens';

type Filter = 'all' | 'yours';

/**
 * Your memory of an event (tapping your own Archive post): the cover, when and where,
 * who went, then the event's photos plus your post-only ones. Only ever your own —
 * other people's posts open the event page instead.
 */
export default function MemoryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session, showNotice } = useAuth();
  const userId = session?.user.id;
  const [page, setPage] = useState<MemoryPage | null | undefined>(undefined);
  const [filter, setFilter] = useState<Filter>('all');
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [adding, setAdding] = useState<{ done: number; total: number } | null>(null);
  const [addOpen, setAddOpen] = useState(false);

  const reload = useCallback(
    () =>
      userId
        ? loadMemoryPage(id, userId)
            .then(setPage)
            .catch(() => setPage(null))
        : Promise.resolve(),
    [id, userId],
  );
  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );

  const back = (
    <IconButton icon={<Chevron direction="left" />} onPress={() => router.back()} accessibilityLabel="Back" variant="ghost" />
  );

  if (page === undefined) {
    return (
      <Screen>
        {back}
        <ProfileSkeleton />
      </Screen>
    );
  }
  if (page === null) {
    return (
      <Screen>
        {back}
        <Text variant="body" tone="muted">Couldn't load this memory. Check your connection and try again.</Text>
      </Screen>
    );
  }

  const shown = filter === 'yours' ? page.photos.filter((p) => p.mine) : page.photos;
  const mineCount = page.photos.filter((p) => p.mine).length;
  const when = formatEventWhen(page.dateTime, page.endsAt);
  const others = page.went.filter((p) => p.id !== userId).length;
  const wentLabel = others ? `You and ${others} ${others === 1 ? 'other' : 'others'} went` : 'You went';
  // Add someone who came (e.g. a friend who only got Evlore later): once it's over.
  const over = !!page.endsAt && new Date(page.endsAt).getTime() <= Date.now();
  const wentIds = Object.fromEntries(page.went.map((p) => [p.id, 'Went']));

  const addPhotos = async () => {
    if (!userId) return;
    setAdding({ done: 0, total: 0 });
    try {
      const used = await loadMyPhotoCount(id);
      const added = await addEventPhotos(userId, id, MAX_EVENT_PHOTOS - used, (done, total) => setAdding({ done, total }));
      if (added) showNotice(`Added ${added} ${added === 1 ? 'photo' : 'photos'}.`);
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'Could not add those photos.');
    } finally {
      await reload();
      setAdding(null);
    }
  };

  const removePhoto = async (photo: MemoryPagePhoto) => {
    if (!userId) return;
    try {
      if (photo.source === 'album') await deleteMyAlbumPhoto(id, userId, photo.url);
      else await deleteMemoryPhoto(id, photo.url);
      setViewerIndex(null);
      await reload();
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'Could not delete the photo.');
    }
  };

  return (
    <Screen>
      {back}
      {page.coverUrl && <CoverImage uri={page.coverUrl} accessibilityLabel="Event cover" />}

      <View style={{ gap: spacing.xs }}>
        <Text variant="title">{page.title}</Text>
        {page.host && (
          <Text variant="body" tone="muted">
            {page.host.id === userId ? 'Hosted by you' : `Hosted by ${page.host.name}`}
          </Text>
        )}
      </View>

      <View style={{ gap: spacing.xs }}>
        <Text variant="label">{[when.date, when.time].filter(Boolean).join(' · ')}</Text>
        <Text variant="body" tone="muted">{placeLabel(page.locationType, page.location)}</Text>
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm }}>
        <View style={{ flexShrink: 1 }}>
          <AvatarStack
            people={page.went.map((p) => ({ id: p.id, name: p.name, avatarUrl: p.avatar_url }))}
            max={4}
            label={wentLabel}
          />
        </View>
        {over && <Button label="Add others" variant="secondary" size="sm" onPress={() => setAddOpen(true)} />}
      </View>
      <InviteFriendsDialog
        visible={addOpen}
        userId={userId}
        selected={[]}
        title="Add someone who came"
        intro="They'll be asked if they went. Once they say yes, it's in their archive and they can add photos."
        locked={wentIds}
        onClose={() => setAddOpen(false)}
        onDone={async (people) => {
          setAddOpen(false);
          const ids = people.map((p) => p.id).filter((pid) => !wentIds[pid]);
          if (!ids.length) return;
          try {
            const n = await addToPastEvent(id, ids);
            showNotice(n ? `Asked ${n} ${n === 1 ? 'person' : 'people'} if they came.` : 'Nobody new to ask.');
          } catch (e) {
            showNotice(e instanceof Error ? e.message : 'Could not add them.');
          }
        }}
      />

      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <View style={{ flex: 1 }}>
          <Button
            label={adding?.total ? `Adding ${Math.min(adding.done + 1, adding.total)} of ${adding.total}…` : 'Add photos for all'}
            onPress={addPhotos}
            loading={!!adding && !adding.total}
            disabled={!!adding}
            fullWidth
          />
        </View>
        <View style={{ flex: 1 }}>
          <Button
            label="Event details"
            variant="secondary"
            onPress={() => router.push({ pathname: '/events/[id]', params: { id } })}
            fullWidth
          />
        </View>
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm }}>
        <Text variant="heading">Photos</Text>
        <SegmentedControl
          options={[
            { key: 'all', label: `All ${page.photos.length}` },
            { key: 'yours', label: `Yours ${mineCount}` },
          ]}
          value={filter}
          onChange={setFilter}
        />
      </View>

      {shown.some((p) => p.source === 'post') && (
        <Text variant="small" tone="muted">
          "Post only" photos are just on your post. They're not in the event's photos.
        </Text>
      )}

      {shown.length ? (
        <CoverGrid
          items={shown.map((p) => ({ id: p.id, title: 'Photo', coverUrl: p.url, tag: p.source === 'post' ? 'Post only' : undefined }))}
          onPress={(photoId) => setViewerIndex(shown.findIndex((p) => p.id === photoId))}
        />
      ) : (
        <Text variant="body" tone="muted">
          {filter === 'yours' ? "You haven't added any photos yet." : 'No photos yet. Photos you add here are shared with everyone at the event.'}
        </Text>
      )}

      <PhotoViewer
        photos={shown}
        index={viewerIndex}
        onClose={() => setViewerIndex(null)}
        canDelete={(p) => p.mine}
        onDelete={removePhoto}
      />
    </Screen>
  );
}
