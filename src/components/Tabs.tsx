import { Pressable, StyleSheet, Text, View } from 'react-native';

import { borders, colors, layout, radii, spacing, typography } from '@/theme/tokens';
import { CountBadge } from './CountBadge';

type Tab<K extends string> = {
  key: K;
  label: string;
  /** Red bubble with the number of unseen items; hidden at 0. */
  badge?: number;
};

type Props<K extends string> = {
  tabs: Tab<K>[];
  value: K;
  onChange: (key: K) => void;
  /** 'lg' = bigger labels (Home's Friends | Invites). */
  size?: 'md' | 'lg';
  /** 'underline' (default) or 'pills': one connected pill track, the chosen tab filled dark. */
  variant?: 'underline' | 'pills';
};

/** Underlined tabs — "Friends / Invites", "Upcoming / Past" — with optional unseen badges. */
export function Tabs<K extends string>({ tabs, value, onChange, size = 'md', variant = 'underline' }: Props<K>) {
  const pills = variant === 'pills';
  return (
    <View style={pills ? styles.pillRow : styles.row} accessibilityRole="tablist">
      {tabs.map((tab) => {
        const active = tab.key === value;
        const count = tab.badge ?? 0;
        return (
          <Pressable
            key={tab.key}
            onPress={() => onChange(tab.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={count ? `${tab.label}, ${count} new` : tab.label}
            style={pills ? [styles.pill, active && styles.pillActive] : [styles.tab, active && styles.active]}
          >
            <View style={styles.labelRow}>
              <Text
                style={[size === 'lg' ? typography.tabLarge : typography.tab, { color: pills ? (active ? colors.textOnAccent : colors.textStrong) : active ? colors.text : colors.textSubtle }]}
              >
                {tab.label}
              </Text>
              <CountBadge count={count} />
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', borderBottomWidth: borders.hairline, borderBottomColor: colors.border },
  tab: {
    flex: 1,
    alignItems: 'center',
    paddingTop: spacing.md - 2,
    paddingBottom: spacing.sm + 1,
    borderBottomWidth: borders.thick,
    borderBottomColor: 'transparent',
  },
  active: { borderBottomColor: colors.text },
  // One connected track (like the Planner's Calendar / Map), the chosen tab filled dark.
  pillRow: {
    flexDirection: 'row',
    gap: spacing.xxs,
    padding: spacing.xxs,
    borderRadius: radii.pill,
    borderWidth: borders.hairline,
    borderColor: colors.border,
    backgroundColor: colors.group,
  },
  pill: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: layout.touchTarget,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.pill,
  },
  pillActive: { backgroundColor: colors.text },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs + 1 },
});
