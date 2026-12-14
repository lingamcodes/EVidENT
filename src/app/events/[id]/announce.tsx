import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { Button, Chevron, FormSkeleton, IconButton, Input, Screen, Text } from '@/components';
import { ANNOUNCEMENT_HINT_AT, ANNOUNCEMENT_MAX, postAnnouncement } from '@/lib/announcements';
import { useAuth } from '@/lib/auth';
import { loadEventPage, type EventPage } from '@/lib/events';
import { markDataChanged } from '@/lib/freshness';
import { spacing } from '@/theme/tokens';

/**
 * Host only: post a one-way update to an event's page. Guests read it there; there
 * are no replies (chat happens in the group's own WhatsApp / Telegram).
 */
export default function AnnounceScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session, showNotice } = useAuth();
  const userId = session?.user.id;

  const [page, setPage] = useState<EventPage | null>(null);
  const [loadError, setLoadError] = useState<string>();
  const [text, setText] = useState('');
  const [error, setError] = useState<string>();
  const [posting, setPosting] = useState(false);

  useEffect(() => {
    if (!userId) return;
    loadEventPage(id, userId)
      .then(setPage)
      .catch((e) => setLoadError(e instanceof Error ? e.message : 'Could not load this event.'));
  }, [id, userId]);

  const back = () => (router.canGoBack() ? router.back() : router.replace({ pathname: '/events/[id]', params: { id } }));

  const post = async () => {
    if (!userId) return;
    setPosting(true);
    setError(undefined);
    try {
      await postAnnouncement(id, userId, text);
      markDataChanged();
      showNotice('Update posted.');
      back();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not post the update.');
    } finally {
      setPosting(false);
    }
  };

  if (!page || !page.isHost) {
    return (
      <Screen>
        <IconButton icon={<Chevron direction="left" />} onPress={back} accessibilityLabel="Back" variant="ghost" />
        {loadError || page ? (
          <Text variant="body" tone={loadError ? 'danger' : 'muted'}>
            {loadError ?? 'Only the host can post updates to this event.'}
          </Text>
        ) : (
          <FormSkeleton fields={1} />
        )}
      </Screen>
    );
  }

  const left = ANNOUNCEMENT_MAX - text.length;

  return (
    <Screen
      footer={
        <View style={{ flex: 1 }}>
          <Button label="Post update" onPress={post} loading={posting} disabled={!text.trim()} fullWidth />
        </View>
      }
    >
      <IconButton icon={<Chevron direction="left" />} onPress={back} accessibilityLabel="Back" variant="ghost" />

      <View style={{ gap: spacing.xs }}>
        <Text variant="display">Post an update</Text>
        <Text variant="body" tone="muted">
          {`Everyone who can see ${page.title} sees this on the event page. Guests can't reply here.`}
        </Text>
      </View>

      <Input
        label="Update"
        value={text}
        onChangeText={setText}
        placeholder="e.g. We've moved to the level 2 function room. Bring a water bottle!"
        multiline
        maxLength={ANNOUNCEMENT_MAX}
        autoFocus
        error={error}
        hint={left <= ANNOUNCEMENT_HINT_AT ? `${left} characters left` : undefined}
      />
    </Screen>
  );
}
