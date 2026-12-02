import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, View } from 'react-native';

import { ArchivePost, Divider, EditMemoryDialog, Icon, IconButton, ProfileSkeleton, Screen, Text } from '@/components';
import { useAuth } from '@/lib/auth';
import { formatDate } from '@/lib/format';
import { loadProfile, loadProfileEvents, type ProfileEvent } from '@/lib/profiles';
import { layout, spacing } from '@/theme/tokens';

/**
 * A profile's Archive as posts (opened by tapping a cover in the Archive grid): every
 * past event, scrolled to the one tapped. On your own, ··· → Edit memory.
 */
export default function ArchiveScreen() {
  const { id, event } = useLocalSearchParams<{ id: string; event?: string }>();
  const { session } = useAuth();
  const [title, setTitle] = useState('Archive');
  const [isMe, setIsMe] = useState(false);
  const [posts, setPosts] = useState<ProfileEvent[] | null>(null);
  const [memoryEvent, setMemoryEvent] = useState<string | null>(null);
  const listRef = useRef<FlatList<ProfileEvent>>(null);
  const scrolled = useRef(false);

  const loadPosts = useCallback(() => {
    loadProfileEvents(id, 'past').then(setPosts).catch(() => setPosts([]));
  }, [id]);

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
          icon={<Icon name={{ ios: 'chevron.left', android: 'chevron_left' }} size="lg" />}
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
          onScrollToIndexFailed={(info) => {
            listRef.current?.scrollToOffset({ offset: info.averageItemLength * info.index, animated: false });
            setTimeout(() => listRef.current?.scrollToIndex({ index: info.index, animated: false }), 100);
          }}
          renderItem={({ item: e }) => (
            <ArchivePost
              title={e.title}
              date={e.date_time ? formatDate(new Date(e.date_time)) : 'Date not set'}
              where={e.location}
              coverUrl={e.cover_image}
              album={e.album}
              went={e.went?.faces.map((p) => ({ id: p.id, name: p.name, avatarUrl: p.avatar_url }))}
              wentCount={e.went?.count}
              onPress={() => router.push({ pathname: '/events/[id]', params: { id: e.id } })}
              hosted={e.hosting}
              hidden={isMe && e.hidden}
              menuItems={
                isMe
                  ? [
                      { label: 'Edit memory', onPress: () => setMemoryEvent(e.id) },
                      { label: 'Cancel', onPress: () => {} },
                    ]
                  : undefined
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
      />
    </Screen>
  );
}
