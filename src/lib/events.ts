import * as Linking from 'expo-linking';

import type { Question, QuestionType } from '@/components/questionnaire/types';
import { sizes } from '@/theme/tokens';
import { CATEGORIES, effectiveCategories, suggestCategories, type CategoryKey } from './categories';
import { combineDateAndTime, shownEnd } from './format';
import { pickAndUploadImage, THUMB_WIDTH } from './images';
import { markDataChanged } from './freshness';
import { supabase } from './supabase';

export type Person = { id: string; name: string; username: string | null; avatar_url: string | null };

export type Coords = { latitude: number; longitude: number };

/** Where an event happens: a place (with a map pin) or online (a link). */
export type LocationType = 'place' | 'online';

/** A place typed as not known yet: "TBC", "TBA", "To be confirmed / announced". */
export const isPlaceTbc = (location: string | null | undefined) =>
  !!location && /^\s*(tbc|tba|to be (confirmed|announced|decided))\.?\s*$/i.test(location);

/** What to show for "where" anywhere: the place, "Online", or "Place to be confirmed". */
export const placeLabel = (type: LocationType | string | null | undefined, location: string | null | undefined) =>
  type === 'online' ? 'Online' : !location || isPlaceTbc(location) ? 'Place to be confirmed' : location;

/** Everything the create/edit form holds. Dates are split into day + time like the design. */
export type EventForm = {
  id?: string;
  inviteCode?: string;
  status: 'draft' | 'published';
  title: string;
  coverUrl: string | null;
  multiDay: boolean;
  startDate: Date | null;
  startTime: Date | null;
  endDate: Date | null;
  endTime: Date | null;
  rsvpByOn: boolean;
  rsvpByDate: Date | null;
  rsvpByTime: Date | null;
  locationType: LocationType;
  location: string;
  /** Exact spot for the Planner map: found by the phone from `location`, pin draggable. */
  coords: Coords | null;
  /** Online events: the link guests join with (shown only to the host and guests going). */
  onlineLink: string;
  mapLink: string;
  visibility: 'public' | 'private';
  /** Public: limit or unlimited. */
  capacityMode: 'limit' | 'unlimited';
  capacity: string;
  /** Private: guests may invite others, up to maxPax. */
  allowGuestInvites: boolean;
  maxPax: string;
  /** People ask to join and the host accepts each one (people the host invites skip it). */
  approveGuests: boolean;
  invitees: Person[];
  questions: Question[] | null;
  notes: string;
  /**
   * Categories the host ticked (true) or unticked (false). Untouched ones follow the
   * suggestions from the title / notes / place (src/lib/categories.ts). Public only.
   */
  categoryChoices: Partial<Record<CategoryKey, boolean>>;
  /** The host's own tags (lowercase, ≤ 3). Public only. */
  tags: string[];
  /**
   * How to pay (optional): the amount shows to everyone; the details and PayNow QR only
   * to the host and guests confirmed going. Nothing is paid through Evlore.
   */
  payOn: boolean;
  payAmount: string;
  payDetails: string;
  /** Storage path in the private 'event-payments' bucket. */
  payQrPath: string | null;
  /** Something to show for the QR in the form (a signed URL). */
  payQrPreview: string | null;
};

/**
 * Event form tabs: Basic leaves out the advanced settings (payment, questionnaire, notes,
 * own tags). Categories are in both, so Basic events still show in Explore's categories.
 */
export type FormMode = 'basic' | 'advanced';

/** Any advanced setting filled in (the form then opens on Advanced). */
export const usesAdvancedSettings = (f: EventForm) =>
  f.payOn || !!f.questions?.length || !!f.notes.trim() || f.tags.length > 0;

/** What a Basic save sends: the form with every advanced setting cleared. */
export const withoutAdvancedSettings = (f: EventForm): EventForm => ({
  ...f,
  payOn: false,
  payAmount: '',
  payDetails: '',
  payQrPath: null,
  payQrPreview: null,
  questions: null,
  notes: '',
  tags: [],
});

export const emptyEventForm = (): EventForm => ({
  status: 'draft',
  title: '',
  coverUrl: null,
  multiDay: false,
  startDate: null,
  startTime: null,
  endDate: null,
  endTime: null,
  rsvpByOn: false,
  rsvpByDate: null,
  rsvpByTime: null,
  locationType: 'place',
  location: '',
  coords: null,
  onlineLink: '',
  mapLink: '',
  visibility: 'public',
  capacityMode: 'unlimited',
  capacity: '',
  allowGuestInvites: false,
  maxPax: '',
  approveGuests: true,
  invitees: [],
  questions: null,
  notes: '',
  categoryChoices: {},
  tags: [],
  payOn: false,
  payAmount: '',
  payDetails: '',
  payQrPath: null,
  payQrPreview: null,
});

/** Categories the form will save, given what's typed and what the host ticked. */
export function formCategories(form: EventForm): CategoryKey[] {
  if (form.visibility !== 'public') return [];
  const place = form.locationType === 'place' ? form.location : '';
  return effectiveCategories(suggestCategories(form.title, form.notes, place), form.categoryChoices);
}

/** "12", "12.5", "$8" → 8; null if it isn't a usable amount. */
export function parseCost(text: string) {
  const v = text.replace(/[$\s,]/g, '');
  if (!/^\d{1,5}(\.\d{1,2})?$/.test(v)) return null;
  return Number(v);
}

/* ── Form ⇄ database ─────────────────────────────────────────────────── */

export function startsAt(form: EventForm) {
  return form.startDate && form.startTime ? combineDateAndTime(form.startDate, form.startTime) : form.startDate;
}

export function endsAt(form: EventForm) {
  if (!form.endTime) return null;
  const day = form.multiDay ? form.endDate : form.startDate;
  return day ? combineDateAndTime(day, form.endTime) : null;
}

/** RSVP deadline; with no time picked it means the end of that day. */
function rsvpBy(form: EventForm) {
  if (!form.rsvpByOn || !form.rsvpByDate) return null;
  if (form.rsvpByTime) return combineDateAndTime(form.rsvpByDate, form.rsvpByTime);
  const endOfDay = new Date(form.rsvpByDate);
  endOfDay.setHours(23, 59, 0, 0);
  return endOfDay;
}

/**
 * RSVP-by later than the event's start. Checked live and blocks both Publish and
 * Save draft (the database rejects it too).
 */
export function rsvpByConflict(form: EventForm): string | undefined {
  const start = startsAt(form);
  const rsvp = rsvpBy(form);
  if (!start || !rsvp) return undefined;
  // Start time not picked yet: only a later *day* is a clear conflict.
  if (!form.startTime) {
    const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    return day(rsvp) > day(start) ? 'RSVP-by must be before the event starts' : undefined;
  }
  if (rsvp <= start) return undefined;
  return form.rsvpByTime || rsvp.toDateString() !== start.toDateString()
    ? 'RSVP-by must be before the event starts'
    : 'RSVP-by is the same day as the event — pick a time before it starts';
}

function capacity(form: EventForm) {
  const raw = form.visibility === 'public'
    ? form.capacityMode === 'limit' ? form.capacity : ''
    : form.allowGuestInvites ? form.maxPax : '';
  const n = parseInt(raw, 10);
  return Number.isFinite(n) ? n : null;
}

export type FormErrors = Partial<Record<'title' | 'start' | 'end' | 'rsvpBy' | 'location' | 'capacity' | 'questions' | 'cost', string>>;

/** An online event's meeting link that isn't a usable link (checked for drafts too). */
export function onlineLinkProblem(form: EventForm) {
  return form.locationType === 'online' && form.onlineLink.trim() && !/^https:\/\/\S+$/.test(normaliseLink(form.onlineLink))
    ? 'Paste the full meeting link (https://…)'
    : undefined;
}

/** Checks run before Publish. Save draft only needs a title (and a usable link if any). */
export function validateForPublish(form: EventForm): FormErrors {
  const errors: FormErrors = {};
  const start = startsAt(form);
  const end = endsAt(form);

  if (!form.title.trim()) errors.title = 'Give your event a name';
  if (!form.startDate || !form.startTime) errors.start = 'Pick a start date and time';
  if (form.multiDay && !form.endDate) errors.end = 'Pick an end date';
  if (start && end && end <= start) errors.end = 'Ends before it starts';
  if (form.rsvpByOn && !form.rsvpByDate) errors.rsvpBy = 'Pick an RSVP-by date, or switch it off';
  const rsvpConflict = rsvpByConflict(form);
  if (rsvpConflict) errors.rsvpBy = rsvpConflict;
  // A place needs its name; online and "to be confirmed" never block publishing.
  if (form.locationType === 'place' && !form.location.trim()) errors.location = 'Where is it? (Not sure yet? Type TBC.)';
  const linkProblem = onlineLinkProblem(form);
  if (linkProblem) errors.location = linkProblem;

  const cap = capacity(form);
  const wantsCap = form.visibility === 'public' ? form.capacityMode === 'limit' : form.allowGuestInvites;
  if (wantsCap && (!cap || cap < 1)) errors.capacity = 'Enter a number of at least 1';

  if (form.payOn && form.payAmount.trim() && !parseCost(form.payAmount)) errors.cost = 'Enter the amount, e.g. 5 or 12.50';
  else if (form.payOn && !form.payDetails.trim() && !form.payQrPath) errors.cost = 'Add how to pay: a PayNow number, a note or a QR code';

  if (form.questions?.some((q) => !q.text.trim())) errors.questions = 'Every question needs text';
  else if (form.questions?.some((q) => q.type !== 'short' && q.options.filter((o) => o.label.trim()).length === 0)) {
    errors.questions = 'Choice questions need at least one option';
  }
  return errors;
}

function toPayload(form: EventForm, status: 'draft' | 'published') {
  const event = {
    id: form.id ?? '',
    title: form.title.trim(),
    description: form.notes.trim(),
    date_time: startsAt(form)?.toISOString() ?? '',
    ends_at: endsAt(form)?.toISOString() ?? '',
    rsvp_by: rsvpBy(form)?.toISOString() ?? '',
    location_type: form.locationType,
    location: form.locationType === 'online' ? 'Online' : form.location.trim(),
    map_link: form.locationType === 'place' ? form.mapLink.trim() : '',
    // Only with a place typed; a pin without a place isn't saved.
    location_lat: form.locationType === 'place' && form.location.trim() && !isPlaceTbc(form.location) && form.coords ? String(form.coords.latitude) : '',
    location_lng: form.locationType === 'place' && form.location.trim() && !isPlaceTbc(form.location) && form.coords ? String(form.coords.longitude) : '',
    online_link: form.locationType === 'online' ? normaliseLink(form.onlineLink) : '',
    cover_image: form.coverUrl ?? '',
    capacity: capacity(form)?.toString() ?? '',
    visibility: form.visibility,
    status,
    allow_guest_invites: form.visibility === 'private' && form.allowGuestInvites,
    // Private events always approve guests' invites (the switch is hidden there).
    approve_guests: form.visibility === 'private' ? true : form.approveGuests,
    // Private events never show in Explore: no categories or tags for them.
    categories: formCategories(form),
    tags: form.visibility === 'public' ? form.tags : [],
    cost: form.payOn ? (parseCost(form.payAmount)?.toString() ?? '') : '',
    // Nothing to say yet (a draft): no payment row.
    payment: form.payOn && (form.payDetails.trim() || form.payQrPath) ? { details: form.payDetails.trim(), qr_path: form.payQrPath ?? '' } : null,
  };
  const questions = (form.questions ?? []).map((q) => ({
    id: q.id,
    text: q.text.trim(),
    type: q.type,
    important: q.important,
    options: q.type === 'short' ? [] : q.options.filter((o) => o.label.trim()).map((o) => ({ id: o.id, label: o.label.trim() })),
  }));
  return { event, questions };
}

/* ── Reads ───────────────────────────────────────────────────────────── */

/**
 * Every events column the app reads. invite_code isn't readable directly (only via
 * get_invite_code, for people allowed to invite), so never select '*' from events.
 */
const EVENT_COLUMNS =
  'allow_guest_invites, approve_guests, capacity, categories, cost, cover_image, created_at, date_time, description, ends_at, external_chat_link, host_id, id, location, location_lat, location_lng, location_type, location_updated_at, map_link, rsvp_by, status, tags, title, updated_at, visibility';

/** A short-lived link to a payment QR code (private bucket: host + confirmed guests only). */
export async function paymentQrUrl(path: string): Promise<string | null> {
  const { data } = await supabase.storage.from('event-payments').createSignedUrl(path, 60 * 60);
  return data?.signedUrl ?? null;
}

/** Host picks a PayNow QR screenshot; returns its storage path (or null if cancelled). */
export function pickAndUploadPaymentQr(userId: string, eventKey: string) {
  return pickAndUploadImage({
    bucket: 'event-payments',
    path: `${userId}/${eventKey}-${Date.now()}.jpg`,
    aspect: [1, 1],
    width: 900,
    quality: 0.85,
  });
}

/** Guest: "I've paid" (or undo). */
export async function markPaid(eventId: string, paid: boolean) {
  const { error } = await supabase.rpc('mark_paid', { p_event: eventId, p_paid: paid });
  if (error) throw error;
  markDataChanged();
}

/** Host: tick / untick someone as paid. */
export async function setGuestPaid(eventId: string, userId: string, paid: boolean) {
  const { error } = await supabase.rpc('set_guest_paid', { p_event: eventId, p_user: userId, p_paid: paid });
  if (error) throw error;
  markDataChanged();
}

/** The invite code, if you may invite people (host, or a guest allowed to); else null. */
export async function loadInviteCode(eventId: string): Promise<string | null> {
  const { data, error } = await supabase.rpc('get_invite_code', { p_event: eventId });
  if (error) throw error;
  return (data as string | null) ?? null;
}

export async function loadEventForm(id: string): Promise<EventForm> {
  const [{ data: event, error }, { data: questionRows }, { data: inviteRows }, { data: code }] = await Promise.all([
    supabase.from('events').select(`${EVENT_COLUMNS}, event_links(url), event_payments(details, qr_path)`).eq('id', id).single(),
    supabase
      .from('event_questions')
      .select('id, text, type, image_url, important, position, event_question_options(id, label, position)')
      .eq('event_id', id)
      .order('position'),
    supabase.from('event_invites').select('users!event_invites_invitee_id_fkey(id, name, username, avatar_url)').eq('event_id', id),
    supabase.rpc('get_invite_code', { p_event: id }),
  ]);
  if (error) throw error;

  const start = event.date_time ? new Date(event.date_time) : null;
  // An automatic end (no end time set) loads as none.
  const realEnd = shownEnd(event.date_time, event.ends_at);
  const end = realEnd ? new Date(realEnd) : null;
  const rsvp = event.rsvp_by ? new Date(event.rsvp_by) : null;
  const multiDay = !!(start && end && start.toDateString() !== end.toDateString());
  const isPrivate = event.visibility !== 'public';

  const questions: Question[] = (questionRows ?? []).map((q) => ({
    id: q.id,
    text: q.text,
    type: q.type as QuestionType,
    hasPhoto: !!q.image_url,
    important: q.important,
    options: [...(q.event_question_options ?? [])]
      .sort((a, b) => a.position - b.position)
      .map((o) => ({ id: o.id, label: o.label })),
  }));

  return {
    id: event.id,
    inviteCode: (code as string | null) ?? undefined,
    status: event.status as EventForm['status'],
    title: event.title,
    coverUrl: event.cover_image,
    multiDay,
    startDate: start,
    startTime: start,
    endDate: multiDay ? end : null,
    endTime: end,
    rsvpByOn: !!rsvp,
    rsvpByDate: rsvp,
    rsvpByTime: rsvp,
    locationType: event.location_type as LocationType,
    location: event.location_type === 'place' ? (event.location ?? '') : '',
    coords: coordsOf(event.location_lat, event.location_lng),
    onlineLink: event.event_links?.url ?? '',
    mapLink: event.map_link ?? '',
    visibility: isPrivate ? 'private' : 'public',
    capacityMode: !isPrivate && event.capacity ? 'limit' : 'unlimited',
    capacity: !isPrivate && event.capacity ? String(event.capacity) : '',
    allowGuestInvites: event.allow_guest_invites,
    maxPax: isPrivate && event.capacity ? String(event.capacity) : '',
    approveGuests: event.approve_guests,
    invitees: (inviteRows ?? []).map((r) => r.users).filter((u): u is Person => !!u),
    questions: questions.length ? questions : null,
    notes: event.description ?? '',
    // A saved event keeps its categories (every one is the host's choice from here on);
    // one saved without any still gets suggestions.
    categoryChoices: event.categories.length
      ? Object.fromEntries(CATEGORIES.map((c) => [c.key, event.categories.includes(c.key)]))
      : {},
    tags: event.tags,
    payOn: !!event.event_payments || (event.cost !== null && Number(event.cost) > 0),
    payAmount: event.cost !== null && Number(event.cost) > 0 ? String(Number(event.cost)) : '',
    payDetails: event.event_payments?.details ?? '',
    payQrPath: event.event_payments?.qr_path ?? null,
    payQrPreview: event.event_payments?.qr_path ? await paymentQrUrl(event.event_payments.qr_path) : null,
  };
}

export type MyEvent = {
  id: string;
  title: string;
  date_time: string | null;
  location: string | null;
  location_type: string;
  cover_image: string | null;
  status: string;
  visibility: string;
  goingCount: number;
  /** Invited (or joined by link) but no reply yet. */
  pendingCount: number;
};

export async function loadMyEvents(userId: string): Promise<MyEvent[]> {
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from('events')
    .select('id, title, date_time, ends_at, location, location_type, cover_image, status, visibility')
    .eq('host_id', userId)
    // Drafts, and events that haven't finished yet (ongoing ones still count).
    .or(`status.eq.draft,date_time.is.null,date_time.gte.${now},ends_at.gte.${now}`)
    .order('created_at', { ascending: false });
  if (error) throw error;
  if (!data.length) return [];

  // As host you can read your events' RSVPs and invites directly.
  const ids = data.map((e) => e.id);
  const [{ data: rsvps }, { data: invites }] = await Promise.all([
    supabase.from('rsvps').select('event_id, user_id, status, waitlist_position').in('event_id', ids),
    supabase.from('event_invites').select('event_id, invitee_id').in('event_id', ids),
  ]);
  const replied = new Set((rsvps ?? []).map((r) => `${r.event_id}:${r.user_id}`));

  return data.map((e) => ({
    ...e,
    goingCount: (rsvps ?? []).filter((r) => r.event_id === e.id && r.status === 'yes' && r.waitlist_position === null).length,
    pendingCount: (invites ?? []).filter((i) => i.event_id === e.id && !replied.has(`${e.id}:${i.invitee_id}`)).length,
  }));
}

/** Friends you can invite (accepted friends, not organisations). */
export async function loadFriends(userId: string): Promise<Person[]> {
  const { data, error } = await supabase
    .from('follows')
    .select('users!follows_target_id_fkey!inner(id, name, username, avatar_url, account_type)')
    .eq('follower_id', userId)
    .eq('status', 'accepted')
    .eq('users.account_type', 'individual');
  if (error) throw error;
  return (data ?? [])
    .map((r) => r.users)
    .filter((u): u is NonNullable<typeof u> => !!u)
    .map(({ id, name, username, avatar_url }) => ({ id, name, username, avatar_url }));
}

/**
 * People who follow you but aren't your friends — for an org, its followers. Shown as
 * "Suggested" in Invite friends. Newest followers first, up to 500.
 */
export async function loadFollowerSuggestions(userId: string): Promise<Person[]> {
  const { data, error } = await supabase
    .from('follows')
    .select('users!follows_follower_id_fkey!inner(id, name, username, avatar_url)')
    .eq('target_id', userId)
    .eq('status', 'accepted')
    .order('created_at', { ascending: false })
    .limit(500);
  if (error) throw error;
  return (data ?? [])
    .map((r) => r.users)
    .filter((u): u is NonNullable<typeof u> => !!u)
    .map(({ id, name, username, avatar_url }) => ({ id, name, username, avatar_url }));
}

/** People you've invited to an event (as a guest you can only see your own invites). */
export async function loadMySentInvites(eventId: string, userId: string): Promise<Person[]> {
  const { data, error } = await supabase
    .from('event_invites')
    .select('invitee:users!event_invites_invitee_id_fkey(id, name, username, avatar_url)')
    .eq('event_id', eventId)
    .eq('invited_by', userId)
    .order('created_at');
  if (error) throw error;
  return (data ?? []).map((r) => r.invitee).filter((u): u is Person => !!u);
}

/** Invite people as a guest (public events when you're going, or private ones that allow it). */
export async function inviteToEvent(eventId: string, userId: string, inviteeIds: string[]) {
  if (!inviteeIds.length) return;
  const { error } = await supabase
    .from('event_invites')
    // Someone else may have invited them already: skip those instead of failing.
    .upsert(
      inviteeIds.map((invitee_id) => ({ event_id: eventId, invitee_id, invited_by: userId })),
      { onConflict: 'event_id,invitee_id', ignoreDuplicates: true },
    );
  if (error) throw error;
  markDataChanged();
}

export type EventPage = {
  id: string;
  title: string;
  status: 'draft' | 'published';
  visibility: string;
  dateTime: string | null;
  endsAt: string | null;
  locationType: LocationType;
  location: string | null;
  coords: Coords | null;
  /** Only filled for the host and confirmed guests (the database hides it from others). */
  onlineLink: string | null;
  /** When a published event's place last changed (guests see "Place updated"). */
  locationUpdatedAt: string | null;
  mapLink: string | null;
  coverUrl: string | null;
  notes: string | null;
  capacity: number | null;
  /** Private events: guests may invite people too. */
  allowGuestInvites: boolean;
  /** People ask to join; the host accepts each one. */
  approveGuests: boolean;
  /** null unless you may invite people (host, or a guest allowed to). */
  inviteCode: string | null;
  categories: string[];
  tags: string[];
  /** The amount to pay (public); null / 0 = no payment asked. */
  cost: number | null;
  /** How to pay — only for the host and guests confirmed going (null for everyone else). */
  payment: { details: string | null; qrUrl: string | null } | null;
  /** Guests who said they've paid (the host sees all; a guest only themselves). */
  paidIds: string[];
  host: Person;
  isHost: boolean;
  going: Person[];
  /** Said yes after the event filled up, in waitlist order. */
  waitlist: Person[];
  notGoing: Person[];
  /** Invited (or joined by link) but no RSVP yet. */
  pending: Person[];
  /** Asked to join (host approval), oldest first. Only the host sees these. */
  requests: Person[];
};

/**
 * Everything the event page (design 11a) shows. RLS decides what comes back:
 * the host sees every RSVP and invite; a guest only their own.
 */
export async function loadEventPage(id: string, viewerId: string): Promise<EventPage> {
  const [{ data: event, error }, { data: rsvpRows }, { data: inviteRows }, { data: codeData }] = await Promise.all([
    supabase
      .from('events')
      .select(`${EVENT_COLUMNS}, event_links(url), event_payments(details, qr_path), host:users!events_host_id_fkey(id, name, username, avatar_url)`)
      .eq('id', id)
      .single(),
    supabase
      .from('rsvps')
      .select('status, waitlist_position, paid_at, user:users!rsvps_user_id_fkey(id, name, username, avatar_url)')
      .eq('event_id', id),
    supabase.from('event_invites').select('invitee:users!event_invites_invitee_id_fkey(id, name, username, avatar_url)').eq('event_id', id),
    supabase.rpc('get_invite_code', { p_event: id }),
  ]);
  if (error) throw error;
  const inviteCode = (codeData as string | null) ?? null;

  const rsvps = (rsvpRows ?? []).filter((r): r is typeof r & { user: Person } => !!r.user);
  const byStatus = (status: string) =>
    rsvps.filter((r) => r.status === status && r.waitlist_position === null).map((r) => r.user);
  const waitlist = rsvps
    .filter((r) => r.waitlist_position !== null)
    .sort((a, b) => (a.waitlist_position ?? 0) - (b.waitlist_position ?? 0))
    .map((r) => r.user);
  const replied = new Set(rsvps.map((r) => r.user.id));
  const pending = (inviteRows ?? [])
    .map((r) => r.invitee)
    .filter((u): u is Person => !!u && !replied.has(u.id));

  return {
    id: event.id,
    title: event.title,
    status: event.status as EventPage['status'],
    visibility: event.visibility,
    dateTime: event.date_time,
    endsAt: event.ends_at,
    locationType: event.location_type as LocationType,
    location: event.location,
    coords: coordsOf(event.location_lat, event.location_lng),
    onlineLink: event.event_links?.url ?? null,
    locationUpdatedAt: event.location_updated_at,
    mapLink: event.map_link,
    coverUrl: event.cover_image,
    notes: event.description,
    capacity: event.capacity,
    allowGuestInvites: event.allow_guest_invites,
    approveGuests: event.approve_guests,
    inviteCode,
    categories: event.categories,
    tags: event.tags,
    cost: event.cost === null ? null : Number(event.cost),
    payment: event.event_payments
      ? {
          details: event.event_payments.details,
          qrUrl: event.event_payments.qr_path ? await paymentQrUrl(event.event_payments.qr_path) : null,
        }
      : null,
    paidIds: rsvps.filter((r) => !!r.paid_at).map((r) => r.user.id),
    host: event.host as Person,
    isHost: event.host_id === viewerId,
    going: byStatus('yes'),
    waitlist,
    notGoing: byStatus('no'),
    pending,
    requests: byStatus('requested'),
  };
}

/** Opens the host's map link, or searches the address in the phone's maps. */
/** Google Maps (app if installed, else the website), searching for what's typed so far. */
export function googleMapsSearchUrl(query: string) {
  const q = query.trim();
  return q
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`
    : 'https://www.google.com/maps';
}

export const coordsOf = (lat: number | null, lng: number | null): Coords | null =>
  lat !== null && lng !== null ? { latitude: lat, longitude: lng } : null;

/**
 * Directions in Google Maps (its app if installed — iPhone too — else the browser): the
 * host's own link if given, else the exact spot, else a search for the place's name.
 */
export function directionsUrl(page: Pick<EventPage, 'mapLink' | 'location' | 'coords' | 'locationType'>) {
  if (page.locationType !== 'place') return null;
  if (isPlaceTbc(page.location) && !page.mapLink) return null;
  if (page.mapLink) return /^https?:\/\//.test(page.mapLink) ? page.mapLink : `https://${page.mapLink}`;
  if (page.coords) {
    return `https://www.google.com/maps/dir/?api=1&destination=${page.coords.latitude},${page.coords.longitude}`;
  }
  if (page.location) return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(page.location)}`;
  return null;
}

/** "zoom.us/j/123" → "https://zoom.us/j/123"; keeps full links as they are. */
export function normaliseLink(link: string) {
  const v = link.trim();
  if (!v) return '';
  return /^https?:\/\//i.test(v) ? v.replace(/^http:/i, 'https:') : `https://${v}`;
}

/* ── Writes ──────────────────────────────────────────────────────────── */

/** Saves event + questionnaire in one transaction, then syncs the host's invites. Returns the event id. */
export async function saveEvent(form: EventForm, status: 'draft' | 'published', userId: string) {
  const { event, questions } = toPayload(form, status);
  const { data: id, error } = await supabase.rpc('save_event', { p_event: event, p_questions: questions });
  if (error) throw error;

  await syncInvites(id, form.invitees, userId);
  markDataChanged();
  return id;
}

async function syncInvites(eventId: string, invitees: Person[], userId: string) {
  const { data: existing, error } = await supabase
    .from('event_invites')
    .select('invitee_id, invited_by')
    .eq('event_id', eventId);
  if (error) throw error;

  const wanted = new Set(invitees.map((p) => p.id));
  const had = new Set((existing ?? []).map((r) => r.invitee_id));

  const toAdd = invitees.filter((p) => !had.has(p.id)).map((p) => ({ event_id: eventId, invitee_id: p.id, invited_by: userId }));
  // Only remove people this host invited directly; guests' invites and link-joins stay.
  const toRemove = (existing ?? [])
    .filter((r) => !wanted.has(r.invitee_id) && r.invited_by === userId)
    .map((r) => r.invitee_id)
    .filter((id) => id !== userId);

  if (toAdd.length) {
    const { error: addError } = await supabase.from('event_invites').insert(toAdd);
    if (addError) throw addError;
  }
  if (toRemove.length) {
    const { error: removeError } = await supabase
      .from('event_invites')
      .delete()
      .eq('event_id', eventId)
      .in('invitee_id', toRemove);
    if (removeError) throw removeError;
  }
}

/**
 * Once a published event has started it can't be deleted for everyone: "Delete" then
 * removes it from your own profile and Archive (delete_from_archive) instead.
 */
export function hasStarted(form: EventForm) {
  const start = startsAt(form);
  return form.status === 'published' && !!start && start <= new Date();
}

export async function deleteEvent(id: string) {
  const { data, error } = await supabase.from('events').delete().eq('id', id).select('id');
  if (error) throw error;
  // The rules refuse silently (e.g. it started while the form was open).
  if (!data.length) throw new Error("This event couldn't be deleted. It may have just started.");
  markDataChanged();
}

/** Cover cropped to a square, 1600 × 1600 JPEG at 75% (~250–450 KB). */
export function pickAndUploadCover(userId: string) {
  return pickAndUploadImage({
    bucket: 'event-covers',
    path: `${userId}/${Date.now()}.m.jpg`,
    aspect: sizes.coverRatio,
    width: 1600,
    quality: 0.75,
    thumbWidth: THUMB_WIDTH,
  });
}

/* ── Invite links ────────────────────────────────────────────────────── */

/** A new code for your invite link (the host's event link, or a guest's own) — the old link stops working. */
/** Host: "End event" — it's over now (moves it to the archive). */
export async function endEvent(eventId: string) {
  const { error } = await supabase.rpc('end_event', { p_event: eventId });
  if (error) throw error;
  markDataChanged();
}

export async function resetInviteCode(eventId: string): Promise<string> {
  const { data, error } = await supabase.rpc('reset_invite_code', { p_event: eventId });
  if (error) throw error;
  markDataChanged();
  return data as string;
}

export function inviteLink(code: string) {
  const base = process.env.EXPO_PUBLIC_INVITE_BASE_URL?.replace(/\/$/, '');
  return base ? `${base}/invite/${code}` : Linking.createURL(`/invite/${code}`);
}

/** Accepts a full invite link or a bare code; returns the code or null. */
export function parseInviteCode(input: string) {
  const match = input.trim().match(/invite\/([A-Za-z0-9]+)/) ?? input.trim().match(/^([A-Za-z0-9]{6,})$/);
  return match ? match[1].toUpperCase() : null;
}

/**
 * Search box: the invite code if what's typed is an invite link ("…/invite/A1B2C3D4E5F6",
 * any site or the app's own link) or a bare 12-character code; else null (a normal search).
 * Stricter than parseInviteCode, so names and words are never mistaken for codes.
 */
export function inviteCodeInSearch(input: string) {
  const text = input.trim();
  const link = text.match(/invite\/([A-Za-z0-9]{6,})/);
  if (link) return link[1].toUpperCase();
  return /^[0-9A-Fa-f]{12}$/.test(text) && /\d/.test(text) ? text.toUpperCase() : null;
}

export type InvitePreview = {
  title: string;
  host_name: string;
  host_avatar_url: string | null;
  date_time: string | null;
  ends_at: string | null;
  location: string | null;
  cover_image: string | null;
  visibility: string;
  /** Who shared the link, when it wasn't the host. */
  invited_by_name: string | null;
};

export async function getInvitePreview(code: string): Promise<InvitePreview | null> {
  const { data, error } = await supabase.rpc('get_invite_preview', { code });
  if (error) throw error;
  return (data as InvitePreview | null) ?? null;
}

/**
 * Where you stand with an invite's event; event_id only when you're already involved.
 * action: what the invite screen offers before you reply. accept = the host's link or the
 * host picked you (Accept / Decline, straight in); ask = a guest's link and the host approves
 * (always for private events); join = a guest's link to a public event without approval.
 */
export type InviteStatus = {
  status: 'hosting' | 'going' | 'waitlist' | 'requested' | 'refused' | 'removed' | 'declined' | 'invited' | 'none';
  event_id: string | null;
  action: 'accept' | 'ask' | 'join' | null;
};

export async function getInviteStatus(code: string): Promise<InviteStatus> {
  const { data, error } = await supabase.rpc('get_invite_status', { p_code: code });
  if (error) throw error;
  return (data as InviteStatus | null) ?? { status: 'none', event_id: null, action: null };
}

export async function joinByCode(code: string): Promise<string> {
  const { data, error } = await supabase.rpc('join_event_by_code', { code });
  if (error) throw error;
  markDataChanged();
  return data;
}
