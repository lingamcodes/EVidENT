import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { colors, opacity, radii, spacing } from '@/theme/tokens';
import { Text } from './Text';

type Item = { id: string; title: string; coverUrl?: string | null };

const COLUMNS = 3;
const GAP = spacing.xs;

/** 3-across square covers (profile Archive). Events without a cover show their title. */
export function CoverGrid({ items, onPress }: { items: Item[]; onPress: (id: string) => void }) {
  const [width, setWidth] = useState(0);
  // Exact cell size from the measured width, so it's always three per row.
  const cell = width ? Math.floor((width - GAP * (COLUMNS - 1)) / COLUMNS) : 0;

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
                <Text variant="small" tone="muted" align="center" numberOfLines={3}>{item.title}</Text>
              </View>
            )}
          </Pressable>
        ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP },
  cell: { borderRadius: radii.sm, overflow: 'hidden', backgroundColor: colors.surfaceSunken },
  pressed: { opacity: opacity.pressed },
  placeholder: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.sm },
});
