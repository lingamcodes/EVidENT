import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import * as Clipboard from 'expo-clipboard';
import { FlatList, Linking, Pressable, ScrollView, Share, View } from 'react-native';

import {
  Chip,
  PaymentQr,
  ActionTile,
  Avatar,
  AvatarStack,
  Button,
  Card,
  Chevron,
  CoverGrid,
  CoverImage,
  Dialog,
  Divider,
  DropdownMenu,
  EventPageSkeleton,
  Icon,
  IconButton,
  InvitedBox,
  InviteFriendsDialog,
  LinkText,
  ParticipantGrid,
  PersonRow,
  PhotoViewer,
  Screen,
  Tabs,
  Tag,
  Text,
  type MenuAnchor,
} from '@/components';
import { announceHref, deleteAnnouncement, loadAnnouncements, type Announcement } from '@/lib/announcements';
import { useAuth } from '@/lib/auth';
import { takePendingReply } from '@/lib/pendingReply';
import {
  directionsUrl,
  inviteLink,
  resetInviteCode,
  inviteToEvent,
  isPlaceTbc,
  loadEventPage,
  loadFriends,
  loadMySentInvites,
  markPaid,
  placeLabel,
  setGuestPaid,
  type EventPage,
  type Person,
  endEvent,
} from '@/lib/events';
import { addToCalendar, confirmNoClash } from '@/lib/calendar';
import { categoryLabel, costLabel } from '@/lib/categories';
import { formatEventWhen, relativeUntil, timeAgo, shownEnd } from '@/lib/format';
import {
  addEventPhotos,
  deleteEventPhoto,
  loadEventPhotos,
  keepEventPhotos,
  loadMyPhotoCount,
  MAX_EVENT_PHOTOS,
  removeMyEventPhotoFiles,
  type EventPhoto,
} from '@/lib/media';
import { PREVIEW_COUNT } from '@/lib/lists';
import { profileHref } from '@/lib/profiles';
import { reportHref } from '@/lib/safety';
import { loadResponses, responsesHref, type EventResponses } from '@/lib/responses';
import {
  loadEventSocial,
  loadParticipants,
  removedText,
  removeGuest,
  requestNotAcceptedText,
  addToPastEvent,
  answerPastEvent,
  letBackIn,
  loadPastInvite,
  letInFromWaitlist,
  remindGuest,
  remindPending,
  respondToJoinRequest,
  rsvpHref,
  setRsvp,
  socialLine,
  type EventSocial,
  type FriendGoing,
  type RsvpStatus,
} from '@/lib/rsvp';
import { sizes, spacing } from '@/theme/tokens';

/** Event page (design 11a). The host sees guests + Edit event; the editor opens from here. */
export default function EventScreen() {
  // review=1: opened from "Review" on Home — open the first new photo.
  // requests=1: opened from a "people asked to join" notification — open the guest list.
  const { id, review, requests } = useLocalSearchParams<{ id: string; review?: string; requests?: string }>();
  // Opened from an invite's Accept / Join / Ask to join / Decline: send that reply once.
  // Handed over in memory by the invite screen, never read from the link.
  const [reply] = useState(() => takePendingReply(id));
  const { session, showNotice } = useAuth();
  const userId = session?.user.id;

  const [page, setPage] = useState<EventPage | null>(null);
  const [error, setError] = useState<string>();
  // Event page tabs. review=1 opens Photos; requests=1 opens Guests.
  const [tab, setTab] = useState<'details' | 'guests' | 'photos'>(
    review === '1' ? 'photos' : requests === '1' ? 'guests' : 'details',
  );
  const [social, setSocial] = useState<EventSocial | null>(null);
  const [replying, setReplying] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  // Everyone going — only filled in once you're going yourself.
  const [participants, setParticipants] = useState<FriendGoing[]>([]);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [allGoingOpen, setAllGoingOpen] = useState(false);
  const [sentInvites, setSentInvites] = useState<Person[]>([]);
  // Host: questionnaire responses summary (only for events with questions).
  const [responses, setResponses] = useState<EventResponses | null>(null);
  // Shared album (photos), the open photo in the viewer, and an upload in progress.
  const [photos, setPhotos] = useState<EventPhoto[] | null>(null);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const reviewOpened = useRef(false);
  const requestsOpened = useRef(false);
  // The request being answered (Accept / Decline), so its buttons show as busy.
  const [answering, setAnswering] = useState<string | null>(null);
  // Upload progress ("Adding 2 of 5…"); null when not adding.
  const [addingPhotos, setAddingPhotos] = useState<{ done: number; total: number } | null>(null);
  // Album + post-only photos you've added (the 50 limit counts both).
  const [myPhotoTotal, setMyPhotoTotal] = useState(0);
  // Who you follow (individuals) — they come right after you in the participants row.
  const [friendIds, setFriendIds] = useState<Set<string>>(new Set());
  // Host updates (newest first) and the one the host is about to delete.
  const [announcements, setAnnouncements] = useState<Announcement[] | null>(null);
  const [deletingAnnouncement, setDeletingAnnouncement] = useState<Announcement | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  // Someone added you after the event: "Did you go?" (null = not asked).
  const [pastInvite, setPastInvite] = useState<{ added_by: string } | null>(null);
  const [answeringPast, setAnsweringPast] = useState(false);

  // Reload on focus so edits made in the editor show up when coming back.
  useFocusEffect(
    useCallback(() => {
      if (!userId) return;
      loadEventPage(id, userId)
        .then((p) => {
          setPage(p);
          if (requests === '1' && p.isHost && !requestsOpened.current) {
            requestsOpened.current = true;
            setTab('guests');
          }
          if (p.isHost) loadResponses(id).then(setResponses).catch(() => setResponses(null));
        })
        .catch((e) => setError(e instanceof Error ? e.message : 'Could not load this event.'));
      loadEventSocial(id).then(setSocial).catch(() => setSocial(null));
      loadEventPhotos(id).then(setPhotos).catch(() => setPhotos([]));
      loadAnnouncements(id).then(setAnnouncements).catch(() => setAnnouncements([]));
      loadMyPhotoCount(id).then(setMyPhotoTotal).catch(() => {});
      loadParticipants(id).then(setParticipants).catch(() => setParticipants([]));
      loadMySentInvites(id, userId).then(setSentInvites).catch(() => setSentInvites([]));
      loadPastInvite(id).then(setPastInvite).catch(() => setPastInvite(null));
      loadFriends(userId)
        .then((list) => setFriendIds(new Set(list.map((p) => p.id))))
        .catch(() => {});
    }, [id, userId]),
  );

  const removeAnnouncement = async () => {
    const target = deletingAnnouncement;
    setDeletingAnnouncement(null);
    if (!target) return;
    try {
      await deleteAnnouncement(target.id);
      setAnnouncements((list) => list?.filter((a) => a.id !== target.id) ?? null);
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'Could not delete the update.');
    }
  };

  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const edit = () => router.push({ pathname: '/events/[id]/edit', params: { id } });
  const openAnswers = () => router.push(rsvpHref(id));

  /** Host approval: Accept → going (or the waitlist if full); Decline → they're told. */
  const answerRequest = async (person: Person, accept: boolean) => {
    setAnswering(person.id);
    try {
      await respondToJoinRequest(id, person.id, accept);
      if (userId) setPage(await loadEventPage(id, userId));
      setSocial(await loadEventSocial(id));
      showNotice(accept ? `${person.name.split(' ')[0]} is in.` : `Declined ${person.name.split(' ')[0]}'s request.`);
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'Could not answer that request.');
    } finally {
      setAnswering(null);
    }
  };
  /** Host approving each guest: move someone up from the waitlist when there's room. */
  const letIn = async (person: Person) => {
    setAnswering(person.id);
    try {
      await letInFromWaitlist(id, person.id);
      if (userId) setPage(await loadEventPage(id, userId));
      setSocial(await loadEventSocial(id));
      showNotice(`${person.name.split(' ')[0]} is in.`);
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'Could not let them in.');
    } finally {
      setAnswering(null);
    }
  };
  const letBack = async (person: Person) => {
    setAnswering(person.id);
    try {
      await letBackIn(id, person.id);
      if (userId) setPage(await loadEventPage(id, userId));
      setSocial(await loadEventSocial(id));
      showNotice(`${person.name.split(' ')[0]} is back in.`);
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'Could not let them back in.');
    } finally {
      setAnswering(null);
    }
  };
  // Host: take someone off the guest list (asks first).
  const [removing, setRemoving] = useState<Person | null>(null);
  const [ending, setEnding] = useState(false);
  const confirmRemove = async () => {
    const person = removing;
    if (!person) return;
    setRemoving(null);
    setAnswering(person.id);
    try {
      await removeGuest(id, person.id);
      if (userId) setPage(await loadEventPage(id, userId));
      setSocial(await loadEventSocial(id));
      showNotice(`${person.name.split(' ')[0]} is off the guest list.`);
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'Could not remove them.');
    } finally {
      setAnswering(null);
    }
  };
  // How to pay: copy the details, "I've paid", and the host's paid ticks.
  const asksPayment = !!page?.cost || !!page?.payment;
  const iPaid = !!userId && !!page?.paidIds.includes(userId);
  const [paying, setPaying] = useState(false);
  const copyPayment = async () => {
    if (!page?.payment?.details) return;
    await Clipboard.setStringAsync(page.payment.details);
    showNotice('Copied. Paste it into your banking app.');
  };
  const togglePaid = async () => {
    setPaying(true);
    try {
      await markPaid(id, !iPaid);
      if (userId) setPage(await loadEventPage(id, userId));
      if (!iPaid) showNotice('Marked as paid. The host can see it.');
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'Could not update.');
    } finally {
      setPaying(false);
    }
  };
  const toggleGuestPaid = async (person: Person) => {
    if (!page) return;
    const paid = page.paidIds.includes(person.id);
    setAnswering(person.id);
    try {
      await setGuestPaid(id, person.id, !paid);
      if (userId) setPage(await loadEventPage(id, userId));
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'Could not update.');
    } finally {
      setAnswering(null);
    }
  };

  const [reminding, setReminding] = useState(false);
  // Who you've reminded since opening the page (the button reads "Reminded"; tap again to resend).
  const [reminded, setReminded] = useState<Set<string>>(new Set());
  const remindOne = async (person: Person) => {
    setAnswering(person.id);
    try {
      await remindGuest(id, person.id);
      setReminded((r) => new Set(r).add(person.id));
      showNotice(`Reminded ${person.name.split(' ')[0]}.`);
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'Could not send the reminder.');
    } finally {
      setAnswering(null);
    }
  };
  const remind = async () => {
    setReminding(true);
    try {
      const n = await remindPending(id);
      if (page) setReminded(new Set(page.pending.map((p) => p.id)));
      showNotice(n ? `Reminded ${n} ${n === 1 ? 'person' : 'people'}.` : 'Everyone has replied.');
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'Could not send the reminder.');
    } finally {
      setReminding(false);
    }
  };
  const copyLink = async () => {
    if (!page?.inviteCode) return;
    await Clipboard.setStringAsync(inviteLink(page.inviteCode));
    showNotice('Link copied. Paste it into WhatsApp, Telegram or iMessage.');
  };
  const resetLink = async () => {
    setConfirmReset(false);
    try {
      await resetInviteCode(id);
      if (userId) setPage(await loadEventPage(id, userId));
      showNotice('New invite link made. The old one no longer works.');
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'Could not reset the link.');
    }
  };
  const openProfile = (userId: string) => router.push(profileHref(userId));

  /** Guest RSVP. "I'm going" on an event with questions opens the questionnaire instead. */
  const respond = async (status: RsvpStatus | null) => {
    const wasGoing = social?.my_status === 'yes';
    // Something else in the phone's calendar then? Ask before saying yes.
    if (status === 'yes' && !wasGoing && page?.dateTime) {
      const ok = await confirmNoClash({
        title: page.title,
        start: new Date(page.dateTime),
        end: shownEnd(page.dateTime, page.endsAt) ? new Date(shownEnd(page.dateTime, page.endsAt)!) : null,
      });
      if (!ok) return;
    }
    // With a questionnaire you're only going once the answers are submitted.
    if (status === 'yes' && !wasGoing && social?.has_questions) {
      openAnswers();
      return;
    }
    setReplying(true);
    try {
      const result = await setRsvp(id, status);
      setSocial(await loadEventSocial(id));
      loadParticipants(id).then(setParticipants).catch(() => setParticipants([]));
      if (result.waitlisted && !wasGoing) showNotice(`The event is full — you're #${result.waitlist_rank} on the waitlist.`);
      if (result.status === 'requested' && status === 'yes') showNotice('Requested · waiting for the host');
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'Could not save your RSVP.');
    } finally {
      setReplying(false);
    }
  };

  // From an invite: the reply goes through the same steps as the buttons here (calendar
  // clash, the host's questions, approval, the waitlist). Only once, and not if it's
  // already the answer.
  const replySent = useRef(false);
  useEffect(() => {
    if (replySent.current || !reply || !page || !social || page.isHost) return;
    replySent.current = true;
    if (reply === 'yes' && social.my_status !== 'yes' && social.my_status !== 'requested') respond('yes');
    if (reply === 'no' && social.my_status !== 'no') respond('no');
  }, [reply, page, social]); // eslint-disable-line react-hooks/exhaustive-deps

  const backButton = (
    <IconButton
      icon={<Chevron direction="left" />}
      onPress={back}
      accessibilityLabel="Back"
      variant="ghost"
    />
  );

  /** Can't make it after all: records "can't go" (the host sees it), frees the spot, and leaves the page. */
  const leave = async () => {
    setConfirmLeave(false);
    setReplying(true);
    const mine = (photos ?? []).filter((p) => p.uploaderId === userId && !page?.isHost).map((p) => p.url);
    try {
      await setRsvp(id, 'no');
      removeMyEventPhotoFiles(mine).catch(() => {});
      showNotice(`You left ${page?.title ?? 'the event'}.`);
      back();
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'Could not leave the event.');
      setReplying(false);
    }
  };

  if (!page) {
    return (
      <Screen>
        {backButton}
        {error ? <Text variant="body" tone="danger">{error}</Text> : <EventPageSkeleton />}
      </Screen>
    );
  }

  const published = page.status === 'published';
  const startMs = page.dateTime ? new Date(page.dateTime).getTime() : null;
  const started = startMs !== null && startMs <= Date.now();
  const startsSoon = startMs !== null && startMs - Date.now() < 3 * 24 * 60 * 60 * 1000;
  // "Updated" on the place: changed in the last 7 days, and the event hasn't started.
  const placeRecentlyChanged =
    !!page.locationUpdatedAt && !started && Date.now() - new Date(page.locationUpdatedAt).getTime() < 7 * 24 * 60 * 60 * 1000;
  // Album: the host and guests confirmed going can add photos any time.
  const wentOrHosting = page.isHost || (social?.my_status === 'yes' && social.my_waitlist_rank === 0);
  const myPhotoCount = photos?.filter((p) => p.uploaderId === userId).length ?? 0;
  const canAddPhotos = published && wentOrHosting && myPhotoTotal < MAX_EVENT_PHOTOS;
  const addPhotos = async () => {
    if (!userId) return;
    setAddingPhotos({ done: 0, total: 0 });
    try {
      const added = await addEventPhotos(userId, id, MAX_EVENT_PHOTOS - myPhotoTotal, (done, total) =>
        setAddingPhotos({ done, total }),
      );
      if (added) showNotice(`Added ${added} ${added === 1 ? 'photo' : 'photos'}.`);
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'Could not add those photos.');
    } finally {
      // Show whatever made it up, even if one failed partway.
      loadEventPhotos(id).then(setPhotos).catch(() => {});
      loadMyPhotoCount(id).then(setMyPhotoTotal).catch(() => {});
      setAddingPhotos(null);
    }
  };
  // Host review: guests' photos the host hasn't looked at yet.
  const newPhotos = page.isHost ? (photos ?? []).filter((p) => !p.reviewed) : [];
  if (review && page.isHost && photos && !reviewOpened.current) {
    reviewOpened.current = true;
    const first = photos.findIndex((p) => !p.reviewed);
    if (first >= 0) setTimeout(() => setViewerIndex(first), 0);
  }
  const keepPhotos = async (ids?: string[]) => {
    try {
      await keepEventPhotos(id, ids);
      setPhotos(await loadEventPhotos(id));
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'Could not keep the photos.');
    }
  };
  // Keep this one and move on to the next new photo (or close when none are left).
  const keepAndNext = async (photo: EventPhoto) => {
    await keepPhotos([photo.id]);
    const rest = (photos ?? []).filter((p) => !p.reviewed && p.id !== photo.id);
    if (!rest.length) setViewerIndex(null);
    else setViewerIndex((photos ?? []).findIndex((p) => p.id === rest[0].id));
  };
  const removePhoto = async (photo: EventPhoto) => {
    if (!userId) return;
    try {
      await deleteEventPhoto(photo, userId);
      const next = await loadEventPhotos(id);
      setPhotos(next);
      setViewerIndex(next.length ? Math.min(viewerIndex ?? 0, next.length - 1) : null);
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'Could not delete the photo.');
    }
  };
  const showPhotos = published && (!!photos?.length || wentOrHosting);
  const when = formatEventWhen(page.dateTime, page.endsAt);
  const directions = directionsUrl(page);
  const share = () =>
    page.inviteCode && Share.share({ message: `You're invited to ${page.title} on Evlore: ${inviteLink(page.inviteCode)}` });

  // Guests who are going can invite friends to public events, or to private ones the host opened up.
  // Guests invite only once they're confirmed going (not just invited or waitlisted).
  const confirmedGoing = social?.my_status === 'yes' && !social?.my_waitlist_rank;
  const canInvite = published && (page.isHost || (confirmedGoing && (page.visibility === 'public' || page.allowGuestInvites)));
  const openInvites = () => setInviteOpen(true);

  const answerPast = async (went: boolean) => {
    if (!userId) return;
    setAnsweringPast(true);
    try {
      await answerPastEvent(id, went);
      setPastInvite(null);
      setPage(await loadEventPage(id, userId));
      setSocial(await loadEventSocial(id));
      showNotice(went ? `${page?.title ?? 'It'} is in your archive now.` : 'Got it. It won\'t show for you.');
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'Could not save that.');
    } finally {
      setAnsweringPast(false);
    }
  };
  const spotsLeft = page.capacity === null ? null : Math.max(0, page.capacity - (social?.going_count ?? 0));
  const capacityLine =
    spotsLeft === null
      ? 'No Limit'
      : `Max ${page.capacity} people · ${spotsLeft} ${spotsLeft === 1 ? 'spot' : 'spots'} left. Anyone past that joins the waitlist.`;
  // People who can't be picked again in "Invite friends", with why. The host sees everyone's reply.
  const locked: Record<string, string> = page.isHost
    ? {
        ...Object.fromEntries(page.pending.map((p) => [p.id, 'Invited'])),
        ...Object.fromEntries(page.notGoing.map((p) => [p.id, "Can't go"])),
        ...Object.fromEntries(page.waitlist.map((p) => [p.id, 'Waitlist'])),
        ...Object.fromEntries(page.going.map((p) => [p.id, 'Going'])),
      }
    : {
        ...Object.fromEntries(sentInvites.map((p) => [p.id, 'Invited'])),
        ...Object.fromEntries(participants.map((p) => [p.id, 'Going'])),
        // It's their event: they can't be invited to it.
        [page.host.id]: 'Host',
      };

  // Participants row: [Invite + people you invited] · You · friends · everyone else. People you
  // invited sit in the box (greyed until they're going), not again in the row.
  const goingIds = new Set(participants.map((p) => p.id));
  const invitedIds = new Set(sentInvites.map((p) => p.id));
  const others = participants.filter((p) => p.id !== userId && !invitedIds.has(p.id));
  const orderedParticipants = [
    ...participants.filter((p) => p.id === userId),
    ...others.filter((p) => friendIds.has(p.id)),
    ...others.filter((p) => !friendIds.has(p.id)),
  ].map((p) => ({ id: p.id, name: p.name, avatarUrl: p.avatar_url }));

  // Once it's over, "going" reads "went".
  const endMs = page.endsAt ? new Date(page.endsAt).getTime() : startMs;
  const ended = endMs !== null && endMs < Date.now();
  const removeButton = (p: Person) => (
    <Button
      label="Remove"
      variant="ghost"
      size="xs"
      onPress={() => setRemoving(p)}
      disabled={answering === p.id}
      accessibilityLabel={`Remove ${p.name} from the event`}
    />
  );
  // No end time set: it's happening until the host ends it (12 hours at most).
  const canEnd = page.isHost && published && started && !ended && !shownEnd(page.dateTime, page.endsAt);
  const endNow = async () => {
    setEnding(true);
    try {
      await endEvent(id);
      if (userId) setPage(await loadEventPage(id, userId));
      showNotice(`${page.title} has ended. It's in your archive now.`);
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'Could not end the event.');
    } finally {
      setEnding(false);
    }
  };
  // Replies stay open after the start now (until RSVP-by, or the end for public events).
  const repliesOpen = published && !ended && social?.rsvp_open !== false;
  // After it's over, the host and people who went can add someone who came.
  const canAddPast = published && ended && (page.isHost || confirmedGoing);
  const goingWord = ended ? 'went' : 'going';
  const goingTitle = ended ? 'Went' : 'Going';
  const goingNames = page.going.slice(0, 2).map((p) => p.name.split(' ')[0]);
  const othersGoing = page.going.length - goingNames.length;
  const guestSummary = [
    `${page.going.length} ${goingWord}`,
    page.pending.length ? `${page.pending.length} pending` : null,
    page.requests.length ? `${page.requests.length} asked to join` : null,
  ].filter(Boolean).join(' · ');
  const guestDetail = page.going.length
    ? `${goingNames.join(', ')}${othersGoing > 0 ? ` + ${othersGoing} more` : ''} ${goingWord}`
    : page.pending.length
      ? 'Waiting on replies'
      : published
        ? 'No one yet — share the invite link'
        : 'Guests show up here once it is published';

  return (
    <Screen
      // Back arrow slides away as you scroll down and returns when you scroll up.
      collapsingHeader={
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {backButton}
          {!page.isHost && published && (
            <EventMoreButton onReport={() => router.push(reportHref({ eventId: page.id, name: page.title }))} />
          )}
        </View>
      }
      footer={
        page.isHost ? (
          <>
            <View style={{ flex: 1 }}>
              <Button label="Edit event" onPress={edit} fullWidth />
            </View>
            <IconButton
              icon={<Icon name={{ ios: 'square.and.arrow.up', android: 'share' }} tone="accent" />}
              onPress={share}
              accessibilityLabel="Invite friends"
              variant="outline"
              disabled={!published}
            />
          </>
        ) : social ? (
          <GuestFooter
            title={page.title}
            social={social}
            busy={replying}
            onRespond={respond}
            onOpenAnswers={openAnswers}
            onLeave={() => setConfirmLeave(true)}
            ended={ended}
          />
        ) : undefined
      }
    >
      {!published && (
        <Card tone="sunken">
          <Text variant="body" tone="strong">Draft — only you can see this. Publish it from Edit event.</Text>
        </Card>
      )}
      {!!pastInvite && (
        <Card tone="sunken">
          <View style={{ gap: spacing.sm }}>
            <Text variant="body" tone="strong">{`${pastInvite.added_by} added you to this event. Did you go?`}</Text>
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <View style={{ flex: 1 }}>
                <Button label="Yes, I went" onPress={() => answerPast(true)} loading={answeringPast} fullWidth />
              </View>
              <View style={{ flex: 1 }}>
                <Button label="No" variant="secondary" onPress={() => answerPast(false)} disabled={answeringPast} fullWidth />
              </View>
            </View>
          </View>
        </Card>
      )}
      {canEnd && (
        <Card tone="sunken">
          <View style={{ gap: spacing.sm }}>
            <Text variant="body" tone="strong">Happening now. When it's over, end it so it moves to your archive.</Text>
            <Button label="End event" variant="outline" onPress={endNow} loading={ending} />
          </View>
        </Card>
      )}

      <View style={{ alignItems: 'center', gap: spacing.sm }}>
        <Text variant="display" align="center">{page.title}</Text>
        {/* Who's running it, prominently — guests may invite people, but it's the host's event. */}
        <Pressable
          onPress={() => openProfile(page.host.id)}
          accessibilityRole="link"
          accessibilityLabel={`Hosted by ${page.host.name}. Open their profile`}
          hitSlop={spacing.sm}
          style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}
        >
          <Avatar name={page.host.name} uri={page.host.avatar_url} size="smd" />
          <Text variant="heading">{page.host.name}</Text>
        </Pressable>
      </View>
      {page.coverUrl && <CoverImage uri={page.coverUrl} accessibilityLabel="Event cover" />}

      <Tabs
        variant="pills"
        tabs={[
          { key: 'details', label: 'Details' },
          { key: 'guests', label: `Guests · ${page.isHost ? page.going.length : (social?.going_count ?? participants.length)}`, badge: page.isHost ? page.requests.length : 0 },
          ...(showPhotos ? [{ key: 'photos' as const, label: `Photos · ${photos?.length ?? 0}`, badge: newPhotos.length }] : []),
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === 'details' && (
        <>
      <View style={{ gap: spacing.xs }}>
        <Text variant="eyebrow">When</Text>
        <Text variant="heading">{when.date}</Text>
        {!!when.time && <Text variant="body" tone="muted">{when.time}</Text>}
        {published && !!page.dateTime && (
          <View style={{ alignItems: 'flex-start', marginTop: spacing.sm }}>
            <Button
              label="Add to calendar"
              variant="secondary"
              size="sm"
              onPress={() =>
                addToCalendar({
                  title: page.title,
                  start: new Date(page.dateTime!),
                  end: shownEnd(page.dateTime, page.endsAt) ? new Date(shownEnd(page.dateTime, page.endsAt)!) : null,
                  location: page.location,
                }).catch(() => showNotice('Could not open your calendar.'))
              }
            />
          </View>
        )}
      </View>

      <Divider fullBleed />

      <View style={{ gap: spacing.xs }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Text variant="eyebrow">Where</Text>
          {/* Guests: the place changed recently (before it starts). */}
          {!page.isHost && placeRecentlyChanged && (
            <Tag label={`Updated ${timeAgo(page.locationUpdatedAt!)}`} variant="accent" />
          )}
        </View>
        <Text variant="heading">{placeLabel(page.locationType, page.location)}</Text>
        {directions && (
          <View style={{ alignItems: 'flex-start', marginTop: spacing.sm }}>
            <Button label="Directions" variant="secondary" size="sm" onPress={() => Linking.openURL(directions)} />
          </View>
        )}
        {page.locationType === 'online' &&
          (page.onlineLink ? (
            <View style={{ alignItems: 'flex-start', marginTop: spacing.sm }}>
              <Button label="Join" size="sm" onPress={() => Linking.openURL(page.onlineLink!)} />
            </View>
          ) : (
            <Text variant="small" tone="muted">
              {page.isHost ? 'No link yet. Add it in Edit event.' : 'The link shows here once you\'re going.'}
            </Text>
          ))}
        {/* Hosts: a nudge (never a block) to set the place, louder in the last 3 days. */}
        {page.isHost && published && page.locationType === 'place' && isPlaceTbc(page.location) && !started && (
          <Card tone={startsSoon ? 'sunken' : 'surface'}>
            <View style={{ gap: spacing.sm }}>
              <Text variant="bodyStrong">
                {startsSoon
                  ? `It starts ${relativeUntil(page.dateTime) ?? 'soon'} and the place isn't set yet.`
                  : 'Add the place when you know, so guests can plan.'}
              </Text>
              <View style={{ alignItems: 'flex-start' }}>
                <Button label="Add the place" variant="secondary" size="sm" onPress={edit} />
              </View>
            </View>
          </Card>
        )}
      </View>

      {/* How to pay: everyone sees the amount; the details only reach confirmed guests. */}
      {(asksPayment || !!page.payment) && (
        <>
          <Divider fullBleed />
          <View style={{ gap: spacing.sm }}>
            <Text variant="eyebrow">How to pay</Text>
            {!!page.cost && <Text variant="heading">{costLabel(page.cost)}</Text>}
            {page.payment ? (
              <>
                {!!page.payment.details && (
                  <Text variant="body" tone="strong" selectable>{page.payment.details}</Text>
                )}
                {page.payment.qrUrl && <PaymentQr uri={page.payment.qrUrl} />}
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
                  {!!page.payment.details && (
                    <Button label="Copy details" variant="secondary" size="sm" onPress={copyPayment} />
                  )}
                  {!page.isHost && (
                    <Button
                      label={iPaid ? "✓ You've paid" : "I've paid"}
                      variant={iPaid ? 'secondary' : 'primary'}
                      size="sm"
                      onPress={togglePaid}
                      loading={paying}
                    />
                  )}
                </View>
                <Text variant="small" tone="muted">
                  {page.isHost
                    ? "Only you and guests who are confirmed going see this. Tick who's paid in the Guests tab."
                    : 'Pay the host directly — not through Evlore.'}
                </Text>
              </>
            ) : (
              <Text variant="small" tone="muted">How to pay shows here once you're confirmed going.</Text>
            )}
          </View>
        </>
      )}

      {!page.isHost && social && <GuestStatus social={social} busy={replying} onRespond={respond} />}

      {published && (page.isHost || !!announcements?.length) && (
        <>
          <Divider fullBleed />
          <View style={{ gap: spacing.md }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm }}>
              <Text variant="eyebrow">{`Updates from the host${announcements?.length ? ` · ${announcements.length}` : ''}`}</Text>
              {page.isHost && (
                <Button label="Post update" variant="secondary" size="sm" onPress={() => router.push(announceHref(id))} />
              )}
            </View>
            {announcements?.length ? (
              announcements.map((a) => (
                <Card key={a.id}>
                  <View style={{ gap: spacing.sm }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                      <Avatar name={a.poster?.name ?? page.host.name} uri={a.poster?.avatar_url ?? page.host.avatar_url} size="sm" />
                      <View style={{ flex: 1 }}>
                        <Text variant="label" numberOfLines={1}>{a.poster?.name ?? page.host.name}</Text>
                        <Text variant="small" tone="subtle">{timeAgo(a.created_at)}</Text>
                      </View>
                      {page.isHost && (
                        <Button label="Delete" variant="ghost" size="xs" onPress={() => setDeletingAnnouncement(a)} />
                      )}
                    </View>
                    <LinkText variant="body" tone="strong">{a.content}</LinkText>
                  </View>
                </Card>
              ))
            ) : (
              <Text variant="small" tone="muted">
                Post changes, reminders or what to bring. Everyone who can see the event sees them here.
              </Text>
            )}
          </View>
        </>
      )}

      {!!page.notes && (
        <>
          <Divider fullBleed />
          <View style={{ gap: spacing.sm }}>
            <Text variant="eyebrow">Notes from the host</Text>
            <LinkText variant="body" tone="strong">{page.notes}</LinkText>
          </View>
        </>
      )}

      {/* Public events: tap a category or tag to see more like it in Explore. */}
      {page.visibility === 'public' && (page.categories.length > 0 || page.tags.length > 0) && (
        <>
          <Divider fullBleed />
          <View style={{ gap: spacing.sm }}>
            <Text variant="eyebrow">Find more like this</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
              {page.categories.map((c) => (
                <Chip key={c} label={categoryLabel(c)} onPress={() => router.navigate({ pathname: '/explore', params: { category: c } })} />
              ))}
              {page.tags.map((t) => (
                <Chip key={t} label={`#${t}`} onPress={() => router.navigate({ pathname: '/explore', params: { tag: t } })} />
              ))}
            </View>
          </View>
        </>
      )}

        </>
      )}

      {tab === 'guests' && (
        <>
      {published && !!page.inviteCode && (
        <Card>
          <View style={{ gap: spacing.sm }}>
            <Text variant="label">Invite link</Text>
            <Text variant="small" tone="muted" numberOfLines={1} selectable>{inviteLink(page.inviteCode)}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
              <Button label="Copy link" size="sm" onPress={copyLink} />
              <Button label="Share" variant="secondary" size="sm" onPress={share} />
              {page.isHost && <Button label="Reset link" variant="ghost" size="sm" onPress={() => setConfirmReset(true)} />}
            </View>
          </View>
        </Card>
      )}
      {page.isHost && (
        <View style={{ gap: spacing.lg }}>
          <Text variant="label">
            {page.capacity ? `${guestSummary} · ${page.going.length} of ${page.capacity} spots filled` : guestSummary}
          </Text>
          {page.requests.length > 0 && (
            <View style={{ gap: spacing.sm }}>
              <GuestGroup
                onOpen={openProfile}
                title="Asked to join"
                people={page.requests}
                action={(p) => (
                  <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                    <IconButton
                      icon={<Icon name={{ ios: 'checkmark', android: 'check' }} tone="onAccent" />}
                      onPress={() => answerRequest(p, true)}
                      accessibilityLabel={`Accept ${p.name}`}
                      variant="confirm"
                      disabled={answering === p.id}
                    />
                    <IconButton
                      icon={<Icon name={{ ios: 'xmark', android: 'close' }} />}
                      onPress={() => answerRequest(p, false)}
                      accessibilityLabel={`Decline ${p.name}`}
                      variant="bordered"
                      disabled={answering === p.id}
                    />
                  </View>
                )}
              />
              {social?.has_questions && (
                <View style={{ alignItems: 'flex-start' }}>
                  <Button label="See their answers" variant="ghost" size="sm" onPress={() => router.push(responsesHref(id))} />
                </View>
              )}
            </View>
          )}
          {/* The host lowered the limit below how many are going: ask them to remove some. */}
          {page.isHost && published && !ended && page.capacity !== null && page.going.length > page.capacity && (
            <Card tone="sunken">
              <Text variant="body" tone="strong">
                {`${page.going.length} people are going, but the limit is ${page.capacity}. Remove ${page.going.length - page.capacity} ${
                  page.going.length - page.capacity === 1 ? 'guest' : 'guests'
                } below, or raise the limit in Edit event. Nobody moves up from the waitlist until there's room.`}
              </Text>
            </Card>
          )}
          {asksPayment && page.going.length > 0 && (
            <Text variant="small" tone="muted">
              {`${page.going.filter((p) => page.paidIds.includes(p.id)).length} of ${page.going.length} paid`}
            </Text>
          )}
          <GuestGroup
            onOpen={openProfile}
            title={goingTitle}
            people={page.going}
            // Asking for payment: tick who's paid (guests can tick themselves too).
            action={
              asksPayment || !ended
                ? (p) => {
                    const paid = page.paidIds.includes(p.id);
                    return (
                      <View style={{ flexDirection: 'row', gap: spacing.xs }}>
                        {asksPayment && (
                          <Button
                            label={paid ? '✓ Paid' : 'Mark paid'}
                            variant={paid ? 'secondary' : 'ghost'}
                            size="xs"
                            onPress={() => toggleGuestPaid(p)}
                            disabled={answering === p.id}
                            accessibilityLabel={paid ? `${p.name} has paid. Tap to undo` : `Mark ${p.name} as paid`}
                          />
                        )}
                        {!ended && removeButton(p)}
                      </View>
                    );
                  }
                : undefined
            }
          />
          <GuestGroup
            onOpen={openProfile}
            title="Waitlist"
            people={page.waitlist}
            // Approving each guest: the host moves people up themselves when there's room.
            action={
              page.approveGuests || !ended
                ? (p) => (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
                      {!ended && removeButton(p)}
                      {page.approveGuests && (
                        <IconButton
                          icon={<Icon name={{ ios: 'checkmark', android: 'check' }} tone="onAccent" />}
                          onPress={() => letIn(p)}
                          accessibilityLabel={`Let ${p.name} in`}
                          variant="confirm"
                          disabled={answering === p.id}
                        />
                      )}
                    </View>
                  )
                : undefined
            }
          />
          <GuestGroup
            onOpen={openProfile}
            title="Invited, no reply yet"
            people={page.pending}
            // One person at a time, or everyone with "Remind all" below.
            action={
              repliesOpen
                ? (p) => (
                    <Button
                      label={reminded.has(p.id) ? 'Reminded' : 'Remind'}
                      variant={reminded.has(p.id) ? 'ghost' : 'secondary'}
                      size="xs"
                      onPress={() => remindOne(p)}
                      disabled={answering === p.id}
                      accessibilityLabel={`Remind ${p.name}`}
                    />
                  )
                : undefined
            }
          />
          {repliesOpen && page.pending.length > 1 && (
            <View style={{ alignItems: 'flex-start' }}>
              <Button
                label={`Remind all ${page.pending.length}`}
                variant="secondary"
                size="sm"
                onPress={remind}
                loading={reminding}
                disabled={reminding}
              />
            </View>
          )}
          <GuestGroup onOpen={openProfile} title="Can't go" people={page.notGoing} />
          {/* Declined or removed: the host can change their mind until the event ends. */}
          <GuestGroup
            onOpen={openProfile}
            title="Declined or removed"
            people={page.declined}
            action={
              published && !ended
                ? (p) => (
                    <Button
                      label="Let in"
                      variant="secondary"
                      size="xs"
                      onPress={() => letBack(p)}
                      disabled={answering === p.id}
                      accessibilityLabel={`Let ${p.name} back in`}
                    />
                  )
                : undefined
            }
          />
          {!page.going.length && !page.waitlist.length && !page.pending.length && !page.notGoing.length && !page.requests.length && (
            <Text variant="body" tone="muted">{guestDetail}</Text>
          )}
        </View>
      )}
      {/* Hosts invite friends straight from the event page, like guests can. */}
      {page.isHost && published && (
        <Button
          label={ended ? 'Add someone who came' : 'Invite friends'}
          icon={<Icon name={{ ios: 'person.badge.plus', android: 'person_add' }} size="sm" tone="accent" />}
          variant="secondary"
          onPress={openInvites}
          fullWidth
        />
      )}

      {page.isHost && !!responses?.questions.length && (
        <Card onPress={() => router.push(responsesHref(id))} accessibilityLabel="Questionnaire responses">
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
            <View style={{ flex: 1, gap: spacing.xxs }}>
              <Text variant="label">{`Responses · ${responses.guests.length}`}</Text>
              <Text variant="small" tone="subtle">Summary, each guest's answers, export</Text>
            </View>
            {responses.guests.some((g) => g.flags.length) && (
              <Tag label={`${responses.guests.filter((g) => g.flags.length).length} need attention`} variant="danger" />
            )}
            <Chevron direction="right" tone="subtle" />
          </View>
        </Card>
      )}

      {!page.isHost && social && (
        <View style={{ gap: spacing.sm }}>
          {participants.length > 0 ? (
            // You're going: see everyone who's going.
            <View style={{ gap: spacing.md }}>
              <Text variant="eyebrow">{`${goingTitle} · ${participants.length}`}</Text>
              <ParticipantGrid
                people={orderedParticipants.slice(0, PREVIEW_COUNT)}
                meId={userId}
                onPressPerson={openProfile}
                more={{ count: orderedParticipants.length - PREVIEW_COUNT, onPress: () => setAllGoingOpen(true) }}
                leading={
                  <InvitedBox
                    onPressPerson={openProfile}
                    people={sentInvites.slice(0, PREVIEW_COUNT).map((p) => ({
                      id: p.id,
                      name: p.name,
                      avatarUrl: p.avatar_url,
                      dimmed: !goingIds.has(p.id),
                    }))}
                    inviteButton={
                      (ended ? canAddPast : canInvite) && (
                        <ActionTile
                          label={ended ? 'Add' : 'Invite'}
                          button={
                            <IconButton
                              icon={<Icon name={{ ios: 'person.badge.plus', android: 'person_add' }} tone="accent" />}
                              onPress={openInvites}
                              accessibilityLabel={ended ? 'Add someone who came' : 'Invite friends'}
                              variant="outline"
                            />
                          }
                        />
                      )
                    }
                  />
                }
              />
            </View>
          ) : (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
              {social.followed_going.length > 0 && (
                <AvatarStack people={social.followed_going.map((p) => ({ id: p.id, name: p.name, avatarUrl: p.avatar_url }))} />
              )}
              <Text variant="label" tone="muted">{socialLine(social, ended)}</Text>
            </View>
          )}
        </View>
      )}

        </>
      )}

      {tab === 'photos' && (
        <>
      {published && (!!photos?.length || wentOrHosting) && (
        <>
          <View style={{ gap: spacing.md }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                <Text variant="eyebrow">{`Photos · ${photos?.length ?? 0}`}</Text>
                {newPhotos.length > 0 && <Tag label={`${newPhotos.length} new`} variant="accent" />}
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              {newPhotos.length > 0 && (
                <Button label="Keep all" variant="secondary" size="sm" onPress={() => keepPhotos()} />
              )}
              {canAddPhotos && (
                <Button
                  label={
                    addingPhotos?.total
                      ? `Adding ${Math.min(addingPhotos.done + 1, addingPhotos.total)} of ${addingPhotos.total}…`
                      : 'Add photos'
                  }
                  variant="secondary"
                  size="sm"
                  onPress={addPhotos}
                  loading={!!addingPhotos && !addingPhotos.total}
                  disabled={!!addingPhotos}
                />
              )}
              </View>
            </View>
            {photos?.length ? (
              <CoverGrid
                items={photos.map((p) => ({
                  id: p.id,
                  title: 'Photo',
                  coverUrl: p.url,
                  // Host reviewing: who added each new photo.
                  tag:
                    p.uploaderId === userId
                      ? 'Yours'
                      : page.isHost && !p.reviewed
                        ? `New · ${p.uploader?.name.split(' ')[0] ?? 'Guest'}`
                        : undefined,
                }))}
                onPress={(photoId) => setViewerIndex(photos.findIndex((p) => p.id === photoId))}
              />
            ) : (
              <Text variant="small" tone="muted">No photos yet. Add the first ones.</Text>
            )}
          </View>
        </>
      )}

        </>
      )}

      <PhotoViewer
        photos={photos ?? []}
        index={viewerIndex}
        onClose={() => setViewerIndex(null)}
        canDelete={(p) => p.uploaderId === userId || page.isHost}
        onDelete={removePhoto}
        canReport={(p) => p.uploaderId !== userId}
        onReport={(p) => {
          setViewerIndex(null);
          router.push(reportHref({ eventId: page.id, photo: p.url, name: page.title }));
        }}
        canKeep={(p) => page.isHost && !p.reviewed}
        onKeep={keepAndNext}
        credit={(p) => (page.isHost && !p.reviewed ? (p.uploader ?? { name: 'a guest' }) : null)}
      />

      <InviteFriendsDialog
        visible={inviteOpen}
        userId={userId}
        selected={[]}
        title={ended ? 'Add someone who came' : 'Invite friends'}
        intro={ended ? "They'll be asked if they went. Once they say yes, it's in their archive and they can add photos." : capacityLine}
        locked={locked}
        onClose={() => setInviteOpen(false)}
        onDone={async (people) => {
          setInviteOpen(false);
          const ids = people.map((p) => p.id).filter((pid) => !locked[pid]);
          if (!ids.length || !userId) return;
          if (ended) {
            try {
              const n = await addToPastEvent(id, ids);
              loadMySentInvites(id, userId).then(setSentInvites).catch(() => {});
              showNotice(n ? `Asked ${n} ${n === 1 ? 'person' : 'people'} if they came.` : 'Nobody new to ask.');
            } catch (e) {
              showNotice(e instanceof Error ? e.message : 'Could not add them.');
            }
            return;
          }
          try {
            await inviteToEvent(id, userId, ids);
            loadMySentInvites(id, userId).then(setSentInvites).catch(() => {});
            // The host's Guests card counts them as pending straight away.
            if (page.isHost) loadEventPage(id, userId).then(setPage).catch(() => {});
            showNotice(`Invited ${ids.length} ${ids.length === 1 ? 'person' : 'people'}.`);
          } catch (e) {
            showNotice(e instanceof Error ? e.message : 'Could not send the invites.');
          }
        }}
      />

      <Dialog
        visible={confirmReset}
        onClose={() => setConfirmReset(false)}
        title="Reset the invite link?"
        message="The old link stops working, so anyone who has it can't use it to join. People already in stay in."
        actions={
          <>
            <Button label="Keep" variant="secondary" size="sm" onPress={() => setConfirmReset(false)} />
            <Button label="Reset link" variant="danger" size="sm" onPress={resetLink} />
          </>
        }
      />

      <Dialog
        visible={!!deletingAnnouncement}
        onClose={() => setDeletingAnnouncement(null)}
        title="Delete this update?"
        message="Guests won't see it on the event page any more."
        actions={
          <>
            <Button label="Keep" variant="secondary" size="sm" onPress={() => setDeletingAnnouncement(null)} />
            <Button label="Delete" variant="danger" size="sm" onPress={removeAnnouncement} />
          </>
        }
      />

      <Dialog
        visible={confirmLeave}
        onClose={() => setConfirmLeave(false)}
        title="Leave this event?"
        message={[
          social?.waitlist_count
            ? 'Your spot goes to the next person on the waitlist.'
            : "The host will see that you can't make it.",
          myPhotoCount
            ? `The ${myPhotoCount === 1 ? 'photo' : `${myPhotoCount} photos`} you added to the event will be deleted.`
            : null,
        ]
          .filter(Boolean)
          .join(' ')}
        actions={
          <>
            <Button label="Stay" variant="secondary" size="sm" onPress={() => setConfirmLeave(false)} />
            <Button
              label="Leave event"
              variant="danger"
              size="sm"
              onPress={leave}
            />
          </>
        }
      />

      <Dialog
        visible={!!removing}
        onClose={() => setRemoving(null)}
        title={`Remove ${removing?.name.split(' ')[0] ?? 'them'} from the event?`}
        message="They come off the guest list and can't join again. Photos they added to the album are deleted. They'll get a notification."
        actions={
          <>
            <Button label="Keep" variant="secondary" size="sm" onPress={() => setRemoving(null)} />
            <Button label="Remove" variant="danger" size="sm" onPress={confirmRemove} />
          </>
        }
      />

      <Dialog
        visible={allGoingOpen}
        onClose={() => setAllGoingOpen(false)}
        title={`${goingTitle} · ${participants.length}`}
        actions={<Button label="Done" onPress={() => setAllGoingOpen(false)} fullWidth />}
      >
        {/* Virtualised: only the rows on screen are drawn, however big the event. */}
        <FlatList
          style={{ maxHeight: sizes.guestListMax }}
          data={orderedParticipants}
          keyExtractor={(p) => p.id}
          contentContainerStyle={{ gap: spacing.sm }}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => {
                setAllGoingOpen(false);
                openProfile(item.id);
              }}
              accessibilityRole="button"
              accessibilityLabel={item.name}
            >
              <PersonRow name={item.id === userId ? `${item.name} (you)` : item.name} avatarUrl={item.avatarUrl} />
            </Pressable>
          )}
        />
      </Dialog>

    </Screen>
  );
}

function GuestGroup({
  title,
  people,
  onOpen,
  action,
}: {
  title: string;
  people: Person[];
  onOpen: (id: string) => void;
  /** e.g. Accept / Decline on requests. */
  action?: (p: Person) => ReactNode;
}) {
  const [showAll, setShowAll] = useState(false);
  if (!people.length) return null;
  const shown = showAll ? people : people.slice(0, PREVIEW_COUNT);
  return (
    <View style={{ gap: spacing.sm }}>
      <Text variant="eyebrow">{`${title} · ${people.length}`}</Text>
      {shown.map((p) => (
        <PersonRow
          key={p.id}
          onPress={() => onOpen(p.id)}
          name={p.name}
          avatarUrl={p.avatar_url}
          subtitle={p.username ? `@${p.username}` : undefined}
          action={action?.(p)}
        />
      ))}
      {people.length > shown.length && (
        <View style={{ alignItems: 'flex-start' }}>
          <Button label={`Show all ${people.length}`} variant="ghost" size="sm" onPress={() => setShowAll(true)} />
        </View>
      )}
    </View>
  );
}


type GuestProps = {
  social: EventSocial;
  busy: boolean;
  onRespond: (status: RsvpStatus | null) => void;
  onOpenAnswers: () => void;
};

/**
 * Pinned button for guests (design 4c): I'm going (or Ask to join, when the host approves
 * each guest), then You're going / Requested (menu).
 */
function GuestFooter({
  title,
  social,
  busy,
  onRespond,
  onOpenAnswers,
  onLeave,
  ended,
}: GuestProps & { title: string; onLeave: () => void; ended: boolean }) {
  const status = social.my_status;
  const waitlisted = status === 'yes' && social.my_waitlist_rank > 0;

  if (status === 'removed') {
    return (
      <View style={{ flex: 1, justifyContent: 'center' }}>
        <Text variant="label" tone="muted" align="center">{removedText(title)}</Text>
      </View>
    );
  }

  // Declined, or still waiting when requests closed: the same words either way.
  if (status === 'refused' || (status === 'requested' && !social.rsvp_open)) {
    return (
      <View style={{ flex: 1, justifyContent: 'center' }}>
        <Text variant="label" tone="muted" align="center">{requestNotAcceptedText(title)}</Text>
      </View>
    );
  }

  if (!social.rsvp_open && status !== 'yes') {
    return (
      <View style={{ flex: 1, justifyContent: 'center' }}>
        <Text variant="label" tone="muted" align="center">RSVPs for this event have closed</Text>
      </View>
    );
  }

  return (
    <>
      <View style={{ flex: 1 }}>
        {status === 'yes' ? (
          <GoingButton
            label={waitlisted ? `Waitlisted · #${social.my_waitlist_rank}` : ended ? 'You went' : "You're going"}
            hasQuestions={social.has_questions}
            busy={busy}
            onOpenAnswers={onOpenAnswers}
            // Once it has ended, going is final (leaving would delete your photos and archive post).
            onLeave={ended && !waitlisted ? undefined : onLeave}
          />
        ) : status === 'requested' ? (
          <GoingButton
            label="Requested · waiting for the host"
            leaveLabel="Cancel request"
            hasQuestions={social.has_questions}
            busy={busy}
            onOpenAnswers={onOpenAnswers}
            onLeave={() => onRespond(null)}
          />
        ) : (
          <Button label={social.needs_approval ? 'Ask to join' : "I'm going"} onPress={() => onRespond('yes')} loading={busy} fullWidth />
        )}
      </View>
    </>
  );
}

/** "You're going": darkens the screen and offers Leave event · Edit response · Cancel. */
function GoingButton({
  label,
  leaveLabel = 'Leave event',
  hasQuestions,
  busy,
  onOpenAnswers,
  onLeave,
}: {
  label: string;
  leaveLabel?: string;
  hasQuestions: boolean;
  busy: boolean;
  onOpenAnswers: () => void;
  /** Leave out to hide "Leave event" (after the event has ended). */
  onLeave?: () => void;
}) {
  const anchorRef = useRef<ComponentRef<typeof View>>(null);
  const [anchor, setAnchor] = useState<MenuAnchor | null>(null);
  const [open, setOpen] = useState(false);

  const openMenu = () =>
    anchorRef.current?.measureInWindow((x, y, width, height) => {
      setAnchor({ x, y, width, height });
      setOpen(true);
    });

  return (
    <View ref={anchorRef} collapsable={false}>
      <Button label={label} variant="soft" onPress={openMenu} disabled={busy} fullWidth />
      <DropdownMenu
        visible={open}
        onClose={() => setOpen(false)}
        anchor={anchor}
        direction="up"
        items={[
          ...(onLeave ? [{ label: leaveLabel, onPress: onLeave, tone: 'danger' as const }] : []),
          // Greyed out when the event has no questionnaire (nothing to edit).
          { label: 'Edit response', onPress: onOpenAnswers, disabled: !hasQuestions },
          { label: 'Cancel', onPress: () => {} },
        ]}
      />
    </View>
  );
}

/** Your current reply on the page, with ways to change it. */
function GuestStatus({ social, busy, onRespond }: Omit<GuestProps, 'onOpenAnswers'>) {
  const status = social.my_status;
  // Going / asked to join: the footer covers editing answers, leaving and cancelling.
  if (!status || status === 'yes' || status === 'requested' || status === 'refused' || status === 'removed') return null;

  // ("maybe" is no longer accepted; anything else here is a "no".)
  const line = 'You left this event';

  return (
    <Card tone="sunken">
      <View style={{ gap: spacing.sm }}>
        <Text variant="bodyStrong">{line}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
          {status === 'no' && (
            <Button label="Undo" variant="ghost" size="sm" onPress={() => onRespond(null)} disabled={busy} />
          )}
        </View>
      </View>
    </Card>
  );
}

/** ··· on someone else's event: Report event. */
function EventMoreButton({ onReport }: { onReport: () => void }) {
  const anchorRef = useRef<ComponentRef<typeof View>>(null);
  const [anchor, setAnchor] = useState<MenuAnchor | null>(null);
  const [open, setOpen] = useState(false);

  const openMenu = () =>
    anchorRef.current?.measureInWindow((x, y, width, height) => {
      setAnchor({ x, y, width, height });
      setOpen(true);
    });

  return (
    <View ref={anchorRef} collapsable={false}>
      <IconButton icon={<Text variant="heading">···</Text>} onPress={openMenu} accessibilityLabel="More options" variant="ghost" />
      <DropdownMenu
        visible={open}
        onClose={() => setOpen(false)}
        anchor={anchor}
        align="right"
        items={[
          { label: 'Report event', onPress: onReport, tone: 'danger' },
          { label: 'Cancel', onPress: () => {} },
        ]}
      />
    </View>
  );
}
