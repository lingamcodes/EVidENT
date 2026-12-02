import { Pressable, StyleSheet, View } from 'react-native';

import { isFirm, monthCells, onDay, sameDay, type PlannerEvent } from '@/lib/planner';
import { borders, colors, radii, sizes, spacing } from '@/theme/tokens';
import { Text } from './Text';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
/** Chips shown per day before "+N". */
const MAX_CHIPS = 2;

type Props = {
  /** Any date in the month to show. */
  month: Date;
  events: PlannerEvent[];
  selected: Date;
  onSelect: (day: Date) => void;
};

/**
 * Planner month grid (design 7a), Monday first. Each day lists its events as small
 * chips — solid when you're hosting / going, dashed when undecided or waitlisted.
 * Today's number is bold; the selected day is highlighted.
 */
export function MonthCalendar({ month, events, selected, onSelect }: Props) {
  const cells = monthCells(month);
  const today = new Date();
  const weeks = Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));

  return (
    <View style={styles.grid}>
      <View style={styles.week}>
        {WEEKDAYS.map((d) => (
          <View key={d} style={styles.col}>
            <Text variant="eyebrow" align="center">{d}</Text>
          </View>
        ))}
      </View>
      {weeks.map((week, w) => (
        <View key={w} style={styles.week}>
          {week.map((day, i) => {
            if (!day) return <View key={i} style={[styles.col, styles.cell]} />;
            const dayEvents = events.filter((e) => onDay(e, day));
            const isSelected = sameDay(day, selected);
            const isToday = sameDay(day, today);
            return (
              <Pressable
                key={i}
                onPress={() => onSelect(day)}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                accessibilityLabel={`${day.toLocaleDateString('en-SG', { weekday: 'long', day: 'numeric', month: 'long' })}${
                  isToday ? ', today' : ''
                }${dayEvents.length ? `, ${dayEvents.length} ${dayEvents.length === 1 ? 'event' : 'events'}` : ''}`}
                style={[styles.col, styles.cell, isSelected && styles.selected]}
              >
                <Text variant={isToday ? 'calendarToday' : 'calendarDay'} tone={isToday ? 'accent' : 'muted'}>
                  {day.getDate()}
                </Text>
                {dayEvents.slice(0, MAX_CHIPS).map((e) => (
                  <View key={e.id} style={[styles.chip, isFirm(e.status) ? styles.chipFirm : styles.chipMaybe]}>
                    <Text variant="calendarChip" tone={isFirm(e.status) ? 'onAccent' : 'muted'} numberOfLines={1}>
                      {e.title}
                    </Text>
                  </View>
                ))}
                {dayEvents.length > MAX_CHIPS && (
                  <Text variant="calendarChip" tone="subtle">{`+${dayEvents.length - MAX_CHIPS}`}</Text>
                )}
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { gap: spacing.xxs },
  week: { flexDirection: 'row', gap: spacing.xxs },
  col: { flex: 1, minWidth: 0 },
  cell: {
    minHeight: sizes.calendarCell,
    alignItems: 'center',
    gap: spacing.xxs,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.xxs,
    borderRadius: radii.cell,
    borderWidth: borders.hairline,
    borderColor: 'transparent',
  },
  selected: { backgroundColor: colors.accentSoft, borderColor: colors.borderFocus },
  chip: {
    alignSelf: 'stretch',
    alignItems: 'center',
    padding: sizes.calendarChipPadding,
    borderRadius: radii.chip,
    borderWidth: borders.hairline,
  },
  chipFirm: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipMaybe: { backgroundColor: colors.surfaceSunken, borderColor: colors.markerBorder, borderStyle: 'dashed' },
});
