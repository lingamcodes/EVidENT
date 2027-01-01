import { router, useFocusEffect, type Href } from 'expo-router';
import { useCallback, useRef, useState, type ComponentRef } from 'react';
import { Linking, View } from 'react-native';

import { useAuth } from '@/lib/auth';
import { formatWhen } from '@/lib/format';
import {
  follow,
  followersHref,
  followersLabel,
  loadProfile,
  loadProfileEvents,
  PROFILE_EVENTS_PAGE,
  profileHref,
  relationButton,
  respondToRequest,
  unfollow,
  type Profile,
  type ProfileEvent,
} from '@/lib/profiles';
import { blockUser, reportHref, unblockUser } from '@/lib/safety';
import { instagramUrl } from '@/lib/socials';
import { layout, spacing } from '@/theme/tokens';
import { Avatar } from '../Avatar';
import { Button } from '../Button';
import { CoverGrid } from '../CoverGrid';
import { Dialog } from '../Dialog';
import { DropdownMenu, type MenuAnchor } from '../DropdownMenu';
import { EventTile } from '../EventTile';
import { FaceRow } from '../FaceRow';
import { Icon } from '../Icon';
import { IconButton } from '../IconButton';
import { useOnScrollEnd } from '../Screen';
import { ProfileSkeleton } from '../Skeletons';
import { StatBlock } from '../StatBlock';
import { Tabs } from '../Tabs';
import { Chevron } from '../Chevron';
import { Text } from '../Text';

type Props = {
  userId: string;
  /** Show ‹ back (a pushed profile); the You tab has nowhere to go back to. */
  showBack?: boolean;
  /** ⚙ beside the photo on your own profile (default: /settings). */
  onSettings?: () => void;
  /** Edit on your own profile (default: Edit profile). */
  onEdit?: () => void;
};

type Tab = 'upcoming' | 'past';

/**
 * A profile (designs 3b org / 3c personal — one layout for both): photo, name, bio,
 * Events attended + Followers/Friends, Add friend / Follow (or Edit profile; ⚙ Settings beside the photo), mutual
 * friends, then Upcoming (event tiles) and Archive (a cover grid; tapping one opens the
 * posts at /profile/[id]/archive): events they host or go to. Private profiles show others
 * only the friends and events they share.
 */
export function ProfileView({
  userId,
  showBack = false,
  onSettings = () => router.push('/settings' as Href),
  onEdit = () => router.push('/settings/profile' as Href),
}: Props) {
  const { session, showNotice, profile: myProfile } = useAuth();
  const myId = session?.user.id;

  const [profile, setProfile] = useState<Profile | null | undefined>(undefined);
  const [upcoming, setUpcoming] = useState<ProfileEvent[] | null>(null);
  const [past, setPast] = useState<ProfileEvent[] | null>(null);
  // Archive loads a page at a time as you scroll; done = no more pages.
  const [pastDone, setPastDone] = useState(false);
  const loadingMore = useRef(false);
  const loadPast = useCallback(
    () =>
      loadProfileEvents(userId, 'past')
        .then((page) => {
          setPast(page);
          setPastDone(page.length < PROFILE_EVENTS_PAGE);
        })
        .catch(() => setPast((p) => p ?? [])),
    [userId],
  );
  const [tab, setTab] = useState<Tab>('upcoming');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  // ··· on someone else's profile: Report / Block.
  const moreRef = useRef<ComponentRef<typeof View>>(null);
  const [menuAnchor, setMenuAnchor] = useState<MenuAnchor | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmBlock, setConfirmBlock] = useState(false);
  // Removing a friend or cancelling a request asks first.
  const [confirmUnfriend, setConfirmUnfriend] = useState<'remove' | 'cancel' | null>(null);

  const reload = useCallback(() => {
    loadProfile(userId)
      .then(setProfile)
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load this profile.'));
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      loadProfile(userId)
        .then(setProfile)
        .catch((e) => setError(e instanceof Error ? e.message : 'Could not load this profile.'));
      loadProfileEvents(userId, 'upcoming', 100).then(setUpcoming).catch(() => setUpcoming([]));
      loadPast();
    }, [userId, loadPast]),
  );

  // Scrolled near the bottom of the Archive: fetch the next page.
  useOnScrollEnd(() => {
    if (tab !== 'past' || !past || pastDone || loadingMore.current) return;
    loadingMore.current = true;
    loadProfileEvents(userId, 'past', PROFILE_EVENTS_PAGE, past.length)
      .then((page) => {
        setPast((p) => [...(p ?? []), ...page.filter((e) => !p?.some((x) => x.id === e.id))]);
        setPastDone(page.length < PROFILE_EVENTS_PAGE);
      })
      .catch(() => {})
      .finally(() => {
        loadingMore.current = false;
      });
  });

  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const openEvent = (id: string) => router.push({ pathname: '/events/[id]', params: { id } });

  /** Follow / friend request / accept / decline / unfollow, then refresh counts and events. */
  const act = async (change: () => Promise<unknown>, notice?: string) => {
    setConfirmUnfriend(null);
    setBusy(true);
    try {
      await change();
      if (notice) showNotice(notice);
      reload();
      loadProfileEvents(userId, 'upcoming', 100).then(setUpcoming).catch(() => {});
      loadPast();
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'Could not update.');
    } finally {
      setBusy(false);
    }
  };

  const pressRelation = () => {
    if (!profile) return;
    switch (profile.relation) {
      case 'friends':
        return setConfirmUnfriend('remove');
      case 'requested':
        return setConfirmUnfriend('cancel');
      case 'following':
        return act(() => unfollow(profile.id));
      default:
        return act(
          () => follow(profile.id),
          profile.account_type === 'individual' ? 'Friend request sent.' : profile.is_private ? 'Follow request sent.' : undefined,
        );
    }
  };

  const openMenu = () =>
    moreRef.current?.measureInWindow((x, y, width, height) => {
      setMenuAnchor({ x, y, width, height });
      setMenuOpen(true);
    });

  const block = async () => {
    if (!profile || !myId) return;
    setConfirmBlock(false);
    try {
      await blockUser(myId, profile.id);
      showNotice(`Blocked ${profile.name}.`);
      reload();
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'Could not block.');
    }
  };

  const unblock = async () => {
    if (!profile || !myId) return;
    setBusy(true);
    try {
      await unblockUser(myId, profile.id);
      showNotice(`Unblocked ${profile.name}.`);
      reload();
      loadProfileEvents(userId, 'upcoming', 100).then(setUpcoming).catch(() => {});
      loadPast();
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'Could not unblock.');
    } finally {
      setBusy(false);
    }
  };

  // Top bar: ‹ back (pushed profiles) and ··· (someone else). On your own profile
  // ⚙ Settings sits in the photo row instead, so the You tab has no top bar.
  const header = (showBack || (profile && !profile.is_me)) && (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
      {showBack ? (
        <IconButton
          icon={<Chevron direction="left" />}
          onPress={back}
          accessibilityLabel="Back"
          variant="ghost"
        />
      ) : (
        <View />
      )}
      {profile && !profile.is_me && (
        <View ref={moreRef} collapsable={false}>
          <IconButton
            icon={<Text variant="heading">···</Text>}
            onPress={openMenu}
            accessibilityLabel="More options"
            variant="ghost"
          />
        </View>
      )}
      {profile && !profile.is_me && (
        <>
          <DropdownMenu
            visible={menuOpen}
            onClose={() => setMenuOpen(false)}
            anchor={menuAnchor}
            align="right"
            items={[
              { label: `Report ${profile.name.split(' ')[0]}`, onPress: () => router.push(reportHref({ userId: profile.id, name: profile.name })) },
              profile.blocked_by_me
                ? { label: 'Unblock', onPress: unblock }
                : { label: 'Block', onPress: () => setConfirmBlock(true), tone: 'danger' },
              { label: 'Cancel', onPress: () => {} },
            ]}
          />
          <Dialog
            visible={confirmBlock}
            onClose={() => setConfirmBlock(false)}
            title={`Block ${profile.name}?`}
            message="You won't see each other's profiles, events or activity, and you'll stop being friends or following each other. They'll be removed from your events. They aren't told."
            actions={
              <>
                <Button label="Cancel" variant="secondary" size="sm" onPress={() => setConfirmBlock(false)} />
                <Button label="Block" variant="danger" size="sm" onPress={block} />
              </>
            }
          />
        </>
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

  const first = profile.name.split(' ')[0];
  // A private profile you're not a friend / accepted follower of: only what you share.
  const limited = !profile.sees_all;

  if (profile.blocked_by_me) {
    return (
      <>
        {header}
        <View style={{ alignItems: 'center', gap: spacing.md }}>
          <Avatar name={profile.name} uri={profile.avatar_url} size="xxl" />
          <Text variant="title" align="center">{profile.name}</Text>
          <Text variant="body" tone="muted" align="center">
            {`You've blocked ${profile.name.split(' ')[0]}. You won't see each other's profiles, events or activity.`}
          </Text>
        </View>
        <Button label="Unblock" variant="secondary" onPress={unblock} disabled={busy} fullWidth />
      </>
    );
  }

  return (
    <>
      {header}

      <View style={{ gap: spacing.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <Avatar name={profile.name} uri={profile.avatar_url} size="xl" />
          <View style={{ flex: 1, gap: spacing.xxs }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
              <Text variant="title">{profile.name}</Text>
              {profile.verified && (
                <View accessible accessibilityLabel="Verified organisation">
                  <Icon name={{ ios: 'checkmark.seal.fill', android: 'verified' }} size="md" tone="accent" />
                </View>
              )}
            </View>
            {!!profile.username && <Text variant="small" tone="muted">@{profile.username}</Text>}
            {(profile.instagram || profile.linkedin) && (
              <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs }}>
                {!!profile.instagram && (
                  <IconButton
                    icon={<Icon brand="instagram" />}
                    onPress={() => Linking.openURL(instagramUrl(profile.instagram!))}
                    accessibilityLabel={`Instagram: @${profile.instagram}`}
                    variant="bordered"
                    size="sm"
                  />
                )}
                {!!profile.linkedin && (
                  <IconButton
                    icon={<Icon brand="linkedin" />}
                    onPress={() => Linking.openURL(profile.linkedin!)}
                    accessibilityLabel="LinkedIn"
                    variant="bordered"
                    size="sm"
                  />
                )}
              </View>
            )}
          </View>
          {profile.is_me && (
            <View style={{ alignSelf: 'flex-start' }}>
              <IconButton
                icon={<Icon name={{ ios: 'gearshape', android: 'settings' }} size="lg" />}
                onPress={onSettings}
                accessibilityLabel="Settings"
                variant="ghost"
              />
            </View>
          )}
        </View>
        {!!profile.bio && <Text variant="body" tone="muted">{profile.bio}</Text>}
        {profile.is_private && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
            <Icon name={{ ios: 'lock.fill', android: 'lock' }} size="sm" />
            <Text variant="small" tone="muted">
              {limited ? 'Private · showing only what you share' : 'Private profile'}
            </Text>
          </View>
        )}
      </View>

      <View style={{ flexDirection: 'row', gap: spacing.lg }}>
        <StatBlock
          value={profile.attended_count}
          label="Events attended"
          // Opens the Archive tab below (the events they went to).
          onPress={profile.attended_count ? () => setTab('past') : undefined}
        />
        <StatBlock
          value={profile.followers_count}
          label={followersLabel(profile)}
          onPress={profile.followers_count ? () => router.push(followersHref(profile.id)) : undefined}
        />
      </View>

      {profile.is_me ? (
        <Button label="Edit profile" variant="secondary" onPress={onEdit} fullWidth />
      ) : profile.relation === 'incoming' ? (
        <View style={{ gap: spacing.xs }}>
          <Text variant="small" tone="muted" align="center">
            {myProfile?.account_type === 'org' ? `${first} wants to follow you` : `${first} wants to be friends`}
          </Text>
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <View style={{ flex: 1 }}>
              <Button label="Accept" onPress={() => act(() => respondToRequest(profile.id, true))} disabled={busy} fullWidth />
            </View>
            <View style={{ flex: 1 }}>
              <Button
                label="Decline"
                variant="secondary"
                onPress={() => act(() => respondToRequest(profile.id, false))}
                disabled={busy}
                fullWidth
              />
            </View>
          </View>
        </View>
      ) : (
        <Button {...relationButton(profile.relation, profile.account_type)} onPress={pressRelation} disabled={busy} fullWidth />
      )}
      <Dialog
        visible={confirmUnfriend !== null}
        onClose={() => setConfirmUnfriend(null)}
        title={
          confirmUnfriend === 'remove'
            ? `Remove ${first} as a friend?`
            : profile.account_type === 'org'
              ? 'Cancel your follow request?'
              : 'Cancel your friend request?'
        }
        message={
          confirmUnfriend === 'remove'
            ? "You'll stop seeing each other's activity. They aren't told."
            : `${first} won't see your request any more.`
        }
        actions={
          <>
            <Button label="Keep" variant="secondary" size="sm" onPress={() => setConfirmUnfriend(null)} />
            <Button
              label={confirmUnfriend === 'remove' ? 'Remove' : 'Cancel request'}
              variant="danger"
              size="sm"
              onPress={() => act(() => unfollow(profile.id))}
            />
          </>
        }
      />

      {!profile.is_me && profile.mutual_count > 0 && (
        <View style={{ gap: spacing.xs }}>
          <Text variant="eyebrow">
            {profile.account_type === 'org'
              ? `Followed by ${profile.mutual_count} ${profile.mutual_count === 1 ? 'friend' : 'friends'}`
              : `${profile.mutual_count} mutual ${profile.mutual_count === 1 ? 'friend' : 'friends'}`}
          </Text>
          <FaceRow
            people={profile.mutuals.map((m) => ({ id: m.id, name: m.name, avatarUrl: m.avatar_url }))}
            total={profile.mutual_count}
            onPressPerson={(id) => router.push(profileHref(id))}
            onSeeAll={() => router.push(followersHref(profile.id))}
          />
        </View>
      )}

      {/* Tabs and the Archive grid run the full phone width. */}
      <View style={{ marginHorizontal: -layout.screenGutter }}>
        <Tabs
          tabs={[
            { key: 'upcoming', label: 'Upcoming' },
            { key: 'past', label: 'Archive' },
          ]}
          value={tab}
          onChange={setTab}
        />
      </View>

      {tab === 'upcoming' &&
        (upcoming === null ? (
          <ProfileSkeleton />
        ) : upcoming.length === 0 ? (
          <Text variant="body" tone="muted">
            {profile.is_me
              ? "You've no upcoming events. Tap + to host one."
              : limited
                ? 'No upcoming events you share.'
                : 'No upcoming events.'}
          </Text>
        ) : (
          <View style={{ gap: spacing.md }}>
            {upcoming.map((e) => (
              <EventTile
                key={e.id}
                title={e.title}
                when={formatWhen(e.date_time)}
                where={e.location}
                coverUrl={e.cover_image}
                host={e.host ? { id: e.host.id, name: e.host.id === myId ? 'you' : e.host.name, avatarUrl: e.host.avatar_url } : undefined}
                // The host is already shown as "By …", so not again among who's going.
                going={e.went?.faces
                  .filter((p) => p.id !== e.host?.id)
                  .map((p) => ({ id: p.id, name: p.name, avatarUrl: p.avatar_url }))}
                goingCount={e.went ? e.went.count - 1 : 0}
                onPress={() => openEvent(e.id)}
              />
            ))}
          </View>
        ))}

      {tab === 'past' &&
        (past === null ? (
          <ProfileSkeleton />
        ) : past.length === 0 ? (
          <Text variant="body" tone="muted">
            {limited ? 'No past events you share.' : 'No past events yet.'}
          </Text>
        ) : (
          // Flush against the tabs' underline (cancels the screen's gap), edge to edge.
          <View style={{ marginTop: -spacing.xl, marginHorizontal: -layout.screenGutter }}>
            <CoverGrid
              items={past.map((e) => ({ id: e.id, title: e.title, coverUrl: e.cover_image }))}
              onPress={(eventId) =>
                router.push({ pathname: '/profile/[id]/archive', params: { id: profile.id, event: eventId } })
              }
            />
          </View>
        ))}
    </>
  );
}
