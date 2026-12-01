import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';

import { Button, Icon, IconButton, PersonListSkeleton, PersonRow, Screen, Text } from '@/components';
import { useAuth } from '@/lib/auth';
import { follow, followersLabel, loadFollowers, loadProfile, profileHref, unfollow, type Follower } from '@/lib/profiles';
import { spacing } from '@/theme/tokens';

/** Everyone following a profile — people you follow first. */
export default function FollowersScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session, showNotice } = useAuth();
  const myId = session?.user.id;
  const [title, setTitle] = useState('Followers');
  const [people, setPeople] = useState<Follower[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      loadProfile(id)
        .then((p) => p && setTitle(`${p.name.split(' ')[0]}'s ${followersLabel(p).toLowerCase()}`))
        .catch(() => {});
      loadFollowers(id, 200).then(setPeople).catch(() => setPeople([]));
    }, [id]),
  );

  const toggle = async (person: Follower) => {
    if (!myId) return;
    setBusy(person.id);
    const flip = (i_follow: boolean) => setPeople((list) => list?.map((p) => (p.id === person.id ? { ...p, i_follow } : p)) ?? null);
    flip(!person.i_follow);
    try {
      if (person.i_follow) await unfollow(myId, person.id);
      else await follow(myId, person.id);
    } catch (e) {
      flip(person.i_follow);
      showNotice(e instanceof Error ? e.message : 'Could not update.');
    } finally {
      setBusy(null);
    }
  };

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
      {people === null ? (
        <PersonListSkeleton rows={6} />
      ) : people.length === 0 ? (
        <Text variant="body" tone="muted">No one yet.</Text>
      ) : (
        <FlatList
          data={people}
          keyExtractor={(p) => p.id}
          contentContainerStyle={{ gap: spacing.md, paddingVertical: spacing.md }}
          renderItem={({ item }) => (
            <Pressable onPress={() => router.push(profileHref(item.id))} accessibilityRole="button" accessibilityLabel={item.name}>
              <PersonRow
                name={item.name}
                avatarUrl={item.avatar_url}
                subtitle={item.username ? `@${item.username}` : undefined}
                action={
                  item.id === myId ? undefined : (
                    <Button
                      label={item.i_follow ? 'Following' : 'Follow'}
                      variant={item.i_follow ? 'secondary' : 'primary'}
                      size="sm"
                      onPress={() => toggle(item)}
                      disabled={busy === item.id}
                    />
                  )
                }
              />
            </Pressable>
          )}
        />
      )}
    </Screen>
  );
}
