import { Pressable, StyleSheet, View } from 'react-native';

import { borders, colors, opacity, radii, sizes, spacing } from '@/theme/tokens';
import { Avatar } from './Avatar';
import { AvatarStack } from './AvatarStack';
import { CoverImage } from './CoverImage';
import { Tag } from './Tag';
import { Text } from './Text';

type Face = { id: string; name: string; avatarUrl?: string | null };

type Props = {
  title: string;
  when: string;
  /** Shown on large cards only (compact ones have no room). */
  where?: string | null;
  /** "By <name>" with their face, on the photo. Leave out on your own events. */
  host?: { name: string; avatarUrl?: string | null };
  /** One short extra line, e.g. "12 going · 2 pending" or "Draft". */
  note?: string | null;
  imageUrl?: string | null;
  badge?: string;
  actionLabel?: string;
  onAction?: () => void;
  onPress: () => void;
  /** Greys out the photo and text (e.g. drafts); the action stays fully visible. */
  dimmed?: boolean;
  /** Override the standard card width (Home shrinks cards to fit one screen). */
  width?: number;
  /** People you follow who are going: faces on the photo (up to 3), "+N" for the rest. */
  friends?: Face[];
  friendsCount?: number;
  /** Why it's suggested (Explore), e.g. "Rachel + 2 friends going". */
  reason?: string | null;
  /** large: When and Where under the photo. compact (narrow carousels): When only. */
  size?: 'large' | 'compact';
};

/**
 * Event card in the carousels (Home, Explore), styled like the profile's Upcoming tiles:
 * square cover with "By <host>", the title and friends going on it, then When / Where.
 */
export function EventCard({
  title,
  when,
  where,
  host,
  note,
  imageUrl,
  badge,
  actionLabel,
  onAction,
  onPress,
  dimmed = false,
  width,
  friends = [],
  friendsCount = friends.length,
  reason,
  size = 'large',
}: Props) {
  const compact = size === 'compact';
  const more = friendsCount - friends.length;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={[title, host && `By ${host.name}`, when, where, note, reason].filter(Boolean).join('. ')}
      style={({ pressed }) => [styles.card, width !== undefined && { width }, pressed && styles.pressed]}
    >
      {/* Standard square cover so carousels line up. With no photo the cover already is the title. */}
      <CoverImage uri={imageUrl ?? null} rounded={false} title={title} titleSize="sm">
        {dimmed && <View style={styles.dimPhoto} />}
        <View style={[styles.overlay, compact && styles.overlayCompact]} pointerEvents="none">
          {host && (
            <View style={styles.hostRow}>
              <Avatar name={host.name} uri={host.avatarUrl} size="inline" />
              <View style={styles.shrink}>
                <Text variant="small" tone="onOverlay" numberOfLines={1}>By {host.name}</Text>
              </View>
            </View>
          )}
          {!!imageUrl && (
            <Text variant={compact ? 'cardTitle' : 'heading'} tone="onOverlay" numberOfLines={2}>{title}</Text>
          )}
          {friends.length > 0 && (
            <AvatarStack people={friends} size="xs" label={more > 0 ? `+${more}` : undefined} tone="onPhoto" />
          )}
        </View>
        {badge && (
          <View style={styles.badge}>
            <Tag label={badge} variant="overlay" />
          </View>
        )}
        {actionLabel && onAction && (
          <Pressable onPress={onAction} accessibilityRole="button" style={styles.action} hitSlop={spacing.xs}>
            <Tag label={actionLabel} variant="overlay" />
          </Pressable>
        )}
      </CoverImage>
      <View style={[styles.body, compact && styles.bodyCompact, dimmed && styles.dimText]}>
        <View style={styles.fact}>
          <View style={styles.factLabel}>
            <Text variant="eyebrow">When</Text>
          </View>
          <View style={styles.shrink}>
            <Text variant="label" numberOfLines={1}>{when}</Text>
          </View>
        </View>
        {!compact && !!where && (
          <View style={styles.fact}>
            <View style={styles.factLabel}>
              <Text variant="eyebrow">Where</Text>
            </View>
            <View style={styles.shrink}>
              <Text variant="label" numberOfLines={1}>{where}</Text>
            </View>
          </View>
        )}
        {!!note && <Text variant="meta" numberOfLines={1}>{note}</Text>}
        {!!reason && <Text variant="small" tone="accent" numberOfLines={1}>{reason}</Text>}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    width: sizes.eventCard.width,
    borderRadius: radii.lg,
    overflow: 'hidden',
    backgroundColor: colors.group,
    borderWidth: borders.hairline,
    borderColor: colors.border,
  },
  pressed: { backgroundColor: colors.surfaceSunken },
  dimPhoto: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors.surface, opacity: opacity.dimmed },
  dimText: { opacity: opacity.dimmed },
  overlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: spacing.xl,
    paddingBottom: spacing.md,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.overlay,
    alignItems: 'flex-start',
    gap: spacing.xs,
  },
  overlayCompact: { paddingTop: spacing.lg, paddingBottom: spacing.sm, paddingHorizontal: spacing.sm + 1 },
  hostRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  shrink: { flexShrink: 1 },
  badge: { position: 'absolute', top: spacing.sm + 1, left: spacing.sm + 1 },
  action: { position: 'absolute', top: spacing.sm + 1, right: spacing.sm + 1 },
  body: { gap: spacing.xxs, paddingTop: spacing.sm + 1, paddingBottom: spacing.md, paddingHorizontal: spacing.md },
  bodyCompact: { paddingTop: spacing.sm, paddingBottom: spacing.sm + 1, paddingHorizontal: spacing.sm + 1 },
  fact: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  factLabel: { minWidth: sizes.eventFactLabel },
});
