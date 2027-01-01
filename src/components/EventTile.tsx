import { Pressable, StyleSheet, View } from 'react-native';

import { borders, colors, radii, shadows, spacing } from '@/theme/tokens';
import { Avatar } from './Avatar';
import { AvatarStack } from './AvatarStack';
import { CoverImage } from './CoverImage';
import { Text } from './Text';

type Person = { id: string; name: string; avatarUrl?: string | null };

type Props = {
  title: string;
  when: string;
  where?: string | null;
  coverUrl?: string | null;
  /** The event's album: swipe through it after the cover. */
  album?: string[];
  /** "By <name>" with their face, like the invitation card. */
  host?: Person;
  /** Faces of who's going (up to 3), and how many in all ("+N" for the rest). */
  going?: Person[];
  goingCount?: number;
  onPress: () => void;
};

/**
 * Large event card on a profile (design 3b, styled like the invitation card): square
 * cover with "By <host>", the title and who's going on it, then When / Where.
 */
export function EventTile({ title, when, where, coverUrl, album, host, going = [], goingCount = 0, onPress }: Props) {
  const shown = going.slice(0, 3);
  const more = goingCount - shown.length;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={[title, host && `By ${host.name}`, when, where].filter(Boolean).join('. ')}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <CoverImage uri={coverUrl ?? null} album={album} rounded={false} title={title}>
        <View style={styles.overlay} pointerEvents="none">
          {host && (
            <View style={styles.hostRow}>
              <Avatar name={host.name} uri={host.avatarUrl} size="inline" />
              <View style={styles.shrink}>
                <Text variant="small" tone="onOverlay" numberOfLines={1}>By {host.name}</Text>
              </View>
            </View>
          )}
          {/* With no photo the cover already is the title. */}
          {!!coverUrl && <Text variant="heading" tone="onOverlay" numberOfLines={2}>{title}</Text>}
          {shown.length > 0 && (
            <AvatarStack people={shown} size="xs" label={more > 0 ? `+${more}` : undefined} tone="onPhoto" />
          )}
        </View>
      </CoverImage>
      <View style={styles.details}>
        <View style={styles.flex}>
          <Text variant="eyebrow">When</Text>
          <Text variant="label" numberOfLines={1}>{when}</Text>
        </View>
        {!!where && (
          <View style={styles.flex}>
            <Text variant="eyebrow">Where</Text>
            <Text variant="label" numberOfLines={1}>{where}</Text>
          </View>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radii.lg,
    overflow: 'hidden',
    // Solid, so each card's edge (and the strip under the photo) stands out from the page.
    backgroundColor: colors.cardFill,
    borderWidth: borders.hairline,
    borderColor: colors.border,
    boxShadow: shadows.card,
  },
  pressed: { backgroundColor: colors.surfaceSunken },
  overlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: spacing.xl,
    paddingBottom: spacing.md + 2,
    paddingHorizontal: spacing.lg,
    backgroundColor: colors.overlay,
    alignItems: 'flex-start',
    gap: spacing.xs,
  },
  hostRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  shrink: { flexShrink: 1 },
  details: { flexDirection: 'row', gap: spacing.lg, paddingVertical: spacing.md, paddingHorizontal: spacing.lg },
  flex: { flex: 1, gap: spacing.xxs },
});
