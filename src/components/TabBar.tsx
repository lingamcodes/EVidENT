import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import type { TabTriggerSlotProps } from 'expo-router/ui';
import { forwardRef, type ComponentRef, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { borders, colors, layout, radii, shadows, sizes, spacing } from '@/theme/tokens';
import { Text } from './Text';

/**
 * Space under the tab bar's icons: they sit a little into the home-indicator area (like the
 * built-in iPhone tab bars), so the bar is lower and slimmer; phones without it keep a small gap.
 */
export const tabBarBottomPadding = (insetBottom: number) => Math.max(insetBottom - spacing.xs, spacing.sm);

/** The design's bottom bar: surface background, hairline on top. Children are the tabs. */
export function TabBar({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { paddingBottom: tabBarBottomPadding(insets.bottom) }]}>
      <View style={styles.row}>{children}</View>
    </View>
  );
}

type ItemProps = TabTriggerSlotProps & {
  label: string;
  icon: SymbolViewProps['name'];
};

/** One tab: just the icon (the name is read out by screen readers); accent when active. Used as a TabTrigger child. */
export const TabBarItem = forwardRef<ComponentRef<typeof View>, ItemProps>(function TabBarItem(
  { label, icon, isFocused, ...pressable },
  ref,
) {
  const tint = isFocused ? colors.accentText : colors.textSubtle;
  return (
    <Pressable
      ref={ref}
      {...pressable}
      accessibilityRole="tab"
      accessibilityState={{ selected: !!isFocused }}
      accessibilityLabel={label}
      style={styles.item}
    >
      <SymbolView name={icon} size={sizes.icon} tintColor={tint} />
    </Pressable>
  );
});

/** Raised accent "+" in the middle of the bar. It's an action, not a tab. */
export function CreateButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Create event"
      style={({ pressed }) => [styles.create, pressed && styles.createPressed]}
    >
      <Text variant="heading" tone="onAccent">+</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    paddingTop: spacing.sm + 1,
    paddingHorizontal: spacing.xxl - 2,
    backgroundColor: colors.pageBottom,
    borderTopWidth: borders.hairline,
    borderTopColor: colors.border,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    maxWidth: layout.contentMaxWidth,
    alignSelf: 'center',
  },
  item: { alignItems: 'center', justifyContent: 'center', minWidth: sizes.tabBarCreate, minHeight: layout.touchTarget },
  create: {
    width: sizes.tabBarCreate,
    height: sizes.tabBarCreate,
    marginTop: -spacing.sm,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accent,
    boxShadow: shadows.md,
  },
  createPressed: { backgroundColor: colors.accentPressed },
});
