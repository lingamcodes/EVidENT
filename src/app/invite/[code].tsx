import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { Avatar, Button, Card, CoverImage, IconButton, Screen, Text } from '@/components';
import { useAuth } from '@/lib/auth';
import { getInvitePreview, getInviteStatus, joinByCode, type InvitePreview, type InviteStatus } from '@/lib/events';
import { formatWhen } from '@/lib/format';
import { spacing } from '@/theme/tokens';

/** What to say instead of "Join event" when you're already part of it. */
const ALREADY: Record<Exclude<InviteStatus['status'], 'none'>, { eyebrow: string; line: string }> = {
  hosting: { eyebrow: 'Your event', line: "You're hosting this event." },
  going: { eyebrow: "You're going", line: "You're already going to this event." },
  waitlist: { eyebrow: "You're on the waitlist", line: "You're on the waitlist. You'll get a spot if one opens up." },
  requested: { eyebrow: 'Request sent', line: "You've asked to join. The host will let you know." },
  refused: { eyebrow: "You're invited", line: "The host didn't accept your request this time." },
  removed: { eyebrow: 'Not on the guest list', line: 'The host took you off the guest list for this event.' },
  declined: { eyebrow: "You're invited", line: "You said you can't go. You can change that on the event page." },
  invited: { eyebrow: "You're invited", line: "You're already invited. Reply on the event page." },
};

/**
 * Opened from an invite link or a pasted code: preview the event, then join it.
 * The host and anyone already in (going, waitlisted, asked, invited) get "View event" instead.
 */
export default function InviteScreen() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const { clearPendingInvite } = useAuth();
  const [preview, setPreview] = useState<InvitePreview | null | undefined>(undefined);
  const [joinedId, setJoinedId] = useState<string | null>(null);
  // null until loaded; if it fails, "Join event" still works (joining twice is harmless).
  const [status, setStatus] = useState<InviteStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    clearPendingInvite(); // opened directly; Home doesn't need to reopen it
    getInvitePreview(code)
      .then(setPreview)
      .catch(() => setPreview(null));
    getInviteStatus(code)
      .then(setStatus)
      .catch(() => setStatus({ status: 'none', event_id: null }));
  }, [code, clearPendingInvite]);

  const already = status && status.status !== 'none' && status.event_id ? { ...ALREADY[status.status], id: status.event_id } : null;
  const viewEvent = (id: string) => router.replace({ pathname: '/events/[id]', params: { id } });

  const join = async () => {
    setBusy(true);
    setError(undefined);
    try {
      setJoinedId(await joinByCode(code));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not join this event.');
    } finally {
      setBusy(false);
    }
  };

  const goHome = () => router.replace('/');
  // Opened from Explore search: × goes back there. From a link: home.
  const close = () => (router.canGoBack() ? router.back() : goHome());

  return (
    <Screen>
      <IconButton icon={<Text variant="heading">×</Text>} onPress={close} accessibilityLabel="Close" variant="ghost" />

      {(preview === undefined || (preview && status === null)) && <Text variant="body" tone="muted">Loading invite…</Text>}

      {preview === null && (
        <Card>
          <View style={{ gap: spacing.xs }}>
            <Text variant="heading">This invite isn't valid</Text>
            <Text variant="body" tone="muted">The event may have been deleted, or the link was copied wrong.</Text>
          </View>
        </Card>
      )}

      {preview && status !== null && (
        <>
          <Text variant="eyebrow">{already && !joinedId ? already.eyebrow : "You're invited"}</Text>
          {preview.cover_image && <CoverImage uri={preview.cover_image} accessibilityLabel="Event cover" />}
          <View style={{ gap: spacing.xs }}>
            <Text variant="display">{preview.title}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <Avatar name={preview.host_name} uri={preview.host_avatar_url} size="xs" />
              <Text variant="small" tone="muted">Hosted by {preview.host_name}</Text>
            </View>
          </View>
          <Card>
            <View style={{ gap: spacing.sm }}>
              <View style={{ gap: spacing.xxs }}>
                <Text variant="eyebrow">When</Text>
                <Text variant="bodyStrong">{formatWhen(preview.date_time)}</Text>
              </View>
              {preview.location && (
                <View style={{ gap: spacing.xxs }}>
                  <Text variant="eyebrow">Where</Text>
                  <Text variant="bodyStrong">{preview.location}</Text>
                </View>
              )}
            </View>
          </Card>

          {joinedId ? (
            <View style={{ gap: spacing.sm }}>
              <Text variant="body" tone="success">You're in. RSVP is coming next.</Text>
              <Button
                label="View event"
                onPress={() => viewEvent(joinedId)}
                fullWidth
              />
              <Button label="Go home" variant="ghost" onPress={goHome} />
            </View>
          ) : already ? (
            <View style={{ gap: spacing.sm }}>
              <Text variant="body" tone="strong">{already.line}</Text>
              <Button label="View event" onPress={() => viewEvent(already.id)} fullWidth />
            </View>
          ) : (
            <View style={{ gap: spacing.sm }}>
              <Button label="Join event" onPress={join} loading={busy} fullWidth />
              {error && <Text variant="small" tone="danger">{error}</Text>}
            </View>
          )}
        </>
      )}
    </Screen>
  );
}
