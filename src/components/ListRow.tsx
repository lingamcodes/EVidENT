import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { borders, colors, spacing } from '@/theme/tokens';
import { Text } from './Text';

type Props = {
  label: string;
  /** Shown on the right (e.g. an email, "Coming soon"). */
  detail?: string;
  onPress?: () => void;
  /** 'danger' for destructive rows (Delete account). */
  tone?: 'default' | 'danger';
  /** Something on the right instead of the chevron (e.g. a Toggle). */
  trailing?: ReactNode;
  /** Draw a hairline above (rows after the first in a group). */
  divided?: boolean;
};

/** One row in a settings list: label, optional detail, chevron when tappable. */
export function ListRow({ label, detail, onPress, tone = 'default', trailing, divided = false }: Props) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={detail ? `${label}, ${detail}` : label}
      style={({ pressed }) => [styles.row, divided && styles.divided, pressed && styles.pressed]}
    >
      <View style={styles.label}>
        <Text variant="body" tone={tone === 'danger' ? 'danger' : 'strong'}>{label}</Text>
      </View>
      {!!detail && (
        <View style={styles.detail}>
          <Text variant="small" tone="muted" numberOfLines={1}>{detail}</Text>
        </View>
      )}
      {trailing ?? (onPress && <Text variant="heading" tone="subtle">›</Text>)}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.md, paddingHorizontal: spacing.lg },
  divided: { borderTopWidth: borders.hairline, borderTopColor: colors.border },
  pressed: { backgroundColor: colors.pressedTint },
  label: { flexShrink: 0 },
  detail: { flex: 1, alignItems: 'flex-end' },
});
