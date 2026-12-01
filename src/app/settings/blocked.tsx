import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { Button, Icon, IconButton, PersonListSkeleton, PersonRow, Screen, Text } from '@/components';
import { useAuth } from '@/lib/auth';
import { loadBlocked, unblockUser, type BlockedPerson } from '@/lib/safety';
import { spacing } from '@/theme/tokens';

/** People you've blocked, with Unblock. */
export default function BlockedScreen() {
  const { session, showNotice } = useAuth();
  const myId = session?.user.id;
  const [people, setPeople] = useState<BlockedPerson[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (myId) loadBlocked(myId).then(setPeople).catch(() => setPeople([]));
    }, [myId]),
  );

  const unblock = async (person: BlockedPerson) => {
    if (!myId) return;
    setBusy(person.id);
    try {
      await unblockUser(myId, person.id);
      setPeople((list) => list?.filter((p) => p.id !== person.id) ?? null);
      showNotice(`Unblocked ${person.name}.`);
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'Could not unblock.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <IconButton
          icon={<Icon name={{ ios: 'chevron.left', android: 'chevron_left' }} size="lg" />}
          onPress={() => router.back()}
          accessibilityLabel="Back"
          variant="ghost"
        />
        <Text variant="title">Blocked accounts</Text>
      </View>
      <Text variant="body" tone="muted">
        They can't see your profile or events, and you won't see theirs. They aren't told you blocked them.
      </Text>

      {people === null && <PersonListSkeleton rows={3} />}
      {people?.length === 0 && <Text variant="body" tone="muted">You haven't blocked anyone.</Text>}
      {people?.map((p) => (
        <PersonRow
          key={p.id}
          name={p.name}
          avatarUrl={p.avatar_url}
          subtitle={p.username ? `@${p.username}` : undefined}
          action={<Button label="Unblock" variant="secondary" size="sm" onPress={() => unblock(p)} disabled={busy === p.id} />}
        />
      ))}
    </Screen>
  );
}
