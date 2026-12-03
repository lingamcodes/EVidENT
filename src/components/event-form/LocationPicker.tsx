import * as Location from 'expo-location';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';

import type { Coords } from '@/lib/events';
import { SINGAPORE_REGION, singleSpotRegion } from '@/lib/maps';
import { borders, colors, radii, sizes, spacing } from '@/theme/tokens';
import { Text } from '../Text';

/** Wait this long after typing stops before looking the place up. */
const DEBOUNCE_MS = 700;

type Props = {
  /** What the host typed in "Where". */
  place: string;
  coords: Coords | null;
  onChange: (coords: Coords | null) => void;
};

/**
 * The event's exact spot (for the Planner map and Directions): the phone's own
 * geocoder (Apple / Google — free, nothing to set up) finds what the host typed,
 * and they can drag the pin or tap the map to fix it.
 */
export function LocationPicker({ place, coords, onChange }: Props) {
  const [status, setStatus] = useState<'idle' | 'finding' | 'notFound'>('idle');
  const mapRef = useRef<MapView>(null);
  // The place the pin belongs to: editing an event with a saved pin doesn't look it up again.
  const pinnedFor = useRef(coords ? place.trim() : '');

  useEffect(() => {
    const query = place.trim();
    if (query === pinnedFor.current) return;
    if (!query) {
      pinnedFor.current = '';
      onChange(null);
      setStatus('idle');
      return;
    }
    // The old pin belongs to the old place: drop it now, so saving early or offline
    // can't keep a pin for the wrong place.
    if (coords) onChange(null);
    setStatus('finding');
    let stale = false;
    const timer = setTimeout(async () => {
      try {
        const results = await Location.geocodeAsync(/singapore/i.test(query) ? query : `${query}, Singapore`);
        if (stale) return; // the place was changed again while this was looking
        pinnedFor.current = query;
        if (results[0]) {
          const found = { latitude: results[0].latitude, longitude: results[0].longitude };
          onChange(found);
          mapRef.current?.animateToRegion(singleSpotRegion(found));
          setStatus('idle');
        } else {
          onChange(null);
          setStatus('notFound');
        }
      } catch {
        if (stale) return;
        pinnedFor.current = query;
        onChange(null);
        setStatus('notFound');
      }
    }, DEBOUNCE_MS);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [place]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!place.trim()) return null;

  const move = (c: Coords) => {
    pinnedFor.current = place.trim();
    onChange(c);
    setStatus('idle');
  };

  return (
    <View style={styles.wrap}>
      <MapView
        ref={mapRef}
        style={styles.map}
        initialRegion={coords ? singleSpotRegion(coords) : SINGAPORE_REGION}
        onPress={(e) => move(e.nativeEvent.coordinate)}
        toolbarEnabled={false}
        accessibilityLabel="Map of the event's spot. Drag the pin or tap the map to move it."
      >
        {coords && <Marker coordinate={coords} draggable onDragEnd={(e) => move(e.nativeEvent.coordinate)} pinColor={colors.accent} />}
      </MapView>
      <Text variant="small" tone="muted">
        {status === 'finding'
          ? 'Finding it on the map…'
          : status === 'notFound'
            ? "Couldn't find that place. Tap the map where it is."
            : 'Not quite right? Drag the pin.'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs },
  map: {
    height: sizes.mapPreview,
    borderRadius: radii.md,
    borderWidth: borders.hairline,
    borderColor: colors.border,
    overflow: 'hidden',
  },
});
