import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { thumbOf } from '@/lib/images';
import { borders, colors, opacity, radii, sizes, spacing } from '@/theme/tokens';
import { PhotoImage } from './PhotoImage';
import { Text } from './Text';

type Props = {
  thumbUrl?: string | null;
  /** 'lg' for event lists (Your events), 'md' for notifications. */
  thumbSize?: 'md' | 'lg';
  /** Bold first line (an event's title). */
  title?: string;
  /** Shown right after the title, e.g. a "Hosted" tag. */
  titleTag?: ReactNode;
  /** Push the title tag to the right edge instead of right after the title. */
  titleTagEnd?: boolean;
  /** A sentence (use <RowBold> for bold parts) or any lines under the title. */
  children?: ReactNode;
  /** Small grey line at the bottom (time). */
  meta?: string;
  /** Shows an accent dot on the right. */
  unread?: boolean;
  /** Greys the picture (e.g. deleted from your archive). */
  dimmed?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
};

/** Plain full-width list row with a hairline under it: no card around it. */
export function PlainRow({ thumbUrl, thumbSize = 'md', title, titleTag, titleTagEnd = false, children, meta, unread, dimmed, onPress, accessibilityLabel }: Props) {
  const side = sizes.listThumb[thumbSize];
  const thumbStyle = [{ width: side, height: side }, styles.thumb, dimmed && styles.dimmed];

  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      {thumbUrl ? (
        <PhotoImage uri={thumbOf(thumbUrl)} style={thumbStyle} contentFit="cover" />
      ) : (
        <View style={[thumbStyle, styles.placeholder]} />
      )}
      <View style={styles.text}>
        {title && (
          <View style={styles.titleRow}>
            <View style={[styles.shrink, titleTagEnd && styles.grow]}>
              <Text variant="rowTitle" numberOfLines={2}>{title}</Text>
            </View>
            {titleTag}
          </View>
        )}
        {typeof children === 'string' ? <Text variant="rowText">{children}</Text> : children}
        {meta && <Text variant="small" tone="muted">{meta}</Text>}
      </View>
      {unread && <View style={styles.dot} accessibilityLabel="New" />}
    </Pressable>
  );
}

/** A sentence line inside a PlainRow, at the row's size. */
export function RowText({ children, tone, lines }: { children: ReactNode; tone?: 'strong' | 'muted'; lines?: number }) {
  return (
    <Text variant="rowText" tone={tone} numberOfLines={lines}>
      {children}
    </Text>
  );
}

/** Bold span inside a RowText sentence. */
export function RowBold({ children }: { children: ReactNode }) {
  return <Text variant="rowTextStrong">{children}</Text>;
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    borderBottomWidth: borders.hairline,
    borderBottomColor: colors.border,
  },
  pressed: { backgroundColor: colors.pressedTint },
  thumb: { borderRadius: radii.thumb },
  dimmed: { opacity: opacity.dimmed },
  placeholder: { backgroundColor: colors.neutralMuted },
  text: { flex: 1, gap: spacing.xs },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  shrink: { flexShrink: 1 },
  grow: { flexGrow: 1 },
  dot: { width: sizes.badgeDot, height: sizes.badgeDot, borderRadius: radii.pill, backgroundColor: colors.accent },
});
