import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

/** intro-form.webp is fully red by now (and stays red for 6 s more). */
const RED_MS = 1550;
/** Longest the red screen waits for the page underneath: nobody gets stuck behind it. */
const MAX_WAIT_MS = 2000;
/** intro-open.webp: the arrows have left by 1 s; the file then stays see-through. */
const OPEN_MS = 1150;
/** Only safety nets, if a picture never shows. */
const FORM_FALLBACK_MS = 4000;
const OPEN_FALLBACK_MS = 1000;

type Step = 'loading' | 'forming' | 'red' | 'opening' | 'open';

/**
 * The opening animation, full screen, right after the native splash. It can't be skipped.
 *  1. intro-form.webp: the E forms and fills the screen red, then the red holds until the
 *     page underneath is `ready` (2 s at most).
 *  2. intro-open.webp: see-through around the red arrows, which slide away and uncover it.
 * `children` (the still splash) shows until the first frame is up.
 * Animated pictures, not video: see-through video needs a different file per phone type.
 */
export function IntroAnimation({
  ready,
  onDone,
  children,
}: {
  ready: boolean;
  onDone: () => void;
  children: React.ReactNode;
}) {
  const [step, setStep] = useState<Step>('loading');
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });

  useEffect(() => {
    const after = (ms: number, next: () => void) => {
      const t = setTimeout(next, ms);
      return () => clearTimeout(t);
    };
    switch (step) {
      case 'loading':
        return after(FORM_FALLBACK_MS, () => done.current());
      case 'forming':
        return after(RED_MS, () => setStep('red'));
      case 'red':
        return after(ready ? 0 : MAX_WAIT_MS, () => setStep('opening'));
      case 'opening':
        return after(OPEN_FALLBACK_MS, () => done.current());
      case 'open':
        return after(OPEN_MS, () => done.current());
    }
  }, [step, ready]);

  const opening = step === 'opening' || step === 'open';
  return (
    <View style={styles.overlay} accessible accessibilityLabel="Evlore">
      {step === 'loading' ? children : null}
      {/* Stays red behind the second picture until that one is up. */}
      {step !== 'open' ? (
        <Image
          source={require('@/assets/animations/intro-form.webp')}
          style={styles.fill}
          contentFit="cover"
          cachePolicy="memory"
          onDisplay={() => setStep((s) => (s === 'loading' ? 'forming' : s))}
          onError={() => done.current()}
        />
      ) : null}
      {opening ? (
        <Image
          source={require('@/assets/animations/intro-open.webp')}
          style={styles.fill}
          contentFit="cover"
          cachePolicy="memory"
          onDisplay={() => setStep('open')}
          onError={() => done.current()}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { ...StyleSheet.absoluteFill },
  overlay: { ...StyleSheet.absoluteFill, zIndex: 1000 },
});
