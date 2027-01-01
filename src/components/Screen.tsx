import { createContext, useCallback, useContext, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Animated, Dimensions, Keyboard, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { borders, colors, layout, spacing } from '@/theme/tokens';

type Props = {
  children: ReactNode;
  /** Set false for screens that manage their own scrolling (lists, maps). */
  scroll?: boolean;
  /** Pinned below the scrolling content, e.g. a Publish / Save bar. */
  footer?: ReactNode;
  /**
   * Instagram-style header: slides away as you scroll down and comes back as soon
   * as you scroll up (always shown at the top of the page).
   */
  collapsingHeader?: ReactNode;
};

/**
 * The page fade is drawn by React Native itself (backgroundImage), so it needs no extra
 * native module and works in every build. The plain page colour sits underneath.
 */
const PAGE_FADE = `linear-gradient(to bottom, ${colors.backgroundGradient.join(', ')})`;

function Background({ children }: { children: ReactNode }) {
  // The fade is its own layer behind the page: on iOS a backgroundImage on the page itself
  // was drawn over the content.
  return (
    <View style={[styles.fill, styles.plain]}>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.fade]} />
      {children}
    </View>
  );
}

/** Lets inputs ask the screen to scroll them above the keyboard. */
const KeyboardRevealContext = createContext<((field: ComponentRef<typeof View>) => void) | null>(null);
export const useRevealAboveKeyboard = () => useContext(KeyboardRevealContext);

/** Lets content load more when the screen is scrolled near its bottom ("load more as you scroll"). */
const ScrollEndContext = createContext<((listener: (() => void) | null) => void) | null>(null);
/** Calls `onEnd` whenever the scrolling screen nears its bottom. */
export function useOnScrollEnd(onEnd: () => void) {
  const register = useContext(ScrollEndContext);
  const latest = useRef(onEnd);
  latest.current = onEnd;
  useEffect(() => {
    register?.(() => latest.current());
    return () => register?.(null);
  }, [register]);
}
/** How close to the bottom (px) counts as the end. */
const END_THRESHOLD = 600;

/** Gap kept between a focused field and the top of the keyboard. */
const KEYBOARD_GAP = spacing.xl;

/** Page wrapper: background fade (colors.backgroundGradient), safe area, side gutters, and keeps focused fields above the keyboard. */
export function Screen({ children, scroll = true, footer, collapsingHeader }: Props) {
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  // Collapsing header: hide distance follows scroll, clamped to the header's height,
  // so any upward scroll starts bringing it back.
  const scrollY = useRef(new Animated.Value(0)).current;
  const [headerHeight, setHeaderHeight] = useState(0);
  const headerOffset = Animated.diffClamp(
    scrollY.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolateLeft: 'clamp' }),
    0,
    Math.max(headerHeight, 1),
  ).interpolate({ inputRange: [0, Math.max(headerHeight, 1)], outputRange: [0, -Math.max(headerHeight, 1)] });
  const offsetY = useRef(0);
  const keyboardHeight = useRef(0);
  const pendingField = useRef<ComponentRef<typeof View> | null>(null);
  const endListener = useRef<(() => void) | null>(null);
  const registerEnd = useCallback((listener: (() => void) | null) => {
    endListener.current = listener;
  }, []);

  const reveal = useCallback((field: ComponentRef<typeof View>) => {
    field.measureInWindow((_x, y, _w, height) => {
      const visibleBottom = Dimensions.get('window').height - keyboardHeight.current - KEYBOARD_GAP;
      const overlap = y + height - visibleBottom;
      if (overlap > 0) scrollRef.current?.scrollTo({ y: offsetY.current + overlap, animated: true });
    });
  }, []);

  // iOS only: Android resizes the window for the keyboard and scrolls natively.
  const requestReveal = useCallback(
    (field: ComponentRef<typeof View>) => {
      if (Platform.OS !== 'ios') return;
      if (keyboardHeight.current > 0) reveal(field);
      else pendingField.current = field; // keyboard not up yet; reveal once it is
    },
    [reveal],
  );

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', (e) => {
      keyboardHeight.current = e.endCoordinates.height;
      if (pendingField.current) {
        reveal(pendingField.current);
        pendingField.current = null;
      }
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => {
      keyboardHeight.current = 0;
    });
    return () => {
      show.remove();
      hide.remove();
    };
  }, [reveal]);

  return (
    <Background>
      <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
        {scroll ? (
          <ScrollEndContext.Provider value={registerEnd}>
            <KeyboardRevealContext.Provider value={requestReveal}>
              {/* Starts below the status bar and clips the header as it slides up. */}
              <View style={styles.scrollArea}>
                <Animated.ScrollView
                  ref={scrollRef}
                  contentContainerStyle={[styles.content, collapsingHeader ? { paddingTop: headerHeight + spacing.lg } : null]}
                  keyboardShouldPersistTaps="handled"
                  keyboardDismissMode="interactive"
                  automaticallyAdjustKeyboardInsets
                  onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
                    useNativeDriver: true,
                    listener: (e: {
                      nativeEvent: { contentOffset: { y: number }; contentSize: { height: number }; layoutMeasurement: { height: number } };
                    }) => {
                      const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
                      offsetY.current = contentOffset.y;
                      if (contentOffset.y + layoutMeasurement.height >= contentSize.height - END_THRESHOLD) endListener.current?.();
                    },
                  })}
                  scrollEventThrottle={16}
                >
                  {children}
                </Animated.ScrollView>
                {collapsingHeader && (
                  <Animated.View
                    style={[styles.collapsingHeader, { transform: [{ translateY: headerOffset }] }]}
                    onLayout={(e) => setHeaderHeight(e.nativeEvent.layout.height)}
                  >
                    <View style={styles.column}>{collapsingHeader}</View>
                  </Animated.View>
                )}
              </View>
            </KeyboardRevealContext.Provider>
          </ScrollEndContext.Provider>
        ) : (
          <View style={[styles.content, styles.fill]}>{children}</View>
        )}
        {footer && (
          <View style={styles.footer}>
            <View style={styles.footerRow}>{footer}</View>
          </View>
        )}
      </SafeAreaView>
    </Background>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: {
    width: '100%',
    maxWidth: layout.contentMaxWidth,
    alignSelf: 'center',
    paddingHorizontal: layout.screenGutter,
    paddingVertical: spacing.lg,
    gap: spacing.xl,
  },
  /** Keeps header / footer content in line with the page on wide screens. */
  column: { width: '100%', maxWidth: layout.contentMaxWidth - 2 * layout.screenGutter, alignSelf: 'center' },
  fill: { flex: 1 },
  plain: { backgroundColor: colors.background },
  fade: { backgroundImage: PAGE_FADE },
  scrollArea: { flex: 1, overflow: 'hidden' },
  collapsingHeader: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: layout.screenGutter,
    paddingTop: spacing.lg,
    paddingBottom: spacing.sm,
    // See-through: just the arrow (and ···) over the page, no strip behind them.
    backgroundColor: colors.clear,
  },
  footerRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    width: '100%',
    maxWidth: layout.contentMaxWidth - 2 * layout.screenGutter,
    alignSelf: 'center',
  },
  footer: {
    paddingHorizontal: layout.screenGutter,
    paddingTop: spacing.md,
    paddingBottom: spacing.xl,
    backgroundColor: colors.group,
    borderTopWidth: borders.hairline,
    borderTopColor: colors.border,
  },
});
