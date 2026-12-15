import { createContext, useContext, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { borders, colors, opacity, radii, sizes, spacing } from '@/theme/tokens';
import { Avatar } from './Avatar';
import { Text } from './Text';

type Person = { id: string; name: string; avatarUrl?: string | null };

/** Faces per row: the row is split into this many equal columns. */
const COLUMNS = 5;
/** Each tile's width, measured from the grid (the fixed token until it's measured). */
const TileWidth = createContext<number>(sizes.participantTile);
const useTileStyle = () => ({ width: useContext(TileWidth) });

type Props = {
  people: Person[];
  /** Shown as "You" instead of their name. */
  meId?: string;
  /** Comes first in the row (e.g. the box of people you invited). */
  leading?: ReactNode;
  /** More people than shown: ends the row with a "+N · See all" tile. */
  more?: { count: number; onPress: () => void };
  /** Tap a face (e.g. open their profile). */
  onPressPerson?: (id: string) => void;
};

/** Everyone going, spread out: 5 to a row, equally spaced, a face with the first name underneath. */
export function ParticipantGrid({ people, meId, leading, more, onPressPerson }: Props) {
  const [tile, setTile] = useState<number>(sizes.participantTile);
  // Leaves room for the invited box's border so a full row never wraps early.
  const measure = (width: number) => setTile(Math.floor((width - 2 * borders.hairline) / COLUMNS));
  return (
    <TileWidth.Provider value={tile}>
    <View style={styles.grid} onLayout={(e) => measure(e.nativeEvent.layout.width)}>
      {leading}
      {people.map((p) => (
        <PersonTile
          key={p.id}
          person={p}
          label={p.id === meId ? 'You' : undefined}
          onPress={onPressPerson ? () => onPressPerson(p.id) : undefined}
        />
      ))}
      {more && more.count > 0 && (
        <MoreTile count={more.count} onPress={more.onPress} />
      )}
    </View>
    </TileWidth.Provider>
  );
}

function MoreTile({ count, onPress }: { count: number; onPress: () => void }) {
  const width = useTileStyle();
  return (
        <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`See all, ${count} more`} style={[styles.tile, width]}>
          <View style={styles.moreFace}>
            <Text variant="label" tone="accent">{`+${count}`}</Text>
          </View>
          <Text variant="small" tone="accent" align="center" numberOfLines={1}>See all</Text>
        </Pressable>
  );
}

/** A face-sized button with a caption, e.g. the "Invite" tile. */
export function ActionTile({ button, label }: { button: ReactNode; label: string }) {
  const width = useTileStyle();
  return (
    <View style={[styles.tile, width]}>
      <View style={styles.faceSlot}>{button}</View>
      <Text variant="small" tone="accent" align="center" numberOfLines={1}>{label}</Text>
    </View>
  );
}

/**
 * The people you invited, grouped in a box together with the Invite button (when
 * given). With nobody invited yet it's just the button, no box. The box lines up
 * with the rest of the row: faces and names sit at the same height.
 */
export function InvitedBox({
  people,
  inviteButton,
  onPressPerson,
}: {
  people: (Person & { dimmed?: boolean })[];
  inviteButton?: ReactNode;
  onPressPerson?: (id: string) => void;
}) {
  const tile = useContext(TileWidth);
  if (!people.length) return inviteButton ? <>{inviteButton}</> : null;
  // Exactly as wide as the tiles inside it, so the faces stay in the grid's columns.
  const tiles = people.length + (inviteButton ? 1 : 0);
  return (
    <View style={[styles.box, { width: Math.min(tiles, COLUMNS) * tile + 2 * borders.hairline }]}>
      {inviteButton}
      {people.map((p) => (
        <PersonTile
          key={p.id}
          person={p}
          dimmed={p.dimmed}
          onPress={onPressPerson ? () => onPressPerson(p.id) : undefined}
        />
      ))}
    </View>
  );
}

function PersonTile({
  person,
  label,
  dimmed,
  onPress,
}: {
  person: Person;
  label?: string;
  dimmed?: boolean;
  onPress?: () => void;
}) {
  const width = useTileStyle();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={person.name}
      style={[styles.tile, width, dimmed && styles.dimmed]}
    >
      <Avatar name={person.name} uri={person.avatarUrl} size="smd" />
      <Text variant="small" tone="strong" align="center" numberOfLines={1}>
        {label ?? person.name.split(' ')[0]}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // No column gap: each tile is a fifth of the row, so the spacing is equal.
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing.md },
  tile: { alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.xxs },
  // Same height as a face, so the captions line up.
  faceSlot: { height: sizes.avatar.smd, justifyContent: 'center' },
  dimmed: { opacity: opacity.dimmed },
  moreFace: {
    width: sizes.avatar.smd,
    height: sizes.avatar.smd,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accentSoft,
  },
  // Vertical padding is cancelled by negative margin so the faces stay level with the row.
  box: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: spacing.md,
    paddingVertical: spacing.xs,
    marginVertical: -spacing.xs,
    borderRadius: radii.md,
    borderWidth: borders.hairline,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
});
