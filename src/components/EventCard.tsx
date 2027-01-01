import { Pressable, StyleSheet, View } from 'react-native';

import { borders, colors, opacity, radii, shadows, sizes, spacing } from '@/theme/tokens';
import { Avatar } from './Avatar';
import { AvatarStack } from './AvatarStack';
import { CoverImage } from './CoverImage';
import { Tag } from './Tag';
import { Text } from './Text';

type Face = { id: string; name: string; avatarUrl?: string | null };

type Props = {
  title: string;
  /** The date under the photo (leave out when it's in the banner). */
  when?: string;
  /** A darkened strip across the top of the photo, centred (You're going: the date). */
  banner?: string;
  /** Organiser's face first on the photo, then a line, then friends going. Replaces the "By" line. */
  organiser?: Face;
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
  /** The whole card is the photo: nothing under it (You're going). */
  photoOnly?: boolean;
  /** Title and "By <host>" in the strip under the photo instead of on it (Explore). */
  infoBelow?: boolean;
};

/**
 * Event card in the carousels (Home, Explore), styled like the profile's Upcoming tiles:
 * square cover with "By <host>", the title and friends going on it, then the date and place.
 */
export function EventCard({
  title,
  when,
  banner,
  organiser,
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
  photoOnly = false,
  infoBelow = false,
}: Props) {
  const compact = size === 'compact';
  // Photo-only cards (You're going): small faces and a one-line title, so most of the photo shows.
  const faceSize = photoOnly ? 'xxs' : 'xs';
  const more = friendsCount - friends.length;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={[banner, title, (host ?? organiser) && `By ${(host ?? organiser)!.name}`, when, where, note, reason].filter(Boolean).join('. ')}
      style={({ pressed }) => [styles.card, width !== undefined && { width }, pressed && styles.pressed]}
    >
      {/* Standard square cover so carousels line up. With no photo the cover already is the title. */}
      <CoverImage uri={imageUrl ?? null} rounded={false} title={title} titleSize="sm">
        {dimmed && <View style={styles.dimPhoto} />}
        {(!infoBelow || friends.length > 0 || more > 0 || !!organiser) && (
          <View style={[styles.overlay, compact && styles.overlayCompact, infoBelow && styles.overlayClear]} pointerEvents="none">
            {host && !infoBelow && (
              <View style={styles.hostRow}>
                <Avatar name={host.name} uri={host.avatarUrl} size="inline" />
                <View style={styles.shrink}>
                  <Text variant="small" tone="onOverlay" numberOfLines={1}>By {host.name}</Text>
                </View>
              </View>
            )}
            {!!imageUrl && !infoBelow && (
              <Text variant={compact ? 'cardTitle' : 'heading'} tone="onOverlay" numberOfLines={photoOnly ? 1 : 2}>{title}</Text>
            )}
            {organiser ? (
              <View style={styles.faces}>
                <Avatar name={organiser.name} uri={organiser.avatarUrl} size={faceSize} ringed />
                {(friends.length > 0 || more > 0) && (
                  <>
                    <View style={styles.facesLine} />
                    <AvatarStack people={friends} size={faceSize} label={more > 0 ? `+${more}` : undefined} tone="onPhoto" />
                  </>
                )}
              </View>
            ) : (
              friends.length > 0 && <AvatarStack people={friends} size={faceSize} label={more > 0 ? `+${more}` : undefined} tone="onPhoto" />
            )}
          </View>
        )}
        {/* The banner across the top; the badge just under it (or in the corner without one). */}
        {(!!banner || !!badge) && (
          <View style={styles.top} pointerEvents="none">
            {!!banner && (
              <View style={styles.banner}>
                <Text variant="label" tone="onOverlay" align="center" numberOfLines={1}>{banner}</Text>
              </View>
            )}
            {badge && (
              <View style={styles.badge}>
                <Tag label={badge} variant="overlay" />
              </View>
            )}
          </View>
        )}
        {actionLabel && onAction && (
          <Pressable onPress={onAction} accessibilityRole="button" style={styles.action} hitSlop={spacing.xs}>
            <Tag label={actionLabel} variant="overlay" />
          </Pressable>
        )}
      </CoverImage>
      {!photoOnly && (
        <View style={[styles.body, compact && styles.bodyCompact, dimmed && styles.dimText]}>
          {infoBelow && (
            // One line, cut off with "…", so every card in a row lines up.
            <Text variant={compact ? 'cardTitle' : 'heading'} numberOfLines={1}>{title}</Text>
          )}
          {infoBelow && host && (
            <View style={styles.hostRow}>
              <Avatar name={host.name} uri={host.avatarUrl} size="inline" />
              <View style={styles.shrink}>
                <Text variant="small" tone="muted" numberOfLines={1}>By {host.name}</Text>
              </View>
            </View>
          )}
          {!!when && <Text variant="label" numberOfLines={1}>{when}</Text>}
          {!compact && !!where && <Text variant="meta" numberOfLines={1}>{where}</Text>}
          {!!note && <Text variant="meta" numberOfLines={1}>{note}</Text>}
          {!!reason && <Text variant="small" tone="accent" numberOfLines={1}>{reason}</Text>}
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    width: sizes.eventCard.width,
    borderRadius: radii.lg,
    overflow: 'hidden',
    // Solid, so each card's edge (and the strip under the photo) stands out from the page.
    backgroundColor: colors.cardFill,
    borderWidth: borders.hairline,
    borderColor: colors.border,
    boxShadow: shadows.card,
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
  // Friends' faces straight on the photo, no dark strip behind them (Explore).
  overlayClear: { backgroundColor: colors.clear },
  top: { position: 'absolute', top: 0, left: 0, right: 0 },
  banner: {
    alignItems: 'center',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm + 1,
    backgroundColor: colors.overlay,
  },
  faces: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  facesLine: { width: borders.thick, alignSelf: 'stretch', borderRadius: radii.pill, backgroundColor: colors.textOnOverlay },
  hostRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  shrink: { flexShrink: 1 },
  badge: { alignSelf: 'flex-start', marginTop: spacing.sm + 1, marginLeft: spacing.sm + 1 },
  action: { position: 'absolute', top: spacing.sm + 1, right: spacing.sm + 1 },
  body: { gap: spacing.xxs, paddingTop: spacing.sm + 1, paddingBottom: spacing.md, paddingHorizontal: spacing.md },
  bodyCompact: { paddingTop: spacing.sm, paddingBottom: spacing.sm + 1, paddingHorizontal: spacing.sm + 1 },
});
