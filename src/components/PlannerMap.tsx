import { useNavigationState } from 'expo-router/react-navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import MapView, { Marker, type MapMarker } from 'react-native-maps';

import { isPlaceTbc } from '@/lib/events';
import { formatTime } from '@/lib/format';
import { SINGAPORE_REGION, singleSpotRegion } from '@/lib/maps';
import { isFirm, onDay, plannerStatusLabel, sameDay, type PlannerEvent } from '@/lib/planner';
import { borders, colors, layout, radii, shadows, sizes, spacing } from '@/theme/tokens';
import { Chevron } from './Chevron';
import { IconButton } from './IconButton';
import { PlannerEventRow } from './PlannerEventRow';
import { Text } from './Text';

type Props = {
  /** The month shown (any date in it). */
  month: Date;
  /** The month's events (as the calendar shows them). */
  events: PlannerEvent[];
  onOpenEvent: (id: string) => void;
};

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
const dayLabel = (d: Date) => d.toLocaleDateString('en-SG', { weekday: 'short', day: 'numeric', month: 'short' });

/**
 * Planner map (design 7a): one date at a time — that day's events as pins on a map of
 * Singapore. ‹ › step through the days that have events; tapping the date lists them
 * all. The day's events sit in a table at the bottom, in time order; on busy days the
 * pins and rows are numbered to match. Tapping a row shows its pin; its › (or the pin's
 * label) opens the event. Fills its parent, edge to edge.
 */
export function PlannerMap({ month, events, onOpenEvent }: Props) {
  // Days in the month with something on, in order (multi-day events count on each day).
  const days = useMemo(() => {
    const last = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    const out: Date[] = [];
    for (let d = 1; d <= last; d++) {
      const day = new Date(month.getFullYear(), month.getMonth(), d);
      if (events.some((e) => onDay(e, day))) out.push(day);
    }
    return out;
  }, [events, month]);

  // Start on today, else the next day with events, else the first.
  const [day, setDay] = useState<Date | null>(null);
  const today = new Date();
  const current =
    day && days.some((d) => sameDay(d, day))
      ? day
      : (days.find((d) => sameDay(d, today)) ?? days.find((d) => d > today) ?? days[0] ?? null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const mapRef = useRef<MapView>(null);

  // The day's events in time order; numbered (pins + rows) only when there's more than one.
  const dayEvents = current
    ? events.filter((e) => onDay(e, current)).sort((a, b) => a.date_time.localeCompare(b.date_time))
    : [];
  const numbered = dayEvents.length > 1;
  const pins = dayEvents.filter((e) => e.lat !== null && e.lng !== null);
  const markerRefs = useRef(new Map<string, MapMarker | null>());

  /** Row tapped: centre on its pin and show its label; no pin → open the event. */
  const showOnMap = (e: PlannerEvent) => {
    if (e.lat === null || e.lng === null) return onOpenEvent(e.id);
    mapRef.current?.animateToRegion(singleSpotRegion({ latitude: e.lat, longitude: e.lng }));
    markerRefs.current.get(e.id)?.showCallout();
  };

  // react-native-maps 1.29.11 on iOS redraws a hidden map without its pins when it's shown
  // again (their issue #6053), so leaving the Planner tab swaps in a fresh map.
  // The cleanup also runs when screens stacked on top hide this one.
  const tabShown = useNavigationState((s) => s.routes[s.index]?.name === 'planner');
  const [mapKey, setMapKey] = useState(0);
  useEffect(() => {
    if (!tabShown) return;
    return () => setMapKey((k) => k + 1);
  }, [tabShown]);

  const framePins = () => {
    const coords = pins.map((p) => ({ latitude: p.lat!, longitude: p.lng! }));
    if (coords.length > 1) {
      mapRef.current?.fitToCoordinates(coords, {
        edgePadding: { top: sizes.mapEdgePadding * 2, bottom: sizes.mapEdgePadding * 3, left: sizes.mapEdgePadding, right: sizes.mapEdgePadding },
        animated: true,
      });
    } else {
      mapRef.current?.animateToRegion(coords[0] ? singleSpotRegion(coords[0]) : SINGAPORE_REGION);
    }
  };
  // Frame the day's pins whenever the day changes (and when a map first appears: onMapReady).
  const pinKey = pins.map((p) => p.id).join(',');
  useEffect(framePins, [pinKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const step = (dir: number) => {
    if (!current || !days.length) return;
    const i = days.findIndex((d) => sameDay(d, current));
    setDay(days[(i + dir + days.length) % days.length]);
    setPickerOpen(false);
  };

  return (
    <View style={styles.fill}>
      <MapView
        key={mapKey}
        ref={mapRef}
        style={StyleSheet.absoluteFill}
        initialRegion={SINGAPORE_REGION}
        onMapReady={framePins}
        toolbarEnabled={false}
      >
        {pins.map((e) => {
          const n = dayEvents.indexOf(e) + 1;
          return (
            <Marker
              key={e.id}
              ref={(m) => {
                markerRefs.current.set(e.id, m);
              }}
              coordinate={{ latitude: e.lat!, longitude: e.lng! }}
              title={numbered ? `${n}. ${e.title}` : e.title}
              description={`${formatTime(new Date(e.date_time))} · ${plannerStatusLabel[e.status]}`}
              pinColor={numbered ? undefined : isFirm(e.status) ? colors.accent : colors.markerBorder}
              onCalloutPress={() => onOpenEvent(e.id)}
            >
              {numbered && (
                <View style={[styles.pin, isFirm(e.status) ? styles.pinFirm : styles.pinMaybe]}>
                  <Text variant="badgeCount" tone="onAccent">{n}</Text>
                </View>
              )}
            </Marker>
          );
        })}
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
          {/* Legend: what the pin / row colours mean. */}
          <View style={styles.legend}>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, styles.pinFirm]} />
              <Text variant="caption" tone="muted">Going / hosting</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, styles.pinMaybe]} />
              <Text variant="caption" tone="muted">Undecided / waitlist</Text>
            </View>
          </View>
          <ScrollView>
            {dayEvents.map((e, i) => (
              <View key={e.id} style={i > 0 && styles.divided}>
                <PlannerEventRow
                  variant="table"
                  number={numbered ? i + 1 : undefined}
                  title={e.title}
                  meta={[formatTime(new Date(e.date_time)), e.location_type === 'place' && !isPlaceTbc(e.location) ? e.location : null]
                    .filter(Boolean)
                    .join(' · ')}
                  note={
                    e.location_type === 'online'
                      ? 'Online'
                      : !e.location || isPlaceTbc(e.location)
                        ? 'Place TBC'
                        : e.lat === null
                          ? 'Not on map'
                          : undefined
                  }
                  status={e.status}
                  onPress={() => showOnMap(e)}
                  onOpen={() => onOpenEvent(e.id)}
                  showStatus={false}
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
    backgroundColor: colors.mapPanel,
    boxShadow: shadows.md,
  },
  barLabel: { flex: 1, minWidth: 0 },
  picker: {
    maxHeight: sizes.mapDatePicker,
    padding: spacing.sm,
    borderRadius: radii.lg,
    backgroundColor: colors.mapPanel,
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
    backgroundColor: colors.mapPanel,
    boxShadow: shadows.md,
  },
  divided: { borderTopWidth: borders.hairline, borderTopColor: colors.border },
  // Numbered pins (busy days): a round badge with a white ring.
  pin: {
    width: sizes.mapPin,
    height: sizes.mapPin,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: borders.thick,
    borderColor: colors.textOnAccent,
    boxShadow: shadows.sm,
  },
  pinFirm: { backgroundColor: colors.accent },
  legend: {
    flexDirection: 'row',
    gap: spacing.lg,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderBottomWidth: borders.hairline,
    borderBottomColor: colors.border,
  },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  legendDot: { width: sizes.legendDot, height: sizes.legendDot, borderRadius: radii.pill },
  pinMaybe: { backgroundColor: colors.markerBorder },
});
