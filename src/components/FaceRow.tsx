import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { colors, radii, sizes, spacing } from '@/theme/tokens';
import { Avatar } from './Avatar';
import { Text } from './Text';

type Person = { id: string; name: string; avatarUrl?: string | null };

type Props = {
  people: Person[];
  /** Everyone, including those not shown — adds a "+N · See all" tile. */
  total: number;
  onPressPerson?: (id: string) => void;
  onSeeAll?: () => void;
};

/** Sideways-scrolling faces with first names ("Followed by 8 friends"). */
export function FaceRow({ people, total, onPressPerson, onSeeAll }: Props) {
  const more = total - people.length;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {people.map((p) => (
        <Pressable
          key={p.id}
          onPress={onPressPerson ? () => onPressPerson(p.id) : undefined}
          accessibilityRole="button"
          accessibilityLabel={p.name}
          style={styles.tile}
        >
          <Avatar name={p.name} uri={p.avatarUrl} size="lg" />
          <Text variant="small" tone="strong" align="center" numberOfLines={1}>{p.name.split(' ')[0]}</Text>
        </Pressable>
      ))}
      {(more > 0 || onSeeAll) && (
        <Pressable onPress={onSeeAll} accessibilityRole="button" accessibilityLabel="See all" style={styles.tile}>
          <View style={styles.more}>
            {more > 0 && <Text variant="label" tone="muted">{`+${more}`}</Text>}
          </View>
          <Text variant="small" tone="muted" align="center">See all</Text>
        </Pressable>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { gap: spacing.md + 2, paddingTop: spacing.sm },
  tile: { width: sizes.avatar.lg + spacing.xs, alignItems: 'center', gap: spacing.xs },
  more: {
    width: sizes.avatar.lg,
    height: sizes.avatar.lg,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.track,
  },
});
