import { Pressable, StyleSheet } from 'react-native';

import { spacing } from '@/theme/tokens';
import { Text } from './Text';

/** A big number over a small caps label ("12 · Events attended"). */
export function StatBlock({ value, label, onPress }: { value: number; label: string; onPress?: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={`${value} ${label}`}
      style={styles.block}
    >
      <Text variant="display" align="center">{value.toLocaleString('en-SG')}</Text>
      <Text variant="eyebrow" align="center">{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  block: { flex: 1, alignItems: 'center', gap: spacing.xs, paddingVertical: spacing.md },
});
