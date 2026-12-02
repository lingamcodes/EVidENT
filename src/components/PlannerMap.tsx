import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';

import { formatTime } from '@/lib/format';
import { SINGAPORE_REGION, singleSpotRegion } from '@/lib/maps';
import { isFirm, onDay, plannerStatusLabel, sameDay, type PlannerEvent } from '@/lib/planner';
import { borders, colors, layout, radii, shadows, sizes, spacing } from '@/theme/tokens';
import { Chevron } from './Chevron';
import { IconButton } from './IconButton';
import { PlannerEventRow } from './PlannerEventRow';
import { Text } from './Text';

type Props = {
  /** The month's events (as the calendar shows them). */
  events: PlannerEvent[];
  onOpenEvent: (id: string) => void;
};

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
const dayLabel = (d: Date) => d.toLocaleDateString('en-SG', { weekday: 'short', day: 'numeric', month: 'short' });

/**
 * Planner map (design 7a): one date at a time — that day's events as pins on a map of
 * Singapore. ‹ › step through the days that have events; tapping the date lists them
 * all. The day's events sit at the bottom (tap one to open it). Fills its parent,
 * edge to edge.
 */
export function PlannerMap({ events, onOpenEvent }: Props) {
  // Days in the month with something on, in order.
  const days = useMemo(() => {
    const seen = new Map<string, Date>();
    for (const e of events) {
      const d = new Date(e.date_time);
      const start = new Date(d.getFullYear(), d.getMonth(), d.getDate());
      if (!seen.has(dayKey(start))) seen.set(dayKey(start), start);
    }
    return [...seen.values()].sort((a, b) => a.getTime() - b.getTime());
  }, [events]);

  // Start on today, else the next day with events, else the first.
  const [day, setDay] = useState<Date | null>(null);
  const today = new Date();
  const current =
    day && days.some((d) => sameDay(d, day))
      ? day
      : (days.find((d) => sameDay(d, today)) ?? days.find((d) => d > today) ?? days[0] ?? null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const mapRef = useRef<MapView>(null);

  const dayEvents = current ? events.filter((e) => onDay(e, current)) : [];
  const pins = dayEvents.filter((e) => e.lat !== null && e.lng !== null);

  // Frame the day's pins whenever the day changes.
  const pinKey = pins.map((p) => p.id).join(',');
  useEffect(() => {
    const coords = pins.map((p) => ({ latitude: p.lat!, longitude: p.lng! }));
    if (coords.length > 1) {
      mapRef.current?.fitToCoordinates(coords, {
        edgePadding: { top: sizes.mapEdgePadding * 2, bottom: sizes.mapEdgePadding * 3, left: sizes.mapEdgePadding, right: sizes.mapEdgePadding },
        animated: true,
      });
    } else {
      mapRef.current?.animateToRegion(coords[0] ? singleSpotRegion(coords[0]) : SINGAPORE_REGION);
    }
  }, [pinKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const step = (dir: number) => {
    if (!current || !days.length) return;
    const i = days.findIndex((d) => sameDay(d, current));
    setDay(days[(i + dir + days.length) % days.length]);
    setPickerOpen(false);
  };

  return (
    <View style={styles.fill}>
      <MapView ref={mapRef} style={StyleSheet.absoluteFill} initialRegion={SINGAPORE_REGION} toolbarEnabled={false}>
        {pins.map((e) => (
          <Marker
            key={e.id}
            coordinate={{ latitude: e.lat!, longitude: e.lng! }}
            title={e.title}
            description={`${formatTime(new Date(e.date_time))} · ${plannerStatusLabel[e.status]}`}
            pinColor={isFirm(e.status) ? colors.accent : colors.markerBorder}
            onCalloutPress={() => onOpenEvent(e.id)}
          />
        ))}
      </MapView>

      {/* Date bar: ‹ date › */}
      <View style={styles.top} pointerEvents="box-none">
        <View style={styles.bar}>
          <IconButton icon={<Chevron direction="left" />} onPress={() => step(-1)} accessibilityLabel="Earlier date" variant="bordered" size="sm" disabled={days.length < 2} />
          <Pressable
            onPress={() => setPickerOpen((o) => !o)}
            disabled={!days.length}
            accessibilityRole="button"
            accessibilityLabel={current ? `${dayLabel(current)}. Choose a date` : 'No events this month'}
            style={styles.barLabel}
          >
            <Text variant="listTitle" numberOfLines={1}>{current ? dayLabel(current) : 'Nothing this month'}</Text>
            {current && (
              <Text variant="caption" tone="muted" numberOfLines={1}>
                {dayEvents.map((e) => e.title).join(' · ')}
              </Text>
            )}
          </Pressable>
          <IconButton icon={<Chevron direction="right" />} onPress={() => step(1)} accessibilityLabel="Later date" variant="bordered" size="sm" disabled={days.length < 2} />
        </View>

        {pickerOpen && (
          <View style={styles.picker}>
            <ScrollView>
              {days.map((d) => {
                const on = !!current && sameDay(d, current);
                const theirs = events.filter((e) => onDay(e, d));
                return (
                  <Pressable
                    key={dayKey(d)}
                    onPress={() => {
                      setDay(d);
                      setPickerOpen(false);
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    style={[styles.option, on && styles.optionOn]}
                  >
                    <View style={styles.flex}>
                      <Text variant="bodyStrong" tone={on ? 'onAccent' : 'default'}>{dayLabel(d)}</Text>
                    </View>
                    <Text variant="caption" tone={on ? 'onAccent' : 'muted'} numberOfLines={1}>
                      {theirs.some((e) => isFirm(e.status)) ? 'going' : 'undecided'}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        )}
      </View>

      {/* The day's events */}
      {dayEvents.length > 0 && !pickerOpen && (
        <View style={styles.bottom}>
          <ScrollView>
            {dayEvents.map((e, i) => (
              <View key={e.id} style={i > 0 && styles.divided}>
                <PlannerEventRow
                  variant="table"
                  title={e.title}
                  meta={[
                    formatTime(new Date(e.date_time)),
                    e.location,
                    e.lat === null ? 'not on the map' : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  status={e.status}
                  onPress={() => onOpenEvent(e.id)}
                />
              </View>
            ))}
          </ScrollView>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  flex: { flex: 1 },
  top: { position: 'absolute', top: spacing.lg, left: layout.screenGutter, right: layout.screenGutter, gap: spacing.sm },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    backgroundColor: colors.backgroundFrosted,
    boxShadow: shadows.md,
  },
  barLabel: { flex: 1, minWidth: 0 },
  picker: {
    maxHeight: sizes.mapDatePicker,
    padding: spacing.sm,
    borderRadius: radii.lg,
    backgroundColor: colors.backgroundFrosted,
    boxShadow: shadows.lg,
  },
  option: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md, paddingHorizontal: spacing.md, borderRadius: radii.md },
  optionOn: { backgroundColor: colors.accent },
  // One solid table of the day's events, rows split by hairlines.
  bottom: {
    position: 'absolute',
    left: layout.screenGutter,
    right: layout.screenGutter,
    bottom: spacing.lg,
    maxHeight: sizes.mapDatePicker,
    overflow: 'hidden',
    borderRadius: radii.lg,
    backgroundColor: colors.background,
    boxShadow: shadows.md,
  },
  divided: { borderTopWidth: borders.hairline, borderTopColor: colors.border },
});
