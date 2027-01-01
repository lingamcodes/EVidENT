import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { borders, colors, layout, spacing } from '@/theme/tokens';
import { Text } from './Text';

type Day = {
  key: string;
  /** "Today · Wed 17", "Thu 18". */
  label: string;
  /** EventCards for that day. */
  children: ReactNode;
};

/**
 * One sideways row of event cards, split by day: each day's label sits above its cards,
 * with a thin line between days (Explore "On this week"). Empty days are simply left out.
 */
export function DayCarousel({ days }: { days: Day[] }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.row}>
      {days.map((d, i) => (
        <View key={d.key} style={[styles.day, i > 0 && styles.divided]}>
          <Text variant="eyebrow" accessibilityRole="header">{d.label}</Text>
          <View style={styles.cards}>{d.children}</View>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  bleed: { marginHorizontal: -layout.screenGutter },
  // Room above and below so the cards' shadow isn't cut off (a ScrollView clips it).
  row: { gap: spacing.md, paddingHorizontal: layout.screenGutter, paddingVertical: spacing.lg },
  day: { gap: spacing.sm },
  divided: { borderLeftWidth: borders.hairline, borderLeftColor: colors.border, paddingLeft: spacing.md },
  cards: { flexDirection: 'row', gap: spacing.md },
});
