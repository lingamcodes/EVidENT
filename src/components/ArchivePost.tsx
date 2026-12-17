import { useRef, useState, type ComponentRef } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { layout, opacity, spacing } from '@/theme/tokens';
import { AvatarStack } from './AvatarStack';
import { CoverImage } from './CoverImage';
import { DropdownMenu, type MenuAnchor, type MenuItem } from './DropdownMenu';
import { IconButton } from './IconButton';
import { Tag } from './Tag';
import { Text } from './Text';

type Person = { id: string; name: string; avatarUrl?: string | null };

type Props = {
  title: string;
  /** Under the title, e.g. "Tue 25 Nov 2026". */
  date: string;
  where?: string | null;
  coverUrl?: string | null;
  /** More photos: swipe sideways through them after the cover. */
  album?: string[];
  /** Faces of people who went (overlapping), and how many went in all. */
  went?: Person[];
  wentCount?: number;
  onPress: () => void;
  /** The profile's owner hosted it: a "Host" tag beside the title. */
  hosted?: boolean;
  /** Hidden from others (shown to the owner with a tag). */
  hidden?: boolean;
  /** ··· beside the title opens these (e.g. Edit memory on your own posts). */
  menuItems?: MenuItem[];
};

/**
 * A past event as an Instagram-style post (opened from a profile's Archive grid):
 * title (with a Host tag if they hosted it) and "date · place" under it (and ··· on your own), an edge-to-edge square
 * photo carousel with page dots, then the faces of who went. Tapping the text opens
 * the event; the photos only swipe. Sits inside a screen gutter.
 */
export function ArchivePost({ title, date, where, coverUrl, album, went = [], wentCount = 0, onPress, hosted, hidden, menuItems }: Props) {
  const moreRef = useRef<ComponentRef<typeof View>>(null);
  const [anchor, setAnchor] = useState<MenuAnchor | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const openMenu = () =>
    moreRef.current?.measureInWindow((x, y, width, height) => {
      setAnchor({ x, y, width, height });
      setMenuOpen(true);
    });
  const meta = [date, where].filter(Boolean).join(' · ');

  return (
    <View style={styles.post}>
      <View style={styles.row}>
        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={[title, hosted && 'Host', meta].filter(Boolean).join('. ')}
          style={({ pressed }) => [styles.titleBlock, pressed && styles.pressed]}
        >
          <View style={styles.titleLine}>
            <View style={styles.titleText}>
              <Text variant="heading" numberOfLines={2}>{title}</Text>
            </View>
            {hosted && <Tag label="Host" variant="accent" />}
          </View>
          <Text variant="small" tone="muted" numberOfLines={1}>{meta}</Text>
          {hidden && (
            <View style={styles.tag}>
              <Tag label="Hidden from others" />
            </View>
          )}
        </Pressable>
        {!!menuItems?.length && (
          <View ref={moreRef} collapsable={false}>
            <IconButton
              icon={<Text variant="heading">···</Text>}
              onPress={openMenu}
              accessibilityLabel="More options"
              variant="ghost"
            />
          </View>
        )}
      </View>
      {!!menuItems?.length && (
        <DropdownMenu visible={menuOpen} onClose={() => setMenuOpen(false)} anchor={anchor} align="right" items={menuItems} />
      )}
      <View style={styles.bleed}>
        <CoverImage uri={coverUrl ?? null} album={album} rounded={false} dots title={title} accessibilityLabel={title} />
      </View>
      {wentCount > 0 && (
        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={`${wentCount} went`}
          style={({ pressed }) => pressed && styles.pressed}
        >
          <AvatarStack people={went} max={5} size="xs" label={`${wentCount} went`} />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  post: { gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  titleBlock: { flex: 1, gap: spacing.xxs },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  titleText: { flexShrink: 1 },
  tag: { alignSelf: 'flex-start', marginTop: spacing.xxs },
  pressed: { opacity: opacity.pressed },
  bleed: { marginHorizontal: -layout.screenGutter },
});
