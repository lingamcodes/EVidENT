import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { borders, colors, opacity, radii, sizes, spacing } from '@/theme/tokens';
import { Avatar } from './Avatar';
import { Text } from './Text';

type Person = { id: string; name: string; avatarUrl?: string | null };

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

/** Everyone going, spread out: a face with the first name underneath. */
export function ParticipantGrid({ people, meId, leading, more, onPressPerson }: Props) {
  return (
    <View style={styles.grid}>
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
        <Pressable onPress={more.onPress} accessibilityRole="button" accessibilityLabel={`See all, ${more.count} more`} style={styles.tile}>
          <View style={styles.moreFace}>
            <Text variant="label" tone="accent">{`+${more.count}`}</Text>
          </View>
          <Text variant="small" tone="accent" align="center" numberOfLines={1}>See all</Text>
        </Pressable>
      )}
    </View>
  );
}

/** A face-sized button with a caption, e.g. the "Invite" tile. */
export function ActionTile({ button, label }: { button: ReactNode; label: string }) {
  return (
    <View style={styles.tile}>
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
  if (!people.length) return inviteButton ? <>{inviteButton}</> : null;
  return (
    <View style={styles.box}>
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
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={person.name}
      style={[styles.tile, dimmed && styles.dimmed]}
    >
      <Avatar name={person.name} uri={person.avatarUrl} size="md" />
      <Text variant="small" tone="strong" align="center" numberOfLines={1}>
        {label ?? person.name.split(' ')[0]}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.sm, rowGap: spacing.md },
  tile: { width: sizes.participantTile, alignItems: 'center', gap: spacing.xs },
  // Same height as a face, so the captions line up.
  faceSlot: { height: sizes.avatar.md, justifyContent: 'center' },
  dimmed: { opacity: opacity.dimmed },
  moreFace: {
    width: sizes.avatar.md,
    height: sizes.avatar.md,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accentSoft,
  },
  // Vertical padding is cancelled by negative margin so the faces stay level with the row.
  box: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: spacing.sm,
    rowGap: spacing.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    marginVertical: -spacing.xs,
    borderRadius: radii.md,
    borderWidth: borders.hairline,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
});
