import { router, useFocusEffect, type Href } from 'expo-router';
import { useCallback, useRef, useState, type ComponentRef } from 'react';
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
  relationButton,
  respondToRequest,
  unfollow,
  type Profile,
  type ProfileEvent,
} from '@/lib/profiles';
import { addProfilePhoto, deleteProfilePhoto, setMainPhoto, type ProfilePhoto } from '@/lib/photos';
import { blockUser, reportHref, unblockUser } from '@/lib/safety';
import { spacing } from '@/theme/tokens';
import { Avatar } from '../Avatar';
import { Button } from '../Button';
import { Dialog } from '../Dialog';
import { DropdownMenu, type MenuAnchor } from '../DropdownMenu';
import { EventTile } from '../EventTile';
import { FaceRow } from '../FaceRow';
import { Icon } from '../Icon';
import { IconButton } from '../IconButton';
import { InfoRow } from '../InfoRow';
import { PhotoSlideshow } from '../PhotoSlideshow';
import { ProfileSkeleton } from '../Skeletons';
import { StatBlock } from '../StatBlock';
import { Tabs } from '../Tabs';
import { Text } from '../Text';

type Props = {
  userId: string;
  /** Show ‹ back (a pushed profile); the You tab has nowhere to go back to. */
  showBack?: boolean;
  /** Settings button on your own profile (default: /settings). */
  onSettings?: () => void;
  /** Edit on your own profile (default: Edit profile). */
  onEdit?: () => void;
};

type Tab = 'upcoming' | 'past';

/**
 * A profile (designs 3b org / 3c personal — one layout for both): photo, name, bio,
 * Events attended + Followers/Friends, Add friend / Follow (or Edit + Settings), mutual
 * friends, then Upcoming and Archive (event tiles): events they host or go
 * to; Archive cards swipe through each event's album. Private profiles show others
 * only the friends and events they share.
 */
export function ProfileView({
  userId,
  showBack = false,
  onSettings = () => router.push('/settings' as Href),
  onEdit = () => router.push('/settings/profile' as Href),
}: Props) {
  const { session, showNotice, refreshProfile } = useAuth();
  const myId = session?.user.id;

  const [profile, setProfile] = useState<Profile | null | undefined>(undefined);
  const [upcoming, setUpcoming] = useState<ProfileEvent[] | null>(null);
  const [past, setPast] = useState<ProfileEvent[] | null>(null);
  const [tab, setTab] = useState<Tab>('upcoming');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  // ··· on someone else's profile: Report / Block.
  const moreRef = useRef<ComponentRef<typeof View>>(null);
  const [menuAnchor, setMenuAnchor] = useState<MenuAnchor | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmBlock, setConfirmBlock] = useState(false);
  // Long-press on one of your photos: set as main / delete.
  const [photoMenu, setPhotoMenu] = useState<{ photo: ProfilePhoto; index: number } | null>(null);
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
      loadProfileEvents(userId, 'upcoming').then(setUpcoming).catch(() => setUpcoming([]));
      loadProfileEvents(userId, 'past').then(setPast).catch(() => setPast([]));
    }, [userId]),
  );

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
      loadProfileEvents(userId, 'upcoming').then(setUpcoming).catch(() => {});
      loadProfileEvents(userId, 'past').then(setPast).catch(() => {});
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
        return act(() => follow(profile.id), profile.account_type === 'individual' ? 'Friend request sent.' : undefined);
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
      loadProfileEvents(userId, 'upcoming').then(setUpcoming).catch(() => {});
      loadProfileEvents(userId, 'past').then(setPast).catch(() => {});
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'Could not unblock.');
    } finally {
      setBusy(false);
    }
  };

  // ‹ back and ··· sit on the photo (overlay) or, while loading / blocked, in a plain top bar.
  const backButton = (overlay: boolean) =>
    showBack ? (
      <IconButton
        icon={<Icon name={{ ios: 'chevron.left', android: 'chevron_left' }} size="lg" tone={overlay ? 'onAccent' : 'default'} />}
        onPress={back}
        accessibilityLabel="Back"
        variant={overlay ? 'overlay' : 'ghost'}
      />
    ) : undefined;
  const moreButton = (overlay: boolean) =>
    profile && !profile.is_me ? (
      <View ref={moreRef} collapsable={false}>
        <IconButton
          icon={<Text variant="heading" tone={overlay ? 'onOverlay' : undefined}>···</Text>}
          onPress={openMenu}
          accessibilityLabel="More options"
          variant={overlay ? 'overlay' : 'ghost'}
        />
      </View>
    ) : undefined;
  const menus = (
    <>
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
    </>
  );

  // Your own profile on the You tab has no top bar, so the photo starts at the top.
  const header = (showBack || (profile && !profile.is_me)) && (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
      {backButton(false) ?? <View />}
      {moreButton(false)}
      {menus}
    </View>
  );

  const addPhoto = async () => {
    if (!myId) return;
    setBusy(true);
    try {
      if (await addProfilePhoto(myId)) {
        reload();
        refreshProfile();
      }
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'Could not add the photo.');
    } finally {
      setBusy(false);
    }
  };

  const photoAction = async (action: 'main' | 'delete') => {
    if (!photoMenu || !myId) return;
    const { photo } = photoMenu;
    setPhotoMenu(null);
    try {
      if (action === 'main') await setMainPhoto(myId, photo.url);
      else await deleteProfilePhoto(photo.id);
      reload();
      refreshProfile();
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'Could not update the photo.');
    }
  };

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

  // Older accounts may have a profile picture that isn't in the photo list yet.
  const photos = profile.photos.length
    ? profile.photos
    : profile.avatar_url
      ? [{ id: 'avatar', url: profile.avatar_url }]
      : [];
  const info = [
    profile.bio && { value: profile.bio, label: 'Bio' },
    profile.username && { value: `@${profile.username}`, label: 'Username' },
    profile.city && { value: profile.city, label: 'City' },
  ].filter((row): row is { value: string; label: string } => !!row);

  return (
    <>
      <PhotoSlideshow
        photos={photos}
        name={profile.name}
        subtitle={profile.account_type === 'org' ? 'Organisation' : undefined}
        topLeft={backButton(true)}
        topRight={moreButton(true)}
        bottomRight={
          profile.is_me && (
            <IconButton
              icon={<Icon name={{ ios: 'plus', android: 'add' }} tone="accent" />}
              onPress={addPhoto}
              disabled={busy}
              accessibilityLabel="Add a photo"
            />
          )
        }
        onLongPressPhoto={
          profile.is_me && profile.photos.length ? (photo, index) => setPhotoMenu({ photo, index }) : undefined
        }
      />
      {menus}
      <Dialog
        visible={photoMenu !== null}
        onClose={() => setPhotoMenu(null)}
        title="This photo"
        message={photoMenu?.index === 0 ? 'This is your main photo, shown next to your name everywhere.' : undefined}
        actions={
          <>
            <Button label="Cancel" variant="secondary" size="sm" onPress={() => setPhotoMenu(null)} />
            {photoMenu?.index !== 0 && <Button label="Set as main" variant="secondary" size="sm" onPress={() => photoAction('main')} />}
            <Button label="Delete" variant="danger" size="sm" onPress={() => photoAction('delete')} />
          </>
        }
      />

      {(info.length > 0 || profile.is_private) && (
        <View>
          {info.map((row, i) => (
            <InfoRow key={row.label} value={row.value} label={row.label} divided={i > 0} />
          ))}
          {profile.is_private && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: spacing.sm }}>
              <Icon name={{ ios: 'lock.fill', android: 'lock' }} size="sm" tone="muted" />
              <Text variant="small" tone="muted">
                {profile.is_me ? 'Private profile' : 'Private · showing only friends and events you share'}
              </Text>
            </View>
          )}
        </View>
      )}

      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <StatBlock value={profile.attended_count} label="Events attended" />
        <StatBlock
          value={profile.followers_count}
          label={followersLabel(profile)}
          onPress={profile.followers_count ? () => router.push(followersHref(profile.id)) : undefined}
        />
      </View>

      {profile.is_me ? (
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <View style={{ flex: 1 }}>
            <Button label="Edit profile" variant="secondary" onPress={onEdit} fullWidth />
          </View>
          <View style={{ flex: 1 }}>
            <Button label="Settings" variant="secondary" onPress={onSettings} fullWidth />
          </View>
        </View>
      ) : profile.relation === 'incoming' ? (
        <View style={{ gap: spacing.xs }}>
          <Text variant="small" tone="muted" align="center">{`${first} wants to be friends`}</Text>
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
        title={confirmUnfriend === 'remove' ? `Remove ${first} as a friend?` : 'Cancel your friend request?'}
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
          <Text variant="body" tone="muted">
            {profile.is_me
              ? "You've no upcoming events. Tap + to host one."
              : profile.is_private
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
                tag={e.hosting ? 'Hosting' : 'Going'}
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
            {!profile.is_me && profile.is_private ? 'No past events you share.' : 'No past events yet.'}
          </Text>
        ) : (
          <View style={{ gap: spacing.md }}>
            {past.map((e) => (
              <EventTile
                key={e.id}
                title={e.title}
                when={formatWhen(e.date_time)}
                where={e.location}
                coverUrl={e.cover_image}
                album={e.album}
                tag={e.hosting ? 'Hosted' : 'Went'}
                onPress={() => openEvent(e.id)}
              />
            ))}
          </View>
        ))}
    </>
  );
}
