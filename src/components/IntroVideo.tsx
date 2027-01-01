import { useEventListener } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

/**
 * Only a safety net if the video never plays or stalls (it is 2.8 s long): the app must not
 * be stuck behind it.
 */
const MAX_MS = 8000;
/** Show the video by now even if no "ready" signal came (so it can't stay invisible). */
const SHOW_BY_MS = 400;

/**
 * The opening animation (assets/animations), played once, muted, full screen, right after
 * the native splash. It can't be skipped. Calls onDone when it ends, fails or stalls.
 * Only loaded when the build has the video player (see animated-icon.tsx).
 */
export function IntroVideo({ onDone }: { onDone: () => void }) {
  const finished = useRef(false);
  const done = () => {
    if (finished.current) return;
    finished.current = true;
    onDone();
  };

  const player = useVideoPlayer(require('@/assets/animations/bumbumbummmmmm.mp4'), (p) => {
    p.muted = true;
    p.loop = false;
    // Never stops the person's music.
    p.audioMixingMode = 'mixWithOthers';
    p.play();
  });
  // Hidden for a moment so the splash shows instead of a black box; the "ready" signal can
  // come before we listen, so the current state is checked too, with a short fallback.
  const [ready, setReady] = useState(() => player.status === 'readyToPlay' || player.playing);

  useEventListener(player, 'playToEnd', done);
  useEventListener(player, 'statusChange', ({ status }) => {
    if (status === 'readyToPlay') setReady(true);
    if (status === 'error') done();
  });
  useEventListener(player, 'playingChange', ({ isPlaying }) => {
    if (isPlaying) setReady(true);
  });
  useEffect(() => {
    if (player.status === 'readyToPlay' || player.playing) setReady(true);
    // Start it again in case the first play() came before it had loaded.
    if (!player.playing) player.play();
    const show = setTimeout(() => setReady(true), SHOW_BY_MS);
    const stop = setTimeout(done, MAX_MS);
    return () => {
      clearTimeout(show);
      clearTimeout(stop);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <View style={styles.fill} accessible accessibilityLabel="Evlore">
      <VideoView
        player={player}
        style={[styles.fill, !ready && styles.hidden]}
        contentFit="cover"
        nativeControls={false}
        allowsPictureInPicture={false}
        pointerEvents="none"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { ...StyleSheet.absoluteFill },
  hidden: { opacity: 0 },
});
