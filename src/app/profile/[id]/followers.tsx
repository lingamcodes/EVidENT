import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, View } from 'react-native';

import { Button, Chevron, Dialog, Icon, IconButton, PersonListSkeleton, PersonRow, Screen, Text } from '@/components';
import { useAuth } from '@/lib/auth';
import {
  follow,
  followersLabel,
  loadFollowers,
  loadProfile,
  profileHref,
  relationButton,
  removeFollower,
  respondToRequest,
  type Follower,
} from '@/lib/profiles';
import { spacing } from '@/theme/tokens';

/**
 * Someone's friends (people) or followers (orgs) — yours first. On a private
 * profile that isn't yours, only mutual friends. Removing a friend happens on
 * their profile (it asks first), so here the button only adds / follows / accepts.
 * An org can remove its own followers with the × (it asks first too).
 */
export default function FollowersScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session, profile: me, showNotice } = useAuth();
  const myId = session?.user.id;
  const [title, setTitle] = useState('Followers');
  const [people, setPeople] = useState<Follower[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [removing, setRemoving] = useState<Follower | null>(null);
  const canRemove = id === myId && me?.account_type === 'org';

  useFocusEffect(
    useCallback(() => {
      loadProfile(id)
        .then((p) => {
          if (!p) return;
          if (p.is_me) setTitle(`Your ${followersLabel(p).toLowerCase()}`);
          else if (!p.sees_all) setTitle(`Mutual friends with ${p.name.split(' ')[0]}`);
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

  const remove = async (person: Follower) => {
    setRemoving(null);
    setBusy(person.id);
    try {
      await removeFollower(person.id);
      setPeople((list) => list?.filter((p) => p.id !== person.id) ?? null);
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'Could not remove them.');
    } finally {
      setBusy(null);
    }
  };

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
              <PersonRow
                onPress={() => router.push(profileHref(item.id))}
                name={item.name}
                avatarUrl={item.avatar_url}
                subtitle={item.username ? `@${item.username}` : undefined}
                action={
                  item.id === myId ? undefined : (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
                      <Button
                        {...relationButton(item.relation, item.account_type)}
                        size="sm"
                        onPress={() => press(item)}
                        disabled={busy === item.id}
                      />
                      {canRemove && (
                        <IconButton
                          icon={<Icon name={{ ios: 'xmark', android: 'close' }} size="sm" tone="muted" />}
                          onPress={() => setRemoving(item)}
                          disabled={busy === item.id}
                          accessibilityLabel={`Remove ${item.name}`}
                          variant="ghost"
                        />
                      )}
                    </View>
                  )
                }
              />
          )}
        />
      )}
      <Dialog
        visible={removing !== null}
        onClose={() => setRemoving(null)}
        title={`Remove ${removing?.name ?? ''}?`}
        message="They'll stop following you. They aren't told."
        actions={
          <>
            <Button label="Keep" variant="secondary" size="sm" onPress={() => setRemoving(null)} />
            <Button label="Remove" variant="danger" size="sm" onPress={() => removing && remove(removing)} />
          </>
        }
      />
    </Screen>
  );
}
