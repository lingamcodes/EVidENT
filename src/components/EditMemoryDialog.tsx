import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { addMemoryPhotos, loadMemory, saveMemory, type Memory } from '@/lib/memories';
import { colors, opacity, radii, sizes, spacing } from '@/theme/tokens';
import { AddTile } from './AddTile';
import { Button } from './Button';
import { Dialog } from './Dialog';
import { Bone, Skeleton } from './Skeleton';
import { Tag } from './Tag';
import { Text } from './Text';
import { Toggle } from './Toggle';

type Props = {
  visible: boolean;
  userId?: string;
  eventId: string | null;
  onClose: () => void;
  /** After a save or added photos, so the post can reload. */
  onChanged: () => void;
};

const COLUMNS = 3;
/** Your own photos per memory (matches add_memory_photo). */
const MAX_OWN = 30;

/**
 * "Edit memory" on your own Archive post: hide it from your profile, add your own
 * photos (only on your post, not the event's shared album), and tap photos to choose
 * which show and in what order.
 */
export function EditMemoryDialog({ visible, userId, eventId, onClose, onChanged }: Props) {
  const [memory, setMemory] = useState<Memory | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [hidden, setHidden] = useState(false);
  const [gridWidth, setGridWidth] = useState(0);
  const [adding, setAdding] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();

  const load = async (keepPicked?: string[]) => {
    if (!eventId) return;
    await loadMemory(eventId)
      .then((m) => {
        setMemory(m);
        if (!m) return;
        const all = m.choices.map((c) => c.url);
        setPicked(keepPicked ?? m.photos?.filter((u) => all.includes(u)) ?? all);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load this memory.'));
  };

  useEffect(() => {
    if (!visible) return;
    setMemory(null);
    setError(undefined);
    load();
  }, [visible, eventId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (memory) setHidden(memory.hidden);
  }, [memory?.hidden]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (url: string) =>
    setPicked(picked.includes(url) ? picked.filter((u) => u !== url) : [...picked, url]);

  const ownCount = memory?.choices.filter((c) => c.mine).length ?? 0;

  const addPhotos = async () => {
    if (!userId || !eventId) return;
    setAdding(true);
    setError(undefined);
    try {
      const urls = await addMemoryPhotos(userId, eventId, MAX_OWN - ownCount);
      if (urls.length) {
        await load([...picked, ...urls]);
        onChanged();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not add those photos.');
    } finally {
      setAdding(false);
    }
  };

  const save = async () => {
    if (!eventId || !memory) return;
    const all = memory.choices.map((c) => c.url);
    // Everything in the default order = no choice, so new photos keep showing up.
    const isDefault = picked.length === all.length && picked.every((u, i) => u === all[i]);
    setSaving(true);
    setError(undefined);
    try {
      await saveMemory(eventId, hidden, isDefault || all.length === 0 ? null : picked);
      onChanged();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save.');
    } finally {
      setSaving(false);
    }
  };

  const tile = gridWidth > 0 ? (gridWidth - spacing.sm * (COLUMNS - 1)) / COLUMNS : 0;

  return (
    <Dialog
      visible={visible}
      onClose={onClose}
      title="Edit memory"
      actions={
        <>
          <Button label="Cancel" variant="secondary" size="sm" onPress={onClose} />
          <Button
            label="Save"
            size="sm"
            onPress={save}
            loading={saving}
            disabled={!memory || adding || (memory.choices.length > 0 && picked.length === 0)}
          />
        </>
      }
    >
      <View style={styles.section}>
        <Toggle label="Hide from my profile" value={hidden} onChange={setHidden} />
        <Text variant="small" tone="muted">
          {hidden ? "Others won't see this post. You still will." : 'Shown on your profile.'}
        </Text>
      </View>

      <View style={styles.section}>
        <Text variant="label" tone="strong">Photos on your post</Text>
        <Text variant="small" tone="muted">
          Tap to choose which show, in the order you tap. Photos you add only appear on your post.
        </Text>
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.section}>
        <View style={styles.grid} onLayout={(e) => setGridWidth(e.nativeEvent.layout.width)}>
          {memory === null ? (
            <Skeleton style={styles.grid}>
              {Array.from({ length: COLUMNS }, (_, i) => (
                <Bone key={i} width={tile} height={tile} radius="sm" />
              ))}
            </Skeleton>
          ) : (
            memory.choices.map(({ url, mine }) => {
                const n = picked.indexOf(url) + 1;
                return (
                  <Pressable
                    key={url}
                    onPress={() => toggle(url)}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: n > 0 }}
                    accessibilityLabel={n > 0 ? `Photo, shown ${n}${mine ? ', yours' : ''}` : `Photo, not shown${mine ? ', yours' : ''}`}
                    style={{ width: tile, height: tile }}
                  >
                    <Image source={{ uri: url }} style={[styles.photo, n === 0 && styles.unpicked]} contentFit="cover" />
                    {n > 0 && (
                      <View style={styles.number}>
                        <Text variant="badgeCount" tone="onAccent">{n}</Text>
                      </View>
                    )}
                    {mine && (
                      <View style={styles.mine} pointerEvents="none">
                        <Tag label="Yours" variant="overlay" />
                      </View>
                    )}
                  </Pressable>
                );
              })
          )}
        </View>
        {memory !== null && ownCount < MAX_OWN && (
          <AddTile
            title={adding ? 'Adding…' : '+ Add photos'}
            subtitle="Only on your post"
            onPress={adding ? () => {} : addPhotos}
          />
        )}
      </ScrollView>

      {error && <Text variant="small" tone="danger">{error}</Text>}
    </Dialog>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.xs },
  scroll: { maxHeight: sizes.memoryGridHeight },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  photo: { width: '100%', height: '100%', borderRadius: radii.sm, backgroundColor: colors.neutralMuted },
  unpicked: { opacity: opacity.dimmed },
  number: {
    position: 'absolute',
    top: spacing.xs,
    right: spacing.xs,
    minWidth: sizes.countBadge,
    height: sizes.countBadge,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accent,
  },
  mine: { position: 'absolute', left: spacing.xs, bottom: spacing.xs },
});
