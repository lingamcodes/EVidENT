import type { ReactNode } from 'react';
import { ScrollView, StyleSheet } from 'react-native';

import { layout, spacing } from '@/theme/tokens';

/** One line of Chips that scrolls sideways, running under the screen's side margins (Explore filters). */
export function ChipRow({ children }: { children: ReactNode }) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      style={styles.bleed}
      contentContainerStyle={styles.row}
    >
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  bleed: { marginHorizontal: -layout.screenGutter, flexGrow: 0 },
  row: { gap: spacing.sm, paddingHorizontal: layout.screenGutter },
});
