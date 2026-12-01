import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { useAuth } from '@/lib/auth';
import { formatWhen } from '@/lib/format';
import {
  follow,
  followersHref,
  followersLabel,
  loadProfile,
  loadProfileEvents,
  profileHref,
  unfollow,
  type Profile,
  type ProfileEvent,
} from '@/lib/profiles';
import { spacing } from '@/theme/tokens';
import { Avatar } from '../Avatar';
import { Button } from '../Button';
import { CoverGrid } from '../CoverGrid';
import { EventTile } from '../EventTile';
import { FaceRow } from '../FaceRow';
import { Icon } from '../Icon';
import { IconButton } from '../IconButton';
import { ProfileSkeleton } from '../Skeletons';
import { StatBlock } from '../StatBlock';
import { Tabs } from '../Tabs';
import { Text } from '../Text';

type Props = {
  userId: string;
  /** Show ‹ back (a pushed profile); the You tab has nowhere to go back to. */
  showBack?: boolean;
  /** ··· on your own profile (Settings). */
  onOwnMore?: () => void;
  /** Edit on your own profile. */
  onEdit?: () => void;
  /** ··· on someone else's profile (block / report). */
  onOtherMore?: (profile: Profile) => void;
};

type Tab = 'upcoming' | 'past';

/**
 * A profile (designs 3b org / 3c personal — one layout for both): photo, name, bio,
 * Events held + Followers/Friends, Follow or Edit, "Followed by N friends", then
 * Upcoming (event tiles) and Archive (cover grid). Only events you can see appear.
 */
export function ProfileView({ userId, showBack = false, onOwnMore, onEdit, onOtherMore }: Props) {
  const { session, showNotice } = useAuth();
  const myId = session?.user.id;

  const [profile, setProfile] = useState<Profile | null | undefined>(undefined);
  const [upcoming, setUpcoming] = useState<ProfileEvent[] | null>(null);
  const [past, setPast] = useState<ProfileEvent[] | null>(null);
  const [tab, setTab] = useState<Tab>('upcoming');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  useFocusEffect(
    useCallback(() => {
      loadProfile(userId)
        .then(setProfile)
        .catch((e) => setError(e instanceof Error ? e.message : 'Could not load this profile.'));
      loadProfileEvents(userId, 'upcoming').then(setUpcoming).catch(() => setUpcoming([]));
      loadProfileEvents(userId, 'past').then(setPast).catch(() => setPast([]));
    }, [userId]),
  );

  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const openEvent = (id: string) => router.push({ pathname: '/events/[id]', params: { id } });

  const toggleFollow = async () => {
    if (!profile || !myId) return;
    const following = profile.is_following;
    setBusy(true);
    // Show the change straight away; undo it if the save fails.
    setProfile({ ...profile, is_following: !following, followers_count: profile.followers_count + (following ? -1 : 1) });
    try {
      if (following) await unfollow(myId, profile.id);
      else await follow(myId, profile.id);
    } catch (e) {
      setProfile(profile);
      showNotice(e instanceof Error ? e.message : 'Could not update.');
    } finally {
      setBusy(false);
    }
  };

  const header = (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
      {showBack ? (
        <IconButton
          icon={<Icon name={{ ios: 'chevron.left', android: 'chevron_left' }} size="lg" />}
          onPress={back}
          accessibilityLabel="Back"
          variant="ghost"
        />
      ) : (
        <View />
      )}
      {profile && (profile.is_me ? onOwnMore : onOtherMore) && (
        <IconButton
          icon={<Text variant="heading">···</Text>}
          onPress={() => (profile.is_me ? onOwnMore?.() : onOtherMore?.(profile))}
          accessibilityLabel={profile.is_me ? 'Settings' : 'More options'}
          variant="ghost"
        />
      )}
    </View>
  );

  if (profile === undefined || profile === null) {
    return (
      <>
        {header}
        {error ? (
          <Text variant="body" tone="danger">{error}</Text>
        ) : profile === null ? (
          <Text variant="body" tone="muted">This profile isn't available.</Text>
        ) : (
          <ProfileSkeleton />
        )}
      </>
    );
  }

  const held = profile.upcoming_count + profile.past_count;

  return (
    <>
      {header}

      <View style={{ alignItems: 'center', gap: spacing.sm }}>
        <Avatar name={profile.name} uri={profile.avatar_url} size="xxl" />
        <View style={{ alignItems: 'center', gap: spacing.xxs, marginTop: spacing.md }}>
          <Text variant="title" align="center">{profile.name}</Text>
          {!!profile.username && <Text variant="small" tone="muted">@{profile.username}</Text>}
        </View>
        {!!profile.bio && <Text variant="body" tone="muted" align="center">{profile.bio}</Text>}
      </View>

      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <StatBlock value={held} label="Events held" />
        <StatBlock
          value={profile.followers_count}
          label={followersLabel(profile)}
          onPress={profile.followers_count ? () => router.push(followersHref(profile.id)) : undefined}
        />
      </View>

      {profile.is_me ? (
        <Button label="Edit profile" variant="secondary" onPress={onEdit ?? (() => {})} fullWidth />
      ) : (
        <Button
          label={profile.is_following ? 'Following' : 'Follow'}
          variant={profile.is_following ? 'secondary' : 'primary'}
          onPress={toggleFollow}
          disabled={busy}
          fullWidth
        />
      )}

      {!profile.is_me && profile.mutual_count > 0 && (
        <View style={{ gap: spacing.xs }}>
          <Text variant="eyebrow">{`Followed by ${profile.mutual_count} ${profile.mutual_count === 1 ? 'friend' : 'friends'}`}</Text>
          <FaceRow
            people={profile.mutuals.map((m) => ({ id: m.id, name: m.name, avatarUrl: m.avatar_url }))}
            total={profile.mutual_count}
            onPressPerson={(id) => router.push(profileHref(id))}
            onSeeAll={() => router.push(followersHref(profile.id))}
          />
        </View>
      )}

      <Tabs
        tabs={[
          { key: 'upcoming', label: `Upcoming · ${profile.upcoming_count}` },
          { key: 'past', label: `Archive · ${profile.past_count}` },
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === 'upcoming' &&
        (upcoming === null ? (
          <ProfileSkeleton />
        ) : upcoming.length === 0 ? (
          <Text variant="body" tone="muted">{profile.is_me ? "You've no upcoming events. Tap + to host one." : 'No upcoming events.'}</Text>
        ) : (
          <View style={{ gap: spacing.md }}>
            {upcoming.map((e) => (
              <EventTile
                key={e.id}
                title={e.title}
                when={formatWhen(e.date_time)}
                where={e.location}
                coverUrl={e.cover_image}
                onPress={() => openEvent(e.id)}
              />
            ))}
          </View>
        ))}

      {tab === 'past' &&
        (past === null ? null : past.length === 0 ? (
          <Text variant="body" tone="muted">No past events yet.</Text>
        ) : (
          <CoverGrid
            items={past.map((e) => ({ id: e.id, title: e.title, coverUrl: e.cover_image }))}
            onPress={openEvent}
          />
        ))}
    </>
  );
}
