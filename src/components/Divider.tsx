import { StyleSheet, View } from 'react-native';

import { borders, colors, layout, spacing } from '@/theme/tokens';
import { Text } from './Text';

type Props = {
  label?: string;
  /** Run the full phone width, past the screen's side gutters. */
  fullBleed?: boolean;
};

/** Hairline rule, optionally with a centred word like "or". */
export function Divider({ label, fullBleed = false }: Props) {
  if (!label) return <View style={[styles.line, fullBleed && styles.bleed]} />;

  return (
    <View style={styles.row}>
      <View style={[styles.line, styles.flex]} />
      <Text variant="eyebrow">{label}</Text>
      <View style={[styles.line, styles.flex]} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  line: { height: borders.hairline, backgroundColor: colors.border },
  flex: { flex: 1 },
  bleed: { marginHorizontal: -layout.screenGutter },
});
