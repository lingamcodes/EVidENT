import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { Animated, StyleSheet } from 'react-native';

import { motion, spacing } from '@/theme/tokens';

type Props = {
  /** Whenever this changes, the content fades (and lifts) in again. */
  trigger: string;
  children: ReactNode;
};

/**
 * Sections that change with a tab (e.g. Basic / Advanced settings): fades them in when
 * the tab changes, so the switch is visible even when the difference is further down.
 * Spaced like the screen's own sections.
 */
export function FadeSwap({ trigger, children }: Props) {
  const fade = useRef(new Animated.Value(1)).current;
  const first = useRef(true);

  // Layout effect: starts hidden in the same frame the new content appears (no flash).
  useLayoutEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    fade.setValue(0);
    const anim = Animated.timing(fade, { toValue: 1, duration: motion.tabSwitchFade, useNativeDriver: true });
    anim.start();
    return () => anim.stop();
  }, [trigger, fade]);

  const lift = fade.interpolate({ inputRange: [0, 1], outputRange: [spacing.sm, 0] });
  return <Animated.View style={[styles.stack, { opacity: fade, transform: [{ translateY: lift }] }]}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  stack: { gap: spacing.xl },
});
