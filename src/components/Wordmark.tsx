import { Image, StyleSheet, Text, View } from 'react-native';

import { colors, sizes, spacing, typography } from '@/theme/tokens';

/** "Evlore" with the app icon's E: Home's header. */
export function Wordmark() {
  return (
    <View style={styles.row} accessible accessibilityRole="header" accessibilityLabel="Evlore">
      <Image source={require('@/assets/images/evlore-mark.png')} style={styles.mark} resizeMode="contain" />
      <Text style={styles.letters}>VLORE</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  // 'baseline': the E's bottom sits on the letters' baseline, and as it is as tall as the
  // capitals its top lines up too ('center' centred it on the line box, below the letters).
  row: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.xxs },
  mark: { width: sizes.wordmarkMarkWidth, height: sizes.wordmarkMarkHeight },
  letters: { ...typography.wordmark, color: colors.brand },
});
