import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';

import { Button, Icon, IconButton, PersonListSkeleton, PersonRow, Screen, Text } from '@/components';
import { useAuth } from '@/lib/auth';
import {
  follow,
  followersLabel,
  loadFollowers,
  loadProfile,
  profileHref,
  relationButton,
  respondToRequest,
  type Follower,
} from '@/lib/profiles';
import { spacing } from '@/theme/tokens';

/**
 * Someone's friends (people) or followers (orgs) — yours first. On a private
 * profile that isn't yours, only mutual friends. Removing a friend happens on
 * their profile (it asks first), so here the button only adds / follows / accepts.
 */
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
        .then((p) => {
          if (!p) return;
          if (p.is_me) setTitle(`Your ${followersLabel(p).toLowerCase()}`);
          else if (p.is_private) setTitle(`Mutual friends with ${p.name.split(' ')[0]}`);
          else setTitle(`${p.name.split(' ')[0]}'s ${followersLabel(p).toLowerCase()}`);
        })
        .catch(() => {});
      loadFollowers(id, 200).then(setPeople).catch(() => setPeople([]));
    }, [id]),
  );

  const press = async (person: Follower) => {
    // Friends / Following / Requested: changes happen on their profile (it confirms).
    if (person.relation !== 'none' && person.relation !== 'incoming') {
      router.push(profileHref(person.id));
      return;
    }
    setBusy(person.id);
    try {
      const relation =
        person.relation === 'incoming' ? await respondToRequest(person.id, true) : await follow(person.id);
      setPeople((list) => list?.map((p) => (p.id === person.id ? { ...p, relation } : p)) ?? null);
    } catch (e) {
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
                      {...relationButton(item.relation, item.account_type)}
                      size="sm"
                      onPress={() => press(item)}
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
