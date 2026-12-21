import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, View } from 'react-native';

import {
  ArchivePost,
  Chevron,
  Divider,
  EditMemoryDialog,
  Icon,
  IconButton,
  ProfileSkeleton,
  Screen,
  Text,
} from '@/components';
import { useAuth } from '@/lib/auth';
import { reportHref } from '@/lib/safety';
import { formatDate } from '@/lib/format';
import { placeLabel } from '@/lib/events';
import { deleteFromArchive, RESTORE_HINT } from '@/lib/memories';
import { loadProfile, loadProfileEvents, PROFILE_EVENTS_PAGE, type ProfileEvent } from '@/lib/profiles';
import { layout, spacing } from '@/theme/tokens';

/**
 * A profile's Archive as posts (opened by tapping a cover in the Archive grid): every
 * past event (a page at a time), scrolled to the one tapped. On your own, ··· → Edit
 * memory (which also deletes it from your archive); on anyone else's, ··· → Report post.
 */
export default function ArchiveScreen() {
  const { id, event } = useLocalSearchParams<{ id: string; event?: string }>();
  const { session, showNotice } = useAuth();
  const [title, setTitle] = useState('Archive');
  const [isMe, setIsMe] = useState(false);
  const [posts, setPosts] = useState<ProfileEvent[] | null>(null);
  const [memoryEvent, setMemoryEvent] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const listRef = useRef<FlatList<ProfileEvent>>(null);
  const scrolled = useRef(false);
  const loading = useRef(false);
  const loaded = useRef(0);

  // First load: page until the tapped event is in the list. Reloads keep what was loaded.
  const loadPosts = useCallback(async () => {
    loading.current = true;
    try {
      // Reload as much as was showing (pages of up to 100), then page on to the tapped post.
      const want = Math.max(PROFILE_EVENTS_PAGE, loaded.current);
      let list = await loadProfileEvents(id, 'past', Math.min(want, 100));
      let more = list.length === Math.min(want, 100);
      while (more && list.length < want) {
        const page = await loadProfileEvents(id, 'past', Math.min(want - list.length, 100), list.length);
        list = [...list, ...page];
        more = page.length === Math.min(want - (list.length - page.length), 100);
      }
      while (event && more && !list.some((p) => p.id === event) && list.length < 600) {
        const page = await loadProfileEvents(id, 'past', PROFILE_EVENTS_PAGE, list.length);
        list = [...list, ...page];
        more = page.length === PROFILE_EVENTS_PAGE;
      }
      loaded.current = list.length;
      setPosts(list);
      setDone(!more);
    } catch {
      setPosts((p) => p ?? []);
    } finally {
      loading.current = false;
    }
  }, [id, event]);

  const loadMore = () => {
    if (!posts || done || loading.current) return;
    loading.current = true;
    loadProfileEvents(id, 'past', PROFILE_EVENTS_PAGE, posts.length)
      .then((page) => {
        const next = [...posts, ...page.filter((e) => !posts.some((p) => p.id === e.id))];
        loaded.current = next.length;
        setPosts(next);
        setDone(page.length < PROFILE_EVENTS_PAGE);
      })
      .catch(() => {})
      .finally(() => {
        loading.current = false;
      });
  };

  const remove = async (post: ProfileEvent) => {
    try {
      await deleteFromArchive(post.id);
      setPosts((list) => list?.filter((p) => p.id !== post.id) ?? null);
      loaded.current = Math.max(0, loaded.current - 1);
      showNotice(RESTORE_HINT);
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'Could not delete it.');
    }
  };

  useFocusEffect(
    useCallback(() => {
      loadProfile(id)
        .then((p) => {
          if (!p) return;
          setIsMe(p.is_me);
          setTitle(p.is_me ? 'Your archive' : `${p.name.split(' ')[0]}'s archive`);
        })
        .catch(() => {});
      loadPosts();
    }, [id, loadPosts]),
  );

  // Open at the post that was tapped (once).
  const start = posts?.findIndex((p) => p.id === event) ?? -1;
  useEffect(() => {
    if (scrolled.current || start <= 0) return;
    scrolled.current = true;
    requestAnimationFrame(() => listRef.current?.scrollToIndex({ index: start, animated: false }));
  }, [start]);

  return (
    <Screen scroll={false}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <IconButton
          icon={<Chevron direction="left" />}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          accessibilityLabel="Back"
          variant="ghost"
        />
        <Text variant="heading" numberOfLines={1}>{title}</Text>
      </View>

      {posts === null ? (
        <ProfileSkeleton />
      ) : posts.length === 0 ? (
        <Text variant="body" tone="muted">No past events yet.</Text>
      ) : (
        <FlatList
          ref={listRef}
          data={posts}
          keyExtractor={(p) => p.id}
          // Full width, so each post's photos can run edge to edge.
          style={{ marginHorizontal: -layout.screenGutter }}
          contentContainerStyle={{ paddingHorizontal: layout.screenGutter, paddingBottom: spacing.xxxl }}
          ItemSeparatorComponent={() => (
            <View style={{ marginVertical: spacing.xl }}>
              <Divider fullBleed />
            </View>
          )}
          onEndReached={loadMore}
          onEndReachedThreshold={1.5}
          onScrollToIndexFailed={(info) => {
            listRef.current?.scrollToOffset({ offset: info.averageItemLength * info.index, animated: false });
            setTimeout(() => listRef.current?.scrollToIndex({ index: info.index, animated: false }), 100);
          }}
          renderItem={({ item: e }) => (
            <ArchivePost
              title={e.title}
              date={e.date_time ? formatDate(new Date(e.date_time)) : 'Date not set'}
              where={e.location ? placeLabel(null, e.location) : e.location}
              coverUrl={e.cover_image}
              album={e.album}
              went={e.went?.faces.map((p) => ({ id: p.id, name: p.name, avatarUrl: p.avatar_url }))}
              wentCount={e.went?.count}
              // Your own post opens your memory page; anyone else's opens the event page.
              onPress={() =>
                isMe
                  ? router.push({ pathname: '/memory/[id]', params: { id: e.id } })
                  : router.push({ pathname: '/events/[id]', params: { id: e.id } })
              }
              hosted={e.hosting}
              hidden={isMe && e.hidden}
              menuItems={
                isMe
                  ? [
                      { label: 'Edit memory', onPress: () => setMemoryEvent(e.id) },
                      { label: 'Cancel', onPress: () => {} },
                    ]
                  : [
                      {
                        label: 'Report post',
                        tone: 'danger',
                        onPress: () => router.push(reportHref({ userId: id, eventId: e.id, post: true, name: e.title })),
                      },
                      { label: 'Cancel', onPress: () => {} },
                    ]
              }
            />
          )}
        />
      )}

      <EditMemoryDialog
        visible={memoryEvent !== null}
        userId={session?.user.id}
        eventId={memoryEvent}
        onClose={() => setMemoryEvent(null)}
        onChanged={loadPosts}
        onDelete={() => {
          const post = posts?.find((p) => p.id === memoryEvent);
          setMemoryEvent(null);
          if (post) remove(post);
        }}
      />
    </Screen>
  );
}
