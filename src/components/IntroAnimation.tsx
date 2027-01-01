import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

/** The arrows have left by 2.4 s; the file then stays see-through until 3 s. */
const PLAY_MS = 2600;
/** Only a safety net if the picture never shows: the app must not be stuck behind it. */
const MAX_MS = 5000;

/**
 * The opening animation (assets/animations/intro.webp), played once, full screen, right after
 * the native splash. It can't be skipped. From 1.6 s the file is see-through around the red
 * arrows, so as they slide away they uncover the page already open underneath.
 * `children` (the still splash) shows until the first frame is up, then goes.
 * An animated picture, not a video: see-through video needs a different file per phone type.
 */
export function IntroAnimation({ children, onDone }: { children: React.ReactNode; onDone: () => void }) {
  const [playing, setPlaying] = useState(false);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });
  useEffect(() => {
    const t = setTimeout(() => done.current(), playing ? PLAY_MS : MAX_MS);
    return () => clearTimeout(t);
  }, [playing]);

  return (
    <View style={styles.overlay} accessible accessibilityLabel="Evlore">
      {playing ? null : children}
      <Image
        source={require('@/assets/animations/intro.webp')}
        style={styles.fill}
        contentFit="cover"
        cachePolicy="memory"
        onDisplay={() => setPlaying(true)}
        onError={() => done.current()}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { ...StyleSheet.absoluteFill },
  overlay: { ...StyleSheet.absoluteFill, zIndex: 1000 },
});
