import { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { borders, colors, layout, radii, shadows, spacing } from '@/theme/tokens';
import { Text } from './Text';

type Props = {
  message: string | null;
  onDismiss: () => void;
  /** Auto-hide after this many ms. */
  duration?: number;
};

const DEFAULT_DURATION = 5000;

/** Floating message at the top of the screen. Tap to dismiss; hides itself after a few seconds. */
export function Toast({ message, onDismiss, duration = DEFAULT_DURATION }: Props) {
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(onDismiss, duration);
    return () => clearTimeout(timer);
  }, [message, duration, onDismiss]);

  if (!message) return null;

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { top: insets.top + spacing.sm }]}>
      <Pressable onPress={onDismiss} accessibilityRole="alert" accessibilityHint="Tap to dismiss" style={styles.toast}>
        <Text variant="body">{message}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: layout.screenGutter, right: layout.screenGutter, alignItems: 'center' },
  toast: {
    width: '100%',
    maxWidth: layout.dialogMaxWidth,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.lg,
    borderWidth: borders.hairline,
    borderColor: colors.border,
    backgroundColor: colors.surfaceRaised,
    boxShadow: shadows.md,
  },
});
