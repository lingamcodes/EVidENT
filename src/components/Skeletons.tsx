import { StyleSheet, View } from 'react-native';

import { borders, colors, radii, sizes, spacing } from '@/theme/tokens';
import { Bone, Skeleton } from './Skeleton';

/* Loading placeholders shaped like the real components, so nothing jumps when
 * the data arrives. Each is one Skeleton group (one pulse animation). */

/** Two event cards side by side (Home carousels). */
export function EventCarouselSkeleton({ cardWidth = sizes.eventCard.width }: { cardWidth?: number }) {
  return (
    <Skeleton label="Loading events" style={styles.carousel}>
      {[0, 1].map((i) => (
        <View key={i} style={[styles.card, { width: cardWidth }]}>
          <Bone width={cardWidth} height={cardWidth} radius="none" />
          <View style={styles.cardBody}>
            <Bone shape="text" width="75%" />
            <Bone shape="text" width="50%" />
          </View>
        </View>
      ))}
    </Skeleton>
  );
}

/** A few Friends activity rows. */
export function ActivityListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <Skeleton label="Loading activity" style={styles.list}>
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={styles.row}>
          <Bone width={sizes.thumb} height={sizes.thumb} radius="thumb" />
          <View style={styles.lines}>
            <Bone shape="text" width={i % 2 ? '70%' : '85%'} />
            <Bone shape="text" width="30%" />
          </View>
        </View>
      ))}
    </Skeleton>
  );
}

/** One invite card: square cover, When / Where, Accept · Decline. */
export function InviteCardSkeleton() {
  return (
    <Skeleton label="Loading invites">
      <View style={styles.card}>
        <Bone aspectRatio={1} radius="none" />
        <View style={styles.details}>
          <View style={styles.lines}>
            <Bone shape="text" width="40%" />
            <Bone shape="text" width="80%" />
          </View>
          <View style={styles.lines}>
            <Bone shape="text" width="40%" />
            <Bone shape="text" width="70%" />
          </View>
        </View>
        <View style={styles.actions}>
          <Bone shape="text" width="25%" />
          <Bone shape="text" width="25%" />
        </View>
      </View>
    </Skeleton>
  );
}

/** People with avatars (friend pickers, guest lists). */
export function PersonListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <Skeleton label="Loading people" style={styles.list}>
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={styles.row}>
          <Bone shape="circle" height={sizes.avatar.md} />
          <View style={styles.lines}>
            <Bone shape="text" width={i % 2 ? '45%' : '60%'} />
            <Bone shape="text" width="30%" />
          </View>
        </View>
      ))}
    </Skeleton>
  );
}

/** The event page: title, host, cover, When, Where. */
export function EventPageSkeleton() {
  return (
    <Skeleton label="Loading event" style={styles.page}>
      <View style={styles.centre}>
        <Bone shape="title" width="70%" />
        <Bone shape="title" width="45%" />
        <View style={styles.hostRow}>
          <Bone shape="circle" height={sizes.avatar.smd} />
          <Bone shape="text" width={120} />
        </View>
      </View>
      <Bone aspectRatio={1} radius="lg" />
      {[0, 1].map((i) => (
        <View key={i} style={styles.lines}>
          <Bone shape="text" width="15%" />
          <Bone shape="title" width="60%" />
          <Bone shape="text" width="40%" />
        </View>
      ))}
    </Skeleton>
  );
}

/** A profile: big photo, name, bio, two counts, the main button, event tiles. */
export function ProfileSkeleton() {
  return (
    <Skeleton label="Loading profile" style={styles.page}>
      <View style={styles.centre}>
        <Bone shape="circle" height={sizes.avatar.xxl} />
        <Bone shape="title" width="55%" />
        <Bone shape="text" width="75%" />
        <View style={styles.statsRow}>
          <Bone shape="title" width={sizes.skeletonStat} />
          <Bone shape="title" width={sizes.skeletonStat} />
        </View>
      </View>
      <Bone height={sizes.skeletonField} radius="pill" />
      <View style={styles.card}>
        <Bone aspectRatio={1} radius="none" />
        <View style={styles.details}>
          <View style={styles.lines}>
            <Bone shape="text" width="40%" />
            <Bone shape="text" width="80%" />
          </View>
        </View>
      </View>
    </Skeleton>
  );
}

/** A form: heading, then labelled fields. */
export function FormSkeleton({ fields = 4 }: { fields?: number }) {
  return (
    <Skeleton label="Loading" style={styles.page}>
      <Bone shape="title" width="55%" />
      {Array.from({ length: fields }, (_, i) => (
        <View key={i} style={styles.lines}>
          <Bone shape="text" width="25%" />
          <Bone height={sizes.skeletonField} radius="md" />
        </View>
      ))}
    </Skeleton>
  );
}

/** Responses: heading, then question cards with tally bars. */
export function ResponsesSkeleton() {
  return (
    <Skeleton label="Loading responses" style={styles.page}>
      <Bone shape="text" width="50%" />
      {[0, 1].map((i) => (
        <View key={i} style={[styles.card, styles.questionCard]}>
          <Bone shape="title" width="65%" />
          {[0, 1, 2].map((j) => (
            <View key={j} style={styles.lines}>
              <Bone shape="text" width={j === 1 ? '35%' : '50%'} />
              <Bone height={sizes.tallyBar} radius="pill" />
            </View>
          ))}
        </View>
      ))}
    </Skeleton>
  );
}

const styles = StyleSheet.create({
  carousel: { flexDirection: 'row', gap: spacing.md, overflow: 'hidden', paddingVertical: spacing.lg },
  card: {
    borderRadius: radii.lg,
    overflow: 'hidden',
    backgroundColor: colors.group,
    borderWidth: borders.hairline,
    borderColor: colors.border,
  },
  cardBody: { gap: spacing.xs, paddingTop: spacing.sm, paddingBottom: spacing.md - 2, paddingHorizontal: spacing.md },
  list: { gap: spacing.md, paddingTop: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  lines: { flex: 1, gap: spacing.xs },
  details: { flexDirection: 'row', gap: spacing.lg, paddingVertical: spacing.md, paddingHorizontal: spacing.md + 2 },
  actions: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingVertical: spacing.md + 1,
    borderTopWidth: borders.hairline,
    borderTopColor: colors.border,
  },
  page: { gap: spacing.xl },
  centre: { alignItems: 'center', gap: spacing.sm },
  hostRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.xs },
  questionCard: { gap: spacing.md, padding: spacing.lg },
  statsRow: { flexDirection: 'row', justifyContent: 'space-around', alignSelf: 'stretch', marginTop: spacing.md },
});
