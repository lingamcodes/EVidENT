import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { thumbOf } from '@/lib/images';
import { colors, radii, sizes, spacing } from '@/theme/tokens';
import { Card } from './Card';
import { Text } from './Text';

type Props = {
  /** Sentence with bold parts, e.g. <><Bold>Rachel</Bold> is going to <Bold>5k</Bold></> */
  children: ReactNode;
  time: string;
  thumbUrl?: string | null;
  thumbShape?: 'rounded' | 'circle';
  onPress?: () => void;
  /** Buttons under the sentence (e.g. Accept / Decline). */
  actions?: ReactNode;
};

/** One line of activity — the feed and notifications list. */
export function ActivityRow({ children, time, thumbUrl, thumbShape = 'rounded', onPress, actions }: Props) {
  const thumbStyle = [styles.thumb, thumbShape === 'circle' && styles.circle];

  return (
    <Card onPress={onPress}>
      <View style={styles.row}>
        {thumbUrl ? (
          <Image source={{ uri: thumbOf(thumbUrl) }} style={thumbStyle} contentFit="cover" />
        ) : (
          <View style={[thumbStyle, styles.placeholder]} />
        )}
        <View style={styles.text}>
          <Text variant="body">{children}</Text>
          <Text variant="caption">{time}</Text>
          {actions && <View style={styles.actions}>{actions}</View>}
        </View>
      </View>
    </Card>
  );
}

/** Bold span for use inside an ActivityRow sentence. */
export function Bold({ children, onPress }: { children: ReactNode; onPress?: () => void }) {
  return (
    <Text variant="bodyStrong" onPress={onPress} suppressHighlighting accessibilityRole={onPress ? 'link' : undefined}>
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  thumb: { width: sizes.thumb, height: sizes.thumb, borderRadius: radii.thumb },
  circle: { borderRadius: radii.pill },
  placeholder: { backgroundColor: colors.neutralMuted },
  text: { flex: 1, gap: spacing.xs },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs },
});
