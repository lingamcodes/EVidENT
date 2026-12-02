import { Pressable, StyleSheet, View } from 'react-native';

import { borders, colors, sizes, spacing } from '@/theme/tokens';
import { Chevron } from './Chevron';
import { CountBadge } from './CountBadge';
import { Text } from './Text';

type Props = {
  label: string;
  onPress: () => void;
  /** 'up' = back to the section above (sits at the top); 'down' = on to the section below (sits at the bottom). */
  direction?: 'up' | 'down';
  /** Red count of unseen items in the section it leads to. */
  badge?: number;
};

/**
 * Thin full-width bar (up chevron + "Your events · 3 upcoming" / down chevron + "See Friends · Invites") that jumps
 * between sections. The 'up' one has a hairline under it; the 'down' one has no line.
 */
export function PeekStrip({ label, onPress, direction = 'up', badge = 0 }: Props) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={badge ? `${label}, ${badge} new` : label}
      style={({ pressed }) => [styles.strip, direction === 'up' && styles.up, pressed && styles.pressed]}
    >
      <View style={styles.row}>
        <Chevron direction={direction} tone="muted" size="sm" />
        <Text variant="label" tone="muted">{label}</Text>
        <CountBadge count={badge} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  strip: {
    height: sizes.peekStrip,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    backgroundColor: colors.background,
  },
  up: { borderBottomWidth: borders.hairline, borderBottomColor: colors.border },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs + 1 },
  pressed: { backgroundColor: colors.surfaceSunken },
});
