import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { spacing } from '@/theme/tokens';
import { Avatar } from './Avatar';
import { Text } from './Text';

type Props = {
  name: string;
  subtitle?: string;
  avatarUrl?: string | null;
  /** Usually a small Button, e.g. Follow / Following. */
  action?: ReactNode;
  /**
   * Opens the person (usually their profile). Only the avatar + name are tappable, so a
   * screen reader can still reach the action button separately.
   */
  onPress?: () => void;
};

/** Avatar + name + subtitle + trailing action — follow suggestions, guest lists, search. */
export function PersonRow({ name, subtitle, avatarUrl, action, onPress }: Props) {
  const who = (
    <>
      <Avatar name={name} uri={avatarUrl} size="md" />
      <View style={styles.text}>
        <Text variant="bodyStrong" numberOfLines={1}>{name}</Text>
        {subtitle && <Text variant="caption" numberOfLines={1}>{subtitle}</Text>}
      </View>
    </>
  );
  return (
    <View style={styles.row}>
      {onPress ? (
        <Pressable style={styles.who} onPress={onPress} accessibilityRole="button" accessibilityLabel={name}>
          {who}
        </Pressable>
      ) : (
        who
      )}
      {action}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  text: { flex: 1, gap: spacing.xxs },
  who: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
});
