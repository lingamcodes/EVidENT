import { useEffect, useRef, type ReactNode } from 'react';
import { Animated, StyleSheet, View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';

import { colors, motion, radii, sizes } from '@/theme/tokens';

type GroupProps = {
  children: ReactNode;
  /** Read by screen readers instead of the shapes. */
  label?: string;
  style?: StyleProp<ViewStyle>;
};

/**
 * A loading placeholder made of Bones. Invisible for the first moment (so fast
 * loads don't flash), then fades in once and stays still.
 */
export function Skeleton({ children, label = 'Loading', style }: GroupProps) {
  const fade = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    // One short fade-in, then still. No endless pulse: a never-ending native animation held
    // back screen updates on iOS (Home kept showing placeholders until you touched the screen).
    const appear = Animated.sequence([
      Animated.delay(motion.skeletonDelay),
      Animated.timing(fade, { toValue: 1, duration: motion.skeletonFadeIn, useNativeDriver: true }),
    ]);
    appear.start();
    return () => appear.stop();
  }, [fade]);

  return (
    <Animated.View
      style={{ opacity: fade }}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      importantForAccessibility="yes"
    >
      <View importantForAccessibility="no-hide-descendants" style={style}>
        {children}
      </View>
    </Animated.View>
  );
}

type BoneProps = {
  width?: DimensionValue;
  height?: DimensionValue;
  /** 'text' = a line of body text; 'title' = a heading line; 'circle' = avatar. */
  shape?: 'rect' | 'text' | 'title' | 'circle';
  radius?: keyof typeof radii | 'none';
  /** e.g. 1 for a square cover that fills the width. */
  aspectRatio?: number;
};

/** One grey placeholder shape inside a Skeleton. */
export function Bone({ width = '100%', height, shape = 'rect', radius, aspectRatio }: BoneProps) {
  const h = height ?? (shape === 'title' ? sizes.skeletonTitle : shape === 'text' ? sizes.skeletonLine : undefined);
  return (
    <View
      style={[
        styles.bone,
        { width, height: h, aspectRatio },
        shape === 'circle' && { width: h, borderRadius: radii.pill },
        (shape === 'text' || shape === 'title') && { borderRadius: radii.pill },
        radius && { borderRadius: radius === 'none' ? 0 : radii[radius] },
      ]}
    />
  );
}

const styles = StyleSheet.create({
  bone: { backgroundColor: colors.skeleton, borderRadius: radii.sm },
});
