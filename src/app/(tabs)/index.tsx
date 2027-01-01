import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { ScrollView, View } from 'react-native';

import {
  ActivityListSkeleton,
  ActivityRow,
  Bold,
  Button,
  Card,
  EventCard,
  EventCarousel,
  Icon,
  IconButton,
  InviteCard,
  InviteCardSkeleton,
  PeekStrip,
  Screen,
  ScrollPanel,
  SectionHeader,
  SlidePager,
  Tabs,
  Text,
  Wordmark,
} from '@/components';
import { useAuth } from '@/lib/auth';
import { isPlaceTbc, loadMyEvents, type MyEvent } from '@/lib/events';
import { needsReload } from '@/lib/freshness';
import { markHomeReady } from '@/lib/homeReady';
import { loadHomeCache, saveHomePart, type HomePart } from '@/lib/homeCache';
import { loadUnreadCount } from '@/lib/notifications';
import { profileHref, respondToRequest } from '@/lib/profiles';
import {
  addSeenKeys,
  advanceSeen,
  feedKey,
  isPersonItem,
  isUnseen,
  loadFeed,
  loadSeenKeys,
  feedVerb,
  photosText,
  type FeedItem,
  type SeenKind,
} from '@/lib/feed';
import { confirmNoClash } from '@/lib/calendar';
import { formatWhen, timeAgo } from '@/lib/format';
import { loadMyGoing, loadMyInvites, rsvpHref, setRsvp, type FriendGoing, type GoingEvent, type MyInvite, type RsvpStatus } from '@/lib/rsvp';
import { carousel, sizes, spacing } from '@/theme/tokens';

type FeedTab = 'friends' | 'invites';

const toFace = (p: FriendGoing) => ({ id: p.id, name: p.name, avatarUrl: p.avatar_url });

/** Friends activity shows only the most recent items. */
const FEED_LIMIT = 15;

/**
 * Home (design 6b) as two slides:
 *  1. Your events — greeting, You're going, Your events (cards shrink to fit one
 *     screen), with a "See Friends · Invites" strip at the bottom.
 *  2. Friends | Invites — fills the screen. Back to slide 1 via the top strip
 *     or by pulling down at the top of the list.
 * Red badges count unseen items and go down one by one as each is viewed.
 */
export default function HomeScreen() {
  const { session, profile, refreshProfile, pendingInvite, clearPendingInvite, showNotice } = useAuth();
  const userId = session?.user.id;

  const [going, setGoing] = useState<GoingEvent[] | null>(null);
  const [hosting, setHosting] = useState<MyEvent[] | null>(null);
  const [feed, setFeed] = useState<FeedItem[] | null>(null);
  const [invites, setInvites] = useState<MyInvite[] | null>(null);
  const [tab, setTab] = useState<FeedTab>('friends');
  const [busyInvite, setBusyInvite] = useState<string | null>(null);
  const [busyRequest, setBusyRequest] = useState<string | null>(null);
  // Invites answered on this visit stay visible (for Undo) until Home reloads.
  const [justAnswered, setJustAnswered] = useState<Set<string>>(new Set());

  // ── Slide layout (measured, so it fits any phone) ──────────────────────
  const pagerRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const [viewportH, setViewportH] = useState(0);
  const [tabsH, setTabsH] = useState<number>(sizes.tabsRowHeight);
  const [slide1ContentH, setSlide1ContentH] = useState(0);
  const [cardWidth, setCardWidth] = useState<number>(sizes.eventCard.width);
  const [onSlide2, setOnSlide2] = useState(false); // past halfway: show the top strip
  const [atSlide2, setAtSlide2] = useState(false); // settled on slide 2: items count as viewed

  // Slide 1 fills the screen and ends with the "See Friends · Invites" strip; on
  // slide 2 that spot is covered by the "Your events" strip at the top.
  const slide1H = viewportH;
  const slide1BodyH = Math.max(0, viewportH - sizes.peekStrip);
  const slide2Top = Math.max(0, viewportH - sizes.peekStrip);
  const slide2H = Math.max(0, viewportH - sizes.peekStrip);
  const listH = Math.max(0, slide2H - tabsH);

  // Shrink (or grow back) the carousel cards so slide 1 fits one screen. A section's
  // height changes about 1:1 with card width (square photo), so a step or two converges.
  // Text can make it uneven, so each width is tried once per layout: without that it
  // could bounce between two sizes forever ("Maximum update depth exceeded").
  const triedWidths = useRef<{ key: string; widths: Set<number> }>({ key: '', widths: new Set() });
  useEffect(() => {
    if (!slide1BodyH || !slide1ContentH) return;
    // You're going cards are goingScale wider, so they change the height that much more.
    const carousels = (going?.length ? carousel.goingScale : 0) + (hosting?.length ? 1 : 0);
    if (!carousels) return;
    const key = `${slide1BodyH}:${going?.length ?? 0}:${hosting?.length ?? 0}`;
    if (triedWidths.current.key !== key) triedWidths.current = { key, widths: new Set([cardWidth]) };
    const target = cardWidth - (slide1ContentH - slide1BodyH) / carousels;
    const next = Math.round(Math.min(sizes.homeEventCardMax, Math.max(sizes.eventCardMinWidth, target)));
    if (Math.abs(next - cardWidth) <= 1 || triedWidths.current.widths.has(next)) return;
    triedWidths.current.widths.add(next);
    setCardWidth(next);
  }, [slide1ContentH, slide1BodyH, going?.length, hosting?.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // You're going: bigger cards than Your events (never wider than the largest card).
  const goingWidth = Math.round(Math.min(sizes.homeEventCardMax, cardWidth * carousel.goingScale));

  const goToEvents = () => pagerRef.current?.scrollTo({ y: 0, animated: true });
  const goToFeed = () => pagerRef.current?.scrollTo({ y: slide2Top, animated: true });

  // ── Unseen badges (stored on the account, counted down item by item) ─
  const [seenFriendsAt, setSeenFriendsAt] = useState<string | null | undefined>(undefined);
  const [seenInvitesAt, setSeenInvitesAt] = useState<string | null | undefined>(undefined);
  const [seenKeys, setSeenKeys] = useState<Record<SeenKind, Set<string>> | null>(null);
  useEffect(() => {
    if (!profile) return;
    setSeenFriendsAt((v) => (v === undefined ? profile.last_seen_friends_at : v));
    setSeenInvitesAt((v) => (v === undefined ? profile.last_seen_invites_at : v));
  }, [profile]);

  const ready = !!seenKeys && seenFriendsAt !== undefined && seenInvitesAt !== undefined;
  const unseenFeed = ready
    ? (feed ?? []).filter((f) => isUnseen(f.at, seenFriendsAt) && !seenKeys.friends.has(feedKey(f))).map(feedKey)
    : [];
  const unseenInvites = ready
    ? (invites ?? [])
        .filter((i) => i.my_status === null && isUnseen(i.invited_at, seenInvitesAt) && !seenKeys.invites.has(i.event_id))
        .map((i) => i.event_id)
    : [];
  const friendsBadge = unseenFeed.length;
  const invitesBadge = unseenInvites.length;

  /** Items scrolled into view count as seen; once the last one is seen, the watermark moves up. */
  const markViewed = (kind: SeenKind, keys: string[]) => {
    if (!userId || !ready) return;
    const unseen = kind === 'friends' ? unseenFeed : unseenInvites;
    const fresh = keys.filter((k) => unseen.includes(k));
    if (!fresh.length) return;
    if (fresh.length === unseen.length) {
      // Watermark = the newest item's own timestamp string (exact, so it compares equal).
      const times = kind === 'friends' ? (feed ?? []).map((f) => f.at) : (invites ?? []).map((i) => i.invited_at);
      const upTo = times.reduce((a, b) => (new Date(b).getTime() > new Date(a).getTime() ? b : a));
      if (kind === 'friends') setSeenFriendsAt(upTo);
      else setSeenInvitesAt(upTo);
      setSeenKeys((prev) => prev && { ...prev, [kind]: new Set<string>() });
      advanceSeen(userId, kind, upTo).then(refreshProfile).catch(() => {});
    } else {
      setSeenKeys((prev) => prev && { ...prev, [kind]: new Set([...prev[kind], ...fresh]) });
      addSeenKeys(kind, fresh).catch(() => {});
    }
  };

  // Friends rows: where each sits in the list, to tell which are on screen.
  const rowLayouts = useRef(new Map<string, { y: number; h: number }>());
  const friendsScrollY = useRef(0);
  const viewFriends = () => {
    if (!atSlide2 || tab !== 'friends' || !listH) return;
    const top = friendsScrollY.current;
    const visible: string[] = [];
    rowLayouts.current.forEach(({ y, h }, key) => {
      const middle = y + h / 2;
      if (middle >= top && middle <= top + listH) visible.push(key);
    });
    markViewed('friends', visible);
  };
  // Invites: the slide on screen.
  const [inviteIndex, setInviteIndex] = useState(0);

  // ── Data ───────────────────────────────────────────────────────────────
  // Skip reloading if Home loaded under 30 s ago for this account and nothing changed.
  const loaded = useRef<{ userId?: string; at: number }>({ at: 0 });
  // Unread notifications (hosts' updates, photos to review): a dot on the bell.
  const [unread, setUnread] = useState(0);
  const reload = useCallback(() => {
    if (!userId) return;
    if (loaded.current.userId === userId && !needsReload(loaded.current.at)) return;
    loaded.current = { userId, at: Date.now() };
    // Fresh lists replace what's on screen and are kept for the next open.
    const keep = <T,>(part: HomePart, set: (v: T) => void) => (v: T) => {
      set(v);
      saveHomePart(userId, part, v);
    };
    loadMyGoing().then(keep('going', setGoing)).catch(() => setGoing((cur) => cur ?? []));
    loadMyEvents(userId).then(keep('hosting', setHosting)).catch(() => setHosting((cur) => cur ?? []));
    loadFeed(FEED_LIMIT).then(keep('feed', setFeed)).catch(() => setFeed((cur) => cur ?? []));
    loadMyInvites().then(keep('invites', setInvites)).catch(() => setInvites((cur) => cur ?? []));
    loadUnreadCount().then(setUnread).catch(() => {});
    Promise.all([loadSeenKeys('friends'), loadSeenKeys('invites')])
      .then(([friends, invitesSeen]) => setSeenKeys({ friends, invites: invitesSeen }))
      .catch(() => setSeenKeys({ friends: new Set(), invites: new Set() }));
    setJustAnswered(new Set());
  }, [userId]);

  // Reload whenever Home comes back into view (after RSVPing, editing, …).
  useFocusEffect(reload);

  // Until the fresh lists arrive, show the ones saved on this phone last time (no placeholders).
  useEffect(() => {
    if (!userId) return;
    loadHomeCache(userId).then((c) => {
      if (c.going) setGoing((cur) => cur ?? (c.going as GoingEvent[]));
      if (c.hosting) setHosting((cur) => cur ?? (c.hosting as MyEvent[]));
      if (c.feed) setFeed((cur) => cur ?? (c.feed as FeedItem[]));
      if (c.invites) setInvites((cur) => cur ?? (c.invites as MyInvite[]));
    });
  }, [userId]);

  // The opening animation uncovers Home once these are in.
  const listsIn = !!going && !!hosting && !!invites;
  useEffect(() => {
    if (listsIn) markHomeReady();
  }, [listsIn]);

  // An invite link opened before signing in: continue to it now.
  useEffect(() => {
    if (!pendingInvite) return;
    clearPendingInvite();
    router.push({ pathname: '/invite/[code]', params: { code: pendingInvite } });
  }, [pendingInvite, clearPendingInvite]);

  const openEvent = (id: string) => router.push({ pathname: '/events/[id]', params: { id } });

  const reply = async (invite: MyInvite, status: RsvpStatus | null) => {
    // Something else in the phone's calendar then? Ask before accepting.
    if (status === 'yes' && invite.date_time) {
      const ok = await confirmNoClash({ title: invite.title, start: new Date(invite.date_time) });
      if (!ok) return;
    }
    // With a questionnaire, Accept only opens the questions: you're going once you submit them.
    if (status === 'yes' && invite.has_questions) {
      router.push(rsvpHref(invite.event_id));
      return;
    }
    setBusyInvite(invite.event_id);
    try {
      const result = await setRsvp(invite.event_id, status);
      setInvites((list) => list?.map((i) => (i.event_id === invite.event_id ? { ...i, my_status: result.status } : i)) ?? null);
      setJustAnswered((set) => new Set(set).add(invite.event_id));
      if (result.waitlisted) showNotice(`The event is full — you're #${result.waitlist_rank} on the waitlist.`);
      if (result.status === 'requested' && status === 'yes') showNotice('Requested · waiting for the host');
      loadMyGoing().then(setGoing).catch(() => {});
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'Could not save your reply.');
    } finally {
      setBusyInvite(null);
    }
  };

  // A friend request in the Friends list: answer it and take it off the list.
  const answerRequest = async (item: FeedItem, accept: boolean) => {
    setBusyRequest(item.actor_id);
    try {
      await respondToRequest(item.actor_id, accept);
      setFeed((list) => list?.filter((f) => !(f.verb === 'request' && f.actor_id === item.actor_id)) ?? null);
      if (accept) showNotice(`You and ${item.actor_name.split(' ')[0]} are now friends.`);
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'Could not answer the request.');
    } finally {
      setBusyRequest(null);
    }
  };

  // Only invites you haven't replied to (accepted ones live under "You're going").
  const shownInvites = invites?.filter((i) => i.my_status === null || justAnswered.has(i.event_id)) ?? null;

  // Count what's on screen as viewed. Runs after every render; it's a no-op once
  // nothing new is on screen.
  const onScreenInvite = atSlide2 && tab === 'invites' ? shownInvites?.[inviteIndex]?.event_id : undefined;
  useEffect(() => {
    viewFriends();
    if (onScreenInvite) markViewed('invites', [onScreenInvite]);
  });

  return (
    <Screen scroll={false}>
      <View style={{ flex: 1 }} onLayout={(e) => setViewportH(Math.round(e.nativeEvent.layout.height))}>
        <ScrollView
          ref={pagerRef}
          showsVerticalScrollIndicator={false}
          snapToOffsets={[0, slide2Top]}
          snapToEnd={false}
          decelerationRate="fast"
          scrollEventThrottle={16}
          keyboardShouldPersistTaps="handled"
          onScroll={(e) => {
            const y = e.nativeEvent.contentOffset.y;
            setOnSlide2(y > slide2Top / 2);
            setAtSlide2(slide2Top > 0 && y >= slide2Top - 2);
          }}
        >
          {/* ── Slide 1: Your events ─────────────────────────────────── */}
          <View style={{ height: slide1H }}>
            <View style={{ height: slide1BodyH, overflow: 'hidden' }}>
            <View style={{ gap: spacing.xl }} onLayout={(e) => setSlide1ContentH(Math.round(e.nativeEvent.layout.height))}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Wordmark />
                <IconButton
                  icon={<Icon name={{ ios: 'bell', android: 'notifications' }} />}
                  onPress={() => router.push('/notifications')}
                  variant="ghost"
                  showBadge={unread > 0}
                  accessibilityLabel={unread > 0 ? `Notifications, ${unread} new` : 'Notifications'}
                />
              </View>

              <View style={{ gap: spacing.sm }}>
                <SectionHeader title="You're going" />
                {going?.length === 0 && (
                  <Card>
                    <Text variant="body" tone="strong">Nothing lined up yet. Check your invites below, or find something in Explore.</Text>
                  </Card>
                )}
                {!!going?.length && (
                  <EventCarousel cardWidth={goingWidth}>
                    {going.map((e) => (
                      <EventCard
                        key={e.event_id}
                        width={goingWidth}
                        size="compact"
                        title={e.title}
                        photoOnly
                        // On the photo there's no room for a corner tag as well, so Waitlist joins the date.
                        banner={[e.waitlisted ? 'Waitlist' : null, formatWhen(e.date_time)].filter(Boolean).join(' · ')}
                        where={e.location}
                        organiser={{ id: e.host_id, name: e.host_name, avatarUrl: e.host_avatar_url }}
                        note={`${e.going_count} going`}
                        imageUrl={e.cover_image}
                        friends={e.friends_going_people.map(toFace)}
                        // Everyone else going (you aren't counted): faces for friends, "+N" for the rest.
                        friendsCount={Math.max(e.friends_going_people.length, e.going_count - (e.waitlisted ? 0 : 1))}
                        onPress={() => openEvent(e.event_id)}
                      />
                    ))}
                  </EventCarousel>
                )}
              </View>

              <View style={{ gap: spacing.sm }}>
                <SectionHeader title="Your events" actionLabel="See all" onAction={() => router.navigate('/you')} />
                {hosting?.length === 0 && (
                  <Card>
                    <Text variant="body" tone="strong">No events yet. Tap the + below to host one.</Text>
                  </Card>
                )}
                {!!hosting?.length && (
                  <EventCarousel cardWidth={cardWidth}>
                    {hosting.map((e) => (
                      <EventCard
                        key={e.id}
                        width={cardWidth}
                        size="compact"
                        title={e.title}
                        when={formatWhen(e.date_time)}
                        note={
                          e.status === 'draft'
                            ? 'Draft'
                            : [
                                `${e.goingCount} going`,
                                e.pendingCount ? `${e.pendingCount} pending` : null,
                                // Reminder: the place still needs adding.
                                isPlaceTbc(e.location) ? 'Place TBC' : null,
                              ]
                                .filter(Boolean)
                                .join(' · ')
                        }
                        imageUrl={e.cover_image}
                        badge={e.status === 'published' && e.visibility === 'private' ? 'Private' : undefined}
                        dimmed={e.status === 'draft'}
                        actionLabel="Manage"
                        onAction={() => router.push({ pathname: '/events/[id]/edit', params: { id: e.id } })}
                        onPress={() => openEvent(e.id)}
                      />
                    ))}
                  </EventCarousel>
                )}
              </View>
            </View>
            </View>
            <PeekStrip direction="down" label="See Friends · Invites" badge={friendsBadge + invitesBadge} onPress={goToFeed} hidden={onSlide2} />
          </View>

          {/* ── Slide 2: Friends | Invites ─────────────────────────────── */}
          <View style={{ height: slide2H }}>
            <View onLayout={(e) => setTabsH(Math.round(e.nativeEvent.layout.height))}>
              <Tabs
                size="lg"
                tabs={[
                  { key: 'friends', label: 'Friends', badge: friendsBadge },
                  { key: 'invites', label: 'Invites', badge: invitesBadge },
                ]}
                value={tab}
                onChange={(next) => {
                  setTab(next);
                  setInviteIndex(0);
                }}
              />
            </View>

            {tab === 'friends' && (
              <ScrollPanel
                height={listH}
                onPullBack={goToEvents}
                onScrollY={(y) => {
                  friendsScrollY.current = y;
                  viewFriends();
                }}
              >
                {feed === null && <ActivityListSkeleton />}
                {feed?.length === 0 && (
                  <Text variant="body" tone="muted">
                    Friend requests show up here, and so does what your friends and the orgs you follow are up to.
                  </Text>
                )}
                {feed?.map((item) => {
                  const key = feedKey(item);
                  return (
                    <View
                      key={key}
                      onLayout={(e) => {
                        const { y, height } = e.nativeEvent.layout;
                        rowLayouts.current.set(key, { y, h: height });
                      }}
                    >
                      <ActivityRow
                        time={timeAgo(item.at)}
                        thumbUrl={item.thumb}
                        thumbShape={isPersonItem(item) ? 'circle' : 'rounded'}
                        onPress={
                          item.event_id
                            ? () => openEvent(item.event_id!)
                            : item.target_user_id
                              ? () => router.push(profileHref(item.target_user_id!))
                              : undefined
                        }
                        actions={
                          item.verb === 'photos' ? (
                            <Button
                              label="Review"
                              size="sm"
                              onPress={() =>
                                router.push({ pathname: '/events/[id]', params: { id: item.event_id!, review: '1' } })
                              }
                            />
                          ) : item.verb === 'request' && (
                            <>
                              <Button
                                label="Accept"
                                size="sm"
                                onPress={() => answerRequest(item, true)}
                                disabled={busyRequest === item.actor_id}
                              />
                              <Button
                                label="Decline"
                                variant="secondary"
                                size="sm"
                                onPress={() => answerRequest(item, false)}
                                disabled={busyRequest === item.actor_id}
                              />
                            </>
                          )
                        }
                      >
                        {item.verb === 'photos' ? (
                          photosText(item)
                        ) : (
                          <>
                            <Bold onPress={() => router.push(profileHref(item.actor_id))}>{item.actor_name}</Bold>{' '}
                            {feedVerb(item)}
                          </>
                        )}
                        {!!item.target && (
                          <>
                            {' '}
                            <Bold>{item.target}</Bold>
                          </>
                        )}
                      </ActivityRow>
                    </View>
                  );
                })}
              </ScrollPanel>
            )}

            {tab === 'invites' && (
              <View style={{ height: listH, gap: spacing.sm, paddingTop: spacing.sm }}>
                {shownInvites === null && <InviteCardSkeleton />}
                {shownInvites?.length === 0 && <Text variant="body" tone="muted">No invites waiting for a reply.</Text>}
                {!!shownInvites?.length && (
                  <SlidePager height="remaining" onPullBack={goToEvents} onIndexChange={setInviteIndex}>
                    {shownInvites.map((i) => (
                      <InviteCard
                        key={i.event_id}
                        inviterName={i.inviter_name}
                        inviterAvatarUrl={i.inviter_avatar_url}
                        title={i.title}
                        coverUrl={i.cover_image}
                        friendsGoing={i.friends_going_people.map(toFace)}
                        friendsGoingCount={i.friends_going}
                        when={formatWhen(i.date_time)}
                        where={i.location}
                        rsvpBy={i.rsvp_by}
                        status={i.my_status === 'maybe' ? null : i.my_status}
                        busy={busyInvite === i.event_id}
                        onAccept={() => reply(i, 'yes')}
                        onDecline={() => reply(i, 'no')}
                        onUndo={() => reply(i, null)}
                        onPress={() => openEvent(i.event_id)}
                      />
                    ))}
                  </SlidePager>
                )}
              </View>
            )}
          </View>
        </ScrollView>

        {/* Back to slide 1 — only while on slide 2, never over the tabs or list rows. */}
        {onSlide2 && (
          <View style={{ position: 'absolute', top: 0, left: 0, right: 0 }}>
            <PeekStrip label={`Your events · ${going?.length ?? 0} upcoming`} onPress={goToEvents} />
          </View>
        )}
      </View>
    </Screen>
  );
}
