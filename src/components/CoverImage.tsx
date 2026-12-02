import { Image } from 'expo-image';
import { useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { colors, radii, sizes, spacing } from '@/theme/tokens';
import { Tag } from './Tag';
import { Text } from './Text';

type Props = {
  uri: string | null;
  /**
   * More photos after the cover (an event's album). With any, the box swipes
   * sideways through cover + album, with a "2/8" counter in the corner.
   */
  album?: string[];
  /** Rounded corners for standalone use; off when it sits inside a card. */
  rounded?: boolean;
  /** Page dots under the photo (Instagram-style) when there's more than one. */
  dots?: boolean;
  /**
   * The event's title: with no cover photo, it becomes the cover (title in the heading
   * font on the accent colour). 'sm' for small tiles.
   */
  title?: string;
  titleSize?: 'lg' | 'sm';
  /** Overlays such as badges, positioned over the photo. */
  children?: ReactNode;
  accessibilityLabel?: string;
};

const [ratioW, ratioH] = sizes.coverRatio;

/**
 * Event cover in the standard square box. Covers are cropped square on upload;
 * older photos in other shapes fill the box (trimmed at the edges, never stretched).
 * No cover + a title = a title cover; with an album it's the first page.
 */
export function CoverImage({
  uri,
  album = [],
  rounded = true,
  dots = false,
  title,
  titleSize = 'lg',
  children,
  accessibilityLabel,
}: Props) {
  // null page = the title cover.
  const photos: (string | null)[] = [...(uri ? [uri] : title ? [null] : []), ...album];
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);

  const titleCover = (
    <View style={[styles.titleCover, titleSize === 'sm' && styles.titleCoverSmall]} accessibilityLabel={title}>
      <Text variant={titleSize === 'sm' ? 'cardTitle' : 'display'} tone="onAccent" align="center" numberOfLines={titleSize === 'sm' ? 4 : 5}>
        {title}
      </Text>
    </View>
  );

  const box = (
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
            {photos.map((photo, i) =>
              photo === null ? (
                <View key="title" style={{ width, height: '100%' }}>
                  {titleCover}
                </View>
              ) : (
                <Image
                  key={`${i}:${photo}`}
                  source={{ uri: photo }}
                  style={{ width, height: '100%' }}
                  contentFit="cover"
                  accessibilityLabel={accessibilityLabel && `${accessibilityLabel}, photo ${i + 1} of ${photos.length}`}
                />
              ),
            )}
          </ScrollView>
          <View style={styles.counter} pointerEvents="none">
            <Tag label={`${index + 1}/${photos.length}`} variant="overlay" />
          </View>
        </>
      ) : photos[0] ? (
        <Image source={{ uri: photos[0] }} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityLabel={accessibilityLabel} />
      ) : photos[0] === null ? (
        <View style={StyleSheet.absoluteFill}>{titleCover}</View>
      ) : (
        <View style={[StyleSheet.absoluteFill, styles.placeholder]} />
      )}
      {children}
    </View>
  );
  if (!dots || photos.length < 2) return box;
  return (
    <View style={styles.withDots}>
      {box}
      <View style={styles.dots} pointerEvents="none">
        {photos.map((photo, i) => (
          <View key={`${i}:${photo}`} style={[styles.dot, i === index && styles.dotActive]} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { width: '100%', aspectRatio: ratioW / ratioH, overflow: 'hidden' },
  rounded: { borderRadius: radii.lg },
  placeholder: { backgroundColor: colors.neutralMuted },
  titleCover: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl, backgroundColor: colors.accent },
  titleCoverSmall: { padding: spacing.sm },
  counter: { position: 'absolute', top: spacing.md, right: spacing.md },
  withDots: { gap: spacing.sm },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: spacing.xs },
  dot: { width: sizes.carouselDot, height: sizes.carouselDot, borderRadius: radii.pill, backgroundColor: colors.neutralMuted },
  dotActive: { backgroundColor: colors.accent },
});
