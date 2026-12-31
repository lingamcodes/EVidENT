import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { Avatar, Button, Card, CoverImage, IconButton, Screen, Text } from '@/components';
import { useAuth } from '@/lib/auth';
import { getInvitePreview, getInviteStatus, joinByCode, type InvitePreview, type InviteStatus } from '@/lib/events';
import { formatWhen } from '@/lib/format';
import { setPendingReply } from '@/lib/pendingReply';
import { spacing } from '@/theme/tokens';

/** What to say when you're already part of it (beyond being invited). */
const ALREADY: Record<Exclude<InviteStatus['status'], 'none' | 'invited'>, { eyebrow: string; line: string }> = {
  hosting: { eyebrow: 'Your event', line: "You're hosting this event." },
  going: { eyebrow: "You're going", line: "You're already going to this event." },
  waitlist: { eyebrow: "You're on the waitlist", line: "You're on the waitlist. You'll get a spot if one opens up." },
  requested: { eyebrow: 'Request sent', line: "You've asked to join. The host will let you know." },
  refused: { eyebrow: "You're invited", line: "The host didn't accept your request this time." },
  removed: { eyebrow: 'Not on the guest list', line: 'The host took you off the guest list for this event.' },
  declined: { eyebrow: "You're invited", line: "You said you can't go. You can change that on the event page." },
};

/**
 * Opened from an invite link or a pasted code (WhatsApp invite rules, 2026-12-31):
 *  - the host's link (or the host picked you): Accept / Decline
 *  - a friend's link: Ask to join (private events, or the host approves guests) or Join.
 * The button adds you to the invite list and opens the event page, which sends the reply
 * itself (the host's questions first, if any; the calendar clash check; the waitlist).
 * Anyone already further in (going, waitlisted, asked, declined, hosting) gets "View event".
 */
export default function InviteScreen() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const { clearPendingInvite } = useAuth();
  const [preview, setPreview] = useState<InvitePreview | null | undefined>(undefined);
  // null until loaded; if it fails, the screen offers Ask to join (the server decides anyway).
  const [status, setStatus] = useState<InviteStatus | null>(null);
  const [busy, setBusy] = useState<'yes' | 'no' | null>(null);
  const [error, setError] = useState<string>();

  useEffect(() => {
    clearPendingInvite(); // opened directly; Home doesn't need to reopen it
    getInvitePreview(code)
      .then(setPreview)
      .catch(() => setPreview(null));
    getInviteStatus(code)
      .then(setStatus)
      .catch(() => setStatus({ status: 'none', event_id: null, action: 'ask' }));
  }, [code, clearPendingInvite]);

  const already =
    status && status.status !== 'none' && status.status !== 'invited' && status.event_id
      ? { ...ALREADY[status.status], id: status.event_id }
      : null;
  const action = status?.action ?? 'ask';
  const viewEvent = (id: string) => router.replace({ pathname: '/events/[id]', params: { id } });

  /** Onto the invite list, then the event page sends the reply. */
  const reply = async (answer: 'yes' | 'no') => {
    setBusy(answer);
    setError(undefined);
    try {
      const id = await joinByCode(code);
      setPendingReply(id, answer); // in memory, not in the link (see pendingReply.ts)
      router.replace({ pathname: '/events/[id]', params: { id } });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not open this invite.');
      setBusy(null);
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
            <Text variant="body" tone="muted">The event may have been deleted, the link was reset, or the person who shared it can't invite any more.</Text>
          </View>
        </Card>
      )}

      {preview && status !== null && (
        <>
          <Text variant="eyebrow">
            {already ? already.eyebrow : preview.invited_by_name ? `${preview.invited_by_name} invited you` : "You're invited"}
          </Text>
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

          {already ? (
            <View style={{ gap: spacing.sm }}>
              <Text variant="body" tone="strong">{already.line}</Text>
              <Button label="View event" onPress={() => viewEvent(already.id)} fullWidth />
            </View>
          ) : action === 'accept' ? (
            <View style={{ gap: spacing.sm }}>
              <Button label="Accept" onPress={() => reply('yes')} loading={busy === 'yes'} disabled={!!busy} fullWidth />
              <Button label="Decline" variant="outline" onPress={() => reply('no')} loading={busy === 'no'} disabled={!!busy} fullWidth />
              {error && <Text variant="small" tone="danger">{error}</Text>}
            </View>
          ) : (
            <View style={{ gap: spacing.sm }}>
              <Button label={action === 'join' ? 'Join' : 'Ask to join'} onPress={() => reply('yes')} loading={busy === 'yes'} fullWidth />
              {action === 'ask' && (
                <Text variant="small" tone="subtle" align="center">The host accepts each guest. We'll let you know.</Text>
              )}
              {error && <Text variant="small" tone="danger">{error}</Text>}
            </View>
          )}
        </>
      )}
    </Screen>
  );
}
