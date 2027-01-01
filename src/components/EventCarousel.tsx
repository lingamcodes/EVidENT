import { Children, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Animated, Pressable, ScrollView, StyleSheet } from 'react-native';

import { carousel, layout, sizes, spacing } from '@/theme/tokens';

type Props = {
  /** EventCards — all the same size, so the carousel snaps card by card. */
  children: ReactNode;
  /** Width the cards were given (defaults to the standard card width). */
  cardWidth?: number;
  /**
   * Fanned deck (Home): the card in front is full size in the middle, the others tuck behind
   * it, smaller, peeking out on both sides. Tapping a card at the back brings it to the front.
   */
  overlap?: boolean;
};

/** Horizontal row of EventCards that snaps one card at a time. */
export function EventCarousel({ children, cardWidth = sizes.eventCard.width, overlap = false }: Props) {
  if (overlap) return <DeckCarousel cardWidth={cardWidth}>{children}</DeckCarousel>;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      snapToInterval={cardWidth + spacing.md}
      snapToAlignment="start"
      decelerationRate="fast"
      // Bleed to the screen edges so cards slide under the gutters, but start aligned with content.
      style={styles.bleed}
      contentContainerStyle={styles.row}
    >
      {children}
    </ScrollView>
  );
}

function DeckCarousel({ children, cardWidth }: { children: ReactNode; cardWidth: number }) {
  const items = Children.toArray(children);
  const step = Math.round(cardWidth * carousel.deckStep);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const x = useRef(new Animated.Value(0)).current;
  const [active, setActive] = useState(0);
  const [viewW, setViewW] = useState(0);
  // The front card sits in the middle of the screen; the same room at both ends lets the
  // first and last cards come to the middle too.
  const side = Math.max(layout.screenGutter, Math.round((viewW - cardWidth) / 2));

  return (
    <Animated.ScrollView
      ref={scrollRef}
      horizontal
      showsHorizontalScrollIndicator={false}
      snapToInterval={step}
      decelerationRate="fast"
      scrollEventThrottle={16}
      onLayout={(e) => setViewW(Math.round(e.nativeEvent.layout.width))}
      onScroll={Animated.event([{ nativeEvent: { contentOffset: { x } } }], {
        useNativeDriver: true,
        listener: (e: { nativeEvent: { contentOffset: { x: number } } }) => {
          const i = Math.min(items.length - 1, Math.max(0, Math.round(e.nativeEvent.contentOffset.x / step)));
          setActive((cur) => (cur === i ? cur : i));
        },
      })}
      style={styles.bleed}
      contentContainerStyle={[styles.deckRow, { paddingHorizontal: side }]}
    >
      {items.map((child, i) => {
        const at = i * step;
        const scale = x.interpolate({
          inputRange: [at - step, at, at + step],
          outputRange: [carousel.deckBackScale, 1, carousel.deckBackScale],
          extrapolate: 'clamp',
        });
        return (
          <Animated.View
            key={i}
            style={{
              width: cardWidth,
              marginLeft: i === 0 ? 0 : step - cardWidth,
              // The front card on top; the further from it, the further back.
              zIndex: items.length - Math.abs(i - active),
              transform: [{ scale }],
            }}
          >
            {child}
            {i !== active && (
              <Pressable
                style={StyleSheet.absoluteFill}
                onPress={() => scrollRef.current?.scrollTo({ x: at, animated: true })}
                accessibilityRole="button"
                accessibilityLabel="Bring to front"
              />
            )}
          </Animated.View>
        );
      })}
    </Animated.ScrollView>
  );
}

const styles = StyleSheet.create({
  // Room above and below so the cards' shadow isn't cut off (a ScrollView clips it); the
  // cards sit in the middle of it.
  bleed: { marginHorizontal: -layout.screenGutter },
  row: { gap: spacing.md, paddingHorizontal: layout.screenGutter, paddingVertical: spacing.lg },
  deckRow: { paddingVertical: spacing.lg },
});
