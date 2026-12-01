import { StyleSheet, View } from 'react-native';

import { borders, colors, spacing } from '@/theme/tokens';
import { Text } from './Text';

type Props = {
  value: string;
  /** Small grey caption under the value, e.g. "Bio", "Username". */
  label: string;
  /** Draw a hairline above (rows after the first in a group). */
  divided?: boolean;
};

/** Telegram-style info line on a profile: the value, with what it is underneath. */
export function InfoRow({ value, label, divided = false }: Props) {
  return (
    <View style={[styles.row, divided && styles.divided]}>
      <Text variant="body">{value}</Text>
      <Text variant="small" tone="muted">{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { gap: spacing.xxs, paddingVertical: spacing.sm },
  divided: { borderTopWidth: borders.hairline, borderTopColor: colors.border },
});
