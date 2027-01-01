import { Pressable, StyleSheet, Text, View } from 'react-native';

import { borders, colors, radii, shadows, spacing, typography } from '@/theme/tokens';

type Option<K extends string> = { key: K; label: string };

type Props<K extends string> = {
  options: Option<K>[];
  value: K;
  onChange: (key: K) => void;
  /**
   * 'joined' = bordered pill, accent on the chosen option ("Public / Private").
   * 'track' = full-width sunken track, the chosen option filled in the accent colour (Planner "Calendar / Map").
   */
  variant?: 'joined' | 'track';
  /** 'joined' only: stretch to the full width, options sharing it equally (the track always does). */
  fullWidth?: boolean;
};

/** A choice of options in a pill — "Public / Private", "Calendar / Map". */
export function SegmentedControl<K extends string>({ options, value, onChange, variant = 'joined', fullWidth = false }: Props<K>) {
  if (variant === 'track') {
    return (
      <View style={styles.track} accessibilityRole="radiogroup">
        {options.map((opt) => {
          const active = opt.key === value;
          return (
            <Pressable
              key={opt.key}
              onPress={() => onChange(opt.key)}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              style={[styles.trackOption, active && styles.trackActive]}
            >
              <Text style={[typography.tabLarge, { color: active ? colors.textOnAccent : colors.textMuted }]}>{opt.label}</Text>
            </Pressable>
          );
        })}
      </View>
    );
  }
  return (
    <View style={[styles.row, fullWidth && styles.rowFull]} accessibilityRole="radiogroup">
      {options.map((opt, i) => {
        const active = opt.key === value;
        return (
          <Pressable
            key={opt.key}
            onPress={() => onChange(opt.key)}
            accessibilityRole="radio"
            accessibilityState={{ checked: active }}
            style={({ pressed }) => [
              styles.option,
              fullWidth && styles.optionFull,
              i > 0 && styles.divider,
              active && styles.active,
              pressed && !active && styles.pressed,
            ]}
          >
            <Text style={[typography.label, { color: active ? colors.textOnAccent : colors.text }]}>{opt.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignSelf: 'flex-start',
    overflow: 'hidden',
    borderRadius: radii.pill,
    borderWidth: borders.hairline,
    borderColor: colors.border,
  },
  rowFull: { alignSelf: 'stretch' },
  option: { paddingVertical: spacing.sm - 2, paddingHorizontal: spacing.md },
  optionFull: { flex: 1, alignItems: 'center' },
  divider: { borderLeftWidth: borders.hairline, borderLeftColor: colors.border },
  active: { backgroundColor: colors.accent },
  pressed: { backgroundColor: colors.pressedTint },
  track: {
    flexDirection: 'row',
    gap: spacing.xs,
    padding: spacing.xs,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceSunken,
  },
  trackOption: { flex: 1, alignItems: 'center', paddingVertical: spacing.md, borderRadius: radii.pill },
  trackActive: { backgroundColor: colors.accent, boxShadow: shadows.sm },
});
