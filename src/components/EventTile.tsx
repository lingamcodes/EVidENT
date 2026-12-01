import { Pressable, StyleSheet, View } from 'react-native';

import { borders, colors, radii, shadows, spacing } from '@/theme/tokens';
import { CoverImage } from './CoverImage';
import { Tag } from './Tag';
import { Text } from './Text';

type Props = {
  title: string;
  when: string;
  where?: string | null;
  coverUrl?: string | null;
  /** The event's album: swipe through it after the cover. */
  album?: string[];
  /** Small label on the cover, e.g. "Hosting" / "Going". */
  tag?: string;
  onPress: () => void;
};

/** Large event card on a profile (design 3b): square cover with the title, then When / Where. */
export function EventTile({ title, when, where, coverUrl, album, tag, onPress }: Props) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={[title, when, where].filter(Boolean).join('. ')}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <CoverImage uri={coverUrl ?? null} album={album} rounded={false}>
        {!!tag && (
          <View style={styles.tag} pointerEvents="none">
            <Tag label={tag} variant="overlay" />
          </View>
        )}
        <View style={styles.overlay} pointerEvents="none">
          <Text variant="heading" tone="onOverlay" numberOfLines={2}>{title}</Text>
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
    backgroundColor: colors.surface,
    borderWidth: borders.hairline,
    borderColor: colors.border,
    boxShadow: shadows.sm,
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
  },
  tag: { position: 'absolute', top: spacing.md, left: spacing.md },
  details: { flexDirection: 'row', gap: spacing.lg, paddingVertical: spacing.md, paddingHorizontal: spacing.lg },
  flex: { flex: 1, gap: spacing.xxs },
});
