import { Image } from 'expo-image';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { colors, layout, opacity, radii, sizes, spacing } from '@/theme/tokens';
import { Avatar } from './Avatar';
import { Text } from './Text';

type Props = {
  photos: { id: string; url: string }[];
  /** Shown over the bottom of the photo (and over the placeholder when there are none). */
  name: string;
  subtitle?: string;
  /** Top corners, e.g. ‹ back and ···. */
  topLeft?: ReactNode;
  topRight?: ReactNode;
  /** Bottom-right of the photo, e.g. the + add-photo button on your own profile. */
  bottomRight?: ReactNode;
  /** Long-press on a photo (your own profile: set as main / delete). */
  onLongPressPhoto?: (photo: { id: string; url: string }, index: number) => void;
};

/**
 * Telegram-style profile header: full-width photos with progress bars at the top.
 * Tap the right side for the next photo, the left side for the previous one. Breaks
 * out of the Screen's gutters and top padding so it runs edge to edge.
 */
export function PhotoSlideshow({ photos, name, subtitle, topLeft, topRight, bottomRight, onLongPressPhoto }: Props) {
  const { width } = useWindowDimensions();
  const height = Math.round(width * sizes.profilePhotoAspect);
  const [index, setIndex] = useState(0);
  const current = Math.min(index, Math.max(photos.length - 1, 0));
  const photo = photos[current];

  const onPress = (x: number) => {
    if (photos.length < 2) return;
    // Left third goes back, the rest goes forward (like Telegram / Instagram stories).
    if (x < width / 3) setIndex(current === 0 ? photos.length - 1 : current - 1);
    else setIndex(current === photos.length - 1 ? 0 : current + 1);
  };

  return (
    <View style={[styles.frame, { height }]}>
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={(e) => onPress(e.nativeEvent.locationX)}
        onLongPress={photo && onLongPressPhoto ? () => onLongPressPhoto(photo, current) : undefined}
        accessibilityRole={photos.length > 1 ? 'adjustable' : 'image'}
        accessibilityLabel={photos.length > 1 ? `${name}, photo ${current + 1} of ${photos.length}` : name}
      >
        {photo ? (
          <Image source={{ uri: photo.url }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />
        ) : (
          <View style={styles.placeholder}>
            <Avatar name={name} size="xxl" />
          </View>
        )}
      </Pressable>

      <View style={styles.top} pointerEvents="box-none">
        {photos.length > 1 && (
          <View style={styles.segments} pointerEvents="none">
            {photos.map((p, i) => (
              <View key={p.id} style={[styles.segment, i !== current && styles.segmentDim]} />
            ))}
          </View>
        )}
        <View style={styles.corners} pointerEvents="box-none">
          {topLeft ?? <View />}
          {topRight}
        </View>
      </View>

      <View style={styles.bottom} pointerEvents="box-none">
        <View style={styles.names} pointerEvents="none">
          <Text variant="title" tone="onOverlay" numberOfLines={2}>{name}</Text>
          {!!subtitle && <Text variant="small" tone="onOverlay" numberOfLines={1}>{subtitle}</Text>}
        </View>
        {bottomRight}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    marginHorizontal: -layout.screenGutter,
    marginTop: -spacing.lg,
    backgroundColor: colors.neutralMuted,
    overflow: 'hidden',
  },
  placeholder: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  top: { position: 'absolute', top: 0, left: 0, right: 0, padding: spacing.sm, gap: spacing.sm },
  segments: { flexDirection: 'row', gap: spacing.xxs },
  segment: { flex: 1, height: sizes.photoSegment, borderRadius: radii.pill, backgroundColor: colors.textOnOverlay },
  segmentDim: { opacity: opacity.dimmed },
  corners: { flexDirection: 'row', justifyContent: 'space-between' },
  bottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.md,
    paddingHorizontal: layout.screenGutter,
    paddingTop: spacing.xl,
    paddingBottom: spacing.lg,
    backgroundColor: colors.overlay,
  },
  names: { flex: 1, gap: spacing.xxs },
});
