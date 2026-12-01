import { Image } from 'expo-image';
import { useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { colors, radii, sizes, spacing } from '@/theme/tokens';
import { Tag } from './Tag';

type Props = {
  uri: string | null;
  /**
   * More photos after the cover (an event's album). With any, the box swipes
   * sideways through cover + album, with a "2/8" counter in the corner.
   */
  album?: string[];
  /** Rounded corners for standalone use; off when it sits inside a card. */
  rounded?: boolean;
  /** Overlays such as badges, positioned over the photo. */
  children?: ReactNode;
  accessibilityLabel?: string;
};

const [ratioW, ratioH] = sizes.coverRatio;

/**
 * Event cover in the standard square box. Covers are cropped square on upload;
 * older photos in other shapes fill the box (trimmed at the edges, never stretched).
 */
export function CoverImage({ uri, album = [], rounded = true, children, accessibilityLabel }: Props) {
  const photos = [...(uri ? [uri] : []), ...album];
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);

  return (
    <View style={[styles.box, rounded && styles.rounded]} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {photos.length > 1 && width > 0 ? (
        <>
          <ScrollView
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            style={StyleSheet.absoluteFill}
            scrollEventThrottle={32}
            onScroll={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
          >
            {photos.map((photo, i) => (
              <Image
                key={`${i}:${photo}`}
                source={{ uri: photo }}
                style={{ width, height: '100%' }}
                contentFit="cover"
                accessibilityLabel={accessibilityLabel && `${accessibilityLabel}, photo ${i + 1} of ${photos.length}`}
              />
            ))}
          </ScrollView>
          <View style={styles.counter} pointerEvents="none">
            <Tag label={`${index + 1}/${photos.length}`} variant="overlay" />
          </View>
        </>
      ) : photos[0] ? (
        <Image source={{ uri: photos[0] }} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityLabel={accessibilityLabel} />
      ) : (
        <View style={[StyleSheet.absoluteFill, styles.placeholder]} />
      )}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { width: '100%', aspectRatio: ratioW / ratioH, overflow: 'hidden' },
  rounded: { borderRadius: radii.lg },
  placeholder: { backgroundColor: colors.neutralMuted },
  counter: { position: 'absolute', top: spacing.md, right: spacing.md },
});
