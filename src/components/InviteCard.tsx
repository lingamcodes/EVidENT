import { Pressable, StyleSheet, View } from 'react-native';

import { rsvpDeadline } from '@/lib/format';
import { borders, colors, radii, spacing } from '@/theme/tokens';
import { Avatar } from './Avatar';
import { AvatarStack } from './AvatarStack';
import { Button } from './Button';
import { CoverImage } from './CoverImage';
import { Text } from './Text';

type Status = 'yes' | 'no' | 'requested' | 'refused' | null;

type Props = {
  inviterName: string;
  inviterAvatarUrl?: string | null;
  title: string;
  coverUrl?: string | null;
  /** People you follow who are going (up to 3 shown as faces) and how many in total. */
  friendsGoing: { id: string; name: string; avatarUrl?: string | null }[];
  friendsGoingCount: number;
  when: string;
  where?: string | null;
  /** RSVP deadline: shown as a banner across the top with a countdown. */
  rsvpBy?: string | null;
  /** Your reply so far; null = not answered yet (shows Accept / Decline). */
  status: Status;
  busy?: boolean;
  onAccept: () => void;
  onDecline: () => void;
  onUndo: () => void;
  onPress: () => void;
};

const resultText: Record<Exclude<Status, null>, string> = {
  yes: "You're going",
  no: 'You declined',
  // Events where the host approves each guest.
  requested: 'Requested · waiting for the host',
  refused: "Your request wasn't accepted",
};

/** Home "Invites" card (design 6b): who invited you, when/where, Accept · Decline, then Undo. */
export function InviteCard({
  inviterName,
  inviterAvatarUrl,
  title,
  coverUrl,
  friendsGoing,
  friendsGoingCount,
  when,
  where,
  rsvpBy,
  status,
  busy = false,
  onAccept,
  onDecline,
  onUndo,
  onPress,
}: Props) {
  const moreFriends = friendsGoingCount - friendsGoing.length;
  const deadline = rsvpBy ? rsvpDeadline(rsvpBy) : null;

  // Everything flush left: inviter (face the size of the text), title, friends' faces.
  const heading = (onPhoto: boolean, showTitle = true) => (
    <View style={styles.heading}>
      <View style={styles.inviterRow}>
        <Avatar name={inviterName} uri={inviterAvatarUrl} size="inline" />
        <View style={styles.shrink}>
          <Text variant="small" tone={onPhoto ? 'onOverlay' : 'muted'} numberOfLines={1}>
            {inviterName} invites you to
          </Text>
        </View>
      </View>
      {showTitle && (
        <Text variant="heading" tone={onPhoto ? 'onOverlay' : 'default'} numberOfLines={2}>
          {title}
        </Text>
      )}
      {friendsGoing.length > 0 && (
        <AvatarStack
          people={friendsGoing}
          size="xs"
          label={moreFriends > 0 ? `+${moreFriends}` : undefined}
          tone={onPhoto ? 'onPhoto' : 'default'}
        />
      )}
    </View>
  );

  return (
    <View style={styles.card}>
      {deadline && (
        <View style={[styles.deadline, deadline.urgent && styles.deadlineUrgent, deadline.closed && styles.deadlineClosed]}>
          <Text variant="small" tone={deadline.closed ? 'muted' : 'onAccent'} numberOfLines={1}>
            {deadline.label}
          </Text>
        </View>
      )}
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${inviterName} invites you to ${title}`}>
        {/* No cover photo: the title is the cover, so the band skips it. */}
        <CoverImage uri={coverUrl ?? null} rounded={false} title={title}>
          <View style={styles.overlay}>{heading(true, !!coverUrl)}</View>
        </CoverImage>
        <View style={styles.details}>
          <View style={styles.flex}>
            <Text variant="eyebrow">When</Text>
            <Text variant="label">{when}</Text>
          </View>
          {where && (
            <View style={styles.flex}>
              <Text variant="eyebrow">Where</Text>
              <Text variant="label" numberOfLines={1}>{where}</Text>
            </View>
          )}
        </View>
      </Pressable>

      {status === null && deadline?.closed ? (
        <View style={[styles.actions, styles.result]}>
          <Text variant="label" tone="muted">RSVPs have closed</Text>
        </View>
      ) : status === null ? (
        <View style={styles.actions}>
          <Pressable
            onPress={onAccept}
            disabled={busy}
            accessibilityRole="button"
            style={({ pressed }) => [styles.action, pressed && styles.actionPressed]}
          >
            <Text variant="label" tone="accent">Accept</Text>
          </Pressable>
          <View style={styles.actionDivider} />
          <Pressable
            onPress={onDecline}
            disabled={busy}
            accessibilityRole="button"
            style={({ pressed }) => [styles.action, pressed && styles.actionPressed]}
          >
            <Text variant="label" tone="danger">Decline</Text>
          </Pressable>
        </View>
      ) : (
        <View style={[styles.actions, styles.result]}>
          <Text variant="label" tone={status === 'yes' ? 'success' : 'muted'}>{resultText[status]}</Text>
          {status !== 'refused' && (
            <Button label={status === 'requested' ? 'Cancel' : 'Undo'} variant="ghost" size="sm" onPress={onUndo} disabled={busy} />
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  // The theme's red strip with cream text; the heavier maroon once it's close (urgent).
  deadline: { paddingVertical: spacing.xs + 2, paddingHorizontal: spacing.md + 2, backgroundColor: colors.accent },
  deadlineUrgent: { backgroundColor: colors.danger },
  deadlineClosed: { backgroundColor: colors.surfaceSunken },
  card: {
    borderRadius: radii.lg,
    overflow: 'hidden',
    backgroundColor: colors.group,
    borderWidth: borders.hairline,
    borderColor: colors.border,
  },
  overlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: spacing.xl,
    paddingBottom: spacing.md,
    paddingHorizontal: spacing.md + 2,
    backgroundColor: colors.overlay,
  },
  heading: { alignItems: 'flex-start', gap: spacing.xs },
  inviterRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  shrink: { flexShrink: 1 },
  flex: { flex: 1, gap: spacing.xxs },
  details: { flexDirection: 'row', gap: spacing.lg, paddingVertical: spacing.md, paddingHorizontal: spacing.md + 2 },
  actions: { flexDirection: 'row', borderTopWidth: borders.hairline, borderTopColor: colors.border },
  action: { flex: 1, alignItems: 'center', paddingVertical: spacing.md + 1 },
  actionPressed: { backgroundColor: colors.pressedTint },
  actionDivider: { width: borders.hairline, backgroundColor: colors.border },
  result: { alignItems: 'center', justifyContent: 'space-between', paddingLeft: spacing.md + 2, paddingRight: spacing.xs },
});
