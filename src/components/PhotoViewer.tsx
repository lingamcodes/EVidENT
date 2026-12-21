import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { FlatList, Modal, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, spacing } from '@/theme/tokens';
import { Avatar } from './Avatar';
import { Button } from './Button';
import { Icon } from './Icon';
import { IconButton } from './IconButton';
import { PhotoImage } from './PhotoImage';
import { Text } from './Text';

type Photo = { id: string; url: string };

type Props<P extends Photo> = {
  photos: P[];
  /** Which photo is open; null = closed. */
  index: number | null;
  onClose: () => void;
  /** Shown as a Delete button for photos this returns true for. */
  canDelete?: (photo: P) => boolean;
  onDelete?: (photo: P) => void;
  /** Host reviewing: a Keep button for photos this returns true for. */
  canKeep?: (photo: P) => boolean;
  onKeep?: (photo: P) => void;
  /** Shown as a Report button for photos this returns true for (other people's). */
  canReport?: (photo: P) => boolean;
  onReport?: (photo: P) => void;
  /** "Added by …" along the bottom (e.g. for the host reviewing guests' photos). */
  credit?: (photo: P) => { name: string; avatarUrl?: string | null } | null | undefined;
};

/** Full-screen photos on a dark background: swipe sideways, "3 / 12", ✕ to close, optional Keep / Report / Delete. */
export function PhotoViewer<P extends Photo>({ photos, index, onClose, canDelete, onDelete, canKeep, onKeep, canReport, onReport, credit }: Props<P>) {
  const { width, height } = useWindowDimensions();
  // Inside a Modal the native SafeAreaView can measure 0, leaving ✕ under the notch.
  const insets = useSafeAreaInsets();
  const [current, setCurrent] = useState(index ?? 0);
  const listRef = useRef<ComponentRef<typeof FlatList<P>>>(null);

  // Delete asks twice (a second popup can't open over this one on iOS).
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    if (index === null) return;
    setCurrent(index);
    // Already open (e.g. Keep moved on to the next new photo): show that photo too.
    if (index < photos.length) listRef.current?.scrollToIndex({ index, animated: false });
  }, [index]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setConfirming(false), [current, index]);

  const photo = photos[current];
  const creditFor = photo ? credit?.(photo) : null;

  return (
    <Modal visible={index !== null && photos.length > 0} animationType="fade" onRequestClose={onClose} supportedOrientations={['portrait']} statusBarTranslucent>
      <View style={styles.backdrop}>
        <FlatList
          ref={listRef}
          data={photos}
          keyExtractor={(p) => p.id}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          initialScrollIndex={index ?? 0}
          getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
          onMomentumScrollEnd={(e) => setCurrent(Math.round(e.nativeEvent.contentOffset.x / width))}
          renderItem={({ item }) => (
            <PhotoImage uri={item.url} style={{ width, height }} contentFit="contain" accessibilityLabel="Photo" />
          )}
        />
        <View style={[styles.bar, { paddingTop: insets.top + spacing.sm }]} pointerEvents="box-none">
          <IconButton
            icon={<Icon name={{ ios: 'xmark', android: 'close' }} tone="onAccent" />}
            onPress={onClose}
            accessibilityLabel="Close"
            variant="overlay"
          />
          <Text variant="label" tone="onOverlay">{`${Math.min(current + 1, photos.length)} / ${photos.length}`}</Text>
          <View style={styles.side}>
            {photo && canKeep?.(photo) && onKeep && (
              <Button label="Keep" size="sm" onPress={() => onKeep(photo)} />
            )}
            {photo && canReport?.(photo) && onReport && (
              <Button label="Report" variant="dangerSoft" size="sm" onPress={() => onReport(photo)} />
            )}
            {photo && canDelete?.(photo) && onDelete && (
              <Button
                label={confirming ? 'Tap to delete' : 'Delete'}
                variant="danger"
                size="sm"
                onPress={() => (confirming ? onDelete(photo) : setConfirming(true))}
              />
            )}
          </View>
        </View>
        {photo && creditFor && (
          <View style={[styles.credit, { paddingBottom: insets.bottom + spacing.md }]} pointerEvents="none">
            <Avatar name={creditFor.name} uri={creditFor.avatarUrl} size="sm" />
            <Text variant="label" tone="onOverlay" numberOfLines={1}>{`Added by ${creditFor.name}`}</Text>
          </View>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: colors.viewer },
  bar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
  },
  credit: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
  side: { minWidth: spacing.xxxl, flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm },
});
