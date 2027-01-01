import { Pressable, StyleSheet, View } from 'react-native';

import { isFirm, plannerStatusLabel, type PlannerStatus } from '@/lib/planner';
import { borders, colors, radii, sizes, spacing } from '@/theme/tokens';
import { Chevron } from './Chevron';
import { IconButton } from './IconButton';
import { Tag } from './Tag';
import { Text } from './Text';

type Props = {
  title: string;
  /** "Sat 22 Nov · 7pm · Bishan Stadium" */
  meta: string;
  status: PlannerStatus;
  onPress: () => void;
  /** 'table' = a plain row inside a table (no card, nothing faded), e.g. the Planner map's list. */
  variant?: 'card' | 'table';
  /** Matches a numbered pin on the map (busy days only). */
  number?: number;
  /** A › button that opens the event (when tapping the row does something else). */
  onOpen?: () => void;
  /** The Going / Undecided tag; off where a legend explains the colours instead. */
  showStatus?: boolean;
  /** A small neutral note tag, e.g. "Not on map". */
  note?: string;
};

/**
 * One event in the Planner's day list (design 7a): a colour bar, the title and
 * when / where, and a status tag. As cards, undecided / waitlisted rows are faded and dashed.
 */
export function PlannerEventRow({ title, meta, status, onPress, variant = 'card', number, onOpen, showStatus = true, note }: Props) {
  const firm = isFirm(status);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${number ? `${number}. ` : ''}${title}. ${meta}. ${plannerStatusLabel[status]}`}
      style={({ pressed }) => [
        styles.row,
        variant === 'table' ? styles.tableRow : firm ? styles.firm : styles.maybe,
        pressed && styles.pressed,
      ]}
    >
      {number !== undefined ? (
        <View style={[styles.number, firm ? styles.barFirm : styles.barMaybe]}>
          <Text variant="badgeCount" tone="onAccent">{number}</Text>
        </View>
      ) : (
        <View style={[styles.bar, firm ? styles.barFirm : styles.barMaybe]} />
      )}
      <View style={styles.text}>
        <Text variant="listTitle" numberOfLines={1}>{title}</Text>
        <Text variant="small" tone="muted" numberOfLines={1}>{meta}</Text>
      </View>
      {!!note && <Tag label={note} />}
      {showStatus && (
        <View style={[styles.tag, firm ? styles.tagFirm : styles.tagMaybe]}>
          <Text variant="statusTag" tone={firm ? 'success' : 'muted'}>{plannerStatusLabel[status]}</Text>
        </View>
      )}
      {onOpen && (
        <IconButton
          icon={<Chevron direction="right" />}
          onPress={onOpen}
          accessibilityLabel={`Open ${title}`}
          variant="bordered"
          size="sm"
        />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    borderRadius: radii.lg,
    borderWidth: borders.hairline,
  },
  firm: { backgroundColor: colors.group, borderColor: colors.border },
  // Fully opaque: the grey bar, border and dashed tag already say you're not going yet.
  maybe: { borderColor: colors.text },
  tableRow: { borderWidth: 0, borderRadius: 0, paddingVertical: spacing.sm },
  pressed: { backgroundColor: colors.surfaceSunken },
  bar: { width: sizes.statusBar, alignSelf: 'stretch', borderRadius: radii.pill },
  barFirm: { backgroundColor: colors.accent },
  barMaybe: { backgroundColor: colors.markerBorder },
  number: { width: sizes.mapPin, height: sizes.mapPin, borderRadius: radii.pill, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, minWidth: 0, gap: spacing.xs },
  tag: { paddingVertical: spacing.xs, paddingHorizontal: spacing.sm, borderRadius: radii.pill, borderWidth: borders.hairline },
  tagFirm: { backgroundColor: colors.secondarySoft, borderColor: colors.secondaryMuted },
  tagMaybe: { borderColor: colors.markerBorder, borderStyle: 'dashed' },
});
