import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { colors, opacity, spacing } from '@/theme/tokens';
import { Text } from './Text';

type Item = { id: string; title: string; coverUrl?: string | null };

const COLUMNS = 3;

/** 3-across square covers touching each other, Instagram-style (profile Archive). Events without a cover show a title cover. */
export function CoverGrid({ items, onPress }: { items: Item[]; onPress: (id: string) => void }) {
  const [width, setWidth] = useState(0);
  // Exact cell size from the measured width, so it's always three per row.
  const cell = width / COLUMNS;

  return (
    <View style={styles.grid} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {!!cell &&
        items.map((item) => (
          <Pressable
            key={item.id}
            onPress={() => onPress(item.id)}
            accessibilityRole="button"
            accessibilityLabel={item.title}
            style={({ pressed }) => [styles.cell, { width: cell, height: cell }, pressed && styles.pressed]}
          >
            {item.coverUrl ? (
              <Image source={{ uri: item.coverUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
            ) : (
              <View style={styles.placeholder}>
                <Text variant="cardTitle" tone="onAccent" align="center" numberOfLines={4}>{item.title}</Text>
              </View>
            )}
          </Pressable>
        ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { overflow: 'hidden', backgroundColor: colors.surfaceSunken },
  pressed: { opacity: opacity.pressed },
  // No cover: the title is the cover (as on event cards).
  placeholder: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.sm, backgroundColor: colors.accent },
});
