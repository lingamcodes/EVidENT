import type { Href } from 'expo-router';

import type { QuestionType } from '@/components/questionnaire/types';
import type { Database } from './database.types';
import { markDataChanged } from './freshness';
import { supabase } from './supabase';

export type RsvpStatus = Database['public']['Enums']['rsvp_status'];

/**
 * Link to the "You're going" / questionnaire screen. Cast because the dev
 * server's generated route list sometimes lags behind new files.
 */
export const rsvpHref = (eventId: string) => `/events/${eventId}/rsvp` as Href;

export type RsvpResult = { status: RsvpStatus | null; waitlisted: boolean; waitlist_rank: number | null };

/**
 * The only way the app writes RSVPs. The database enforces visibility, the
 * RSVP-by deadline, start time, capacity (waitlist) and promotes from the waitlist.
 * Pass null to clear ("Undo").
 */
export async function setRsvp(eventId: string, status: RsvpStatus | null): Promise<RsvpResult> {
  const { data, error } = await supabase.rpc('set_rsvp', {
    p_event_id: eventId,
    // null = clear; the generated type doesn't mark the parameter nullable.
    p_status: status as RsvpStatus,
  });
  if (error) throw error;
  markDataChanged();
  return data as unknown as RsvpResult;
}

export type FollowedPerson = { id: string; name: string; avatar_url: string | null };

export type EventSocial = {
  going_count: number;
  waitlist_count: number;
  followed_going_count: number;
  followed_going: FollowedPerson[];
  /** 'removed': the host took you off the guest list (you can't join again). */
  my_status: RsvpStatus | 'removed' | null;
  my_waitlist_rank: number;
  rsvp_open: boolean;
  has_questions: boolean;
  /** The host approves each guest (and didn't pick you by name; invite links still ask): "Ask to join". */
  needs_approval: boolean;
};

/** Counts, "people you follow going" and your own RSVP — null if you can't see the event. */
export async function loadEventSocial(eventId: string): Promise<EventSocial | null> {
  const { data, error } = await supabase.rpc('get_event_social', { p_event_id: eventId });
  if (error) throw error;
  return (data as unknown as EventSocial | null) ?? null;
}

/** Everyone going, if you're going yourself (or hosting); otherwise empty. */
export async function loadParticipants(eventId: string): Promise<FriendGoing[]> {
  const { data, error } = await supabase.rpc('get_event_participants', { p_event_id: eventId });
  if (error) throw error;
  return (data as unknown as FriendGoing[]) ?? [];
}

/** "Rachel, Dev + 6 you follow are going" / "43 going" — or "went" once it's over. */
export function socialLine(social: EventSocial, ended = false) {
  const names = social.followed_going.slice(0, 2).map((p) => p.name.split(' ')[0]);
  const others = social.followed_going_count - names.length;
  const verb = ended ? 'went' : social.followed_going_count === 1 ? 'is going' : 'are going';
  if (names.length) return `${names.join(', ')}${others > 0 ? ` + ${others} you follow` : ''} ${verb}`;
  if (ended) return social.going_count ? `${social.going_count} went` : 'No one went';
  return social.going_count ? `${social.going_count} going` : 'Be the first to say yes';
}

export type FriendGoing = { id: string; name: string; avatar_url: string | null };

export type GoingEvent = {
  event_id: string;
  title: string;
  date_time: string | null;
  ends_at: string | null;
  location: string | null;
  cover_image: string | null;
  host_id: string;
  host_name: string;
  host_username: string | null;
  host_avatar_url: string | null;
  waitlisted: boolean;
  going_count: number;
  /** People you follow who are going: the count, and up to 3 of them. */
  friends_going: number;
  friends_going_people: FriendGoing[];
};

export async function loadMyGoing(): Promise<GoingEvent[]> {
  const { data, error } = await supabase.rpc('get_my_going');
  if (error) throw error;
  return (data as unknown as GoingEvent[]) ?? [];
}

export type MyInvite = {
  event_id: string;
  title: string;
  date_time: string | null;
  location: string | null;
  cover_image: string | null;
  inviter_name: string;
  inviter_avatar_url: string | null;
  /** RSVP deadline, if the host set one. */
  rsvp_by: string | null;
  host_name: string;
  host_username: string | null;
  /** When you were invited — for the unseen-invites badge. */
  invited_at: string;
  friends_going: number;
  friends_going_people: FriendGoing[];
  has_questions: boolean;
  my_status: RsvpStatus | null;
};

export async function loadMyInvites(): Promise<MyInvite[]> {
  const { data, error } = await supabase.rpc('get_my_invites');
  if (error) throw error;
  return (data as unknown as MyInvite[]) ?? [];
}

/* ── Questionnaire (guest side) ──────────────────────────────────────── */

export type GuestQuestion = {
  id: string;
  text: string;
  type: QuestionType;
  options: { id: string; label: string }[];
};

export async function loadQuestions(eventId: string): Promise<GuestQuestion[]> {
  const { data, error } = await supabase
    .from('event_questions')
    .select('id, text, type, position, event_question_options(id, label, position)')
    .eq('event_id', eventId)
    .order('position');
  if (error) throw error;
  return (data ?? []).map((q) => ({
    id: q.id,
    text: q.text,
    type: q.type as QuestionType,
    options: [...(q.event_question_options ?? [])].sort((a, b) => a.position - b.position).map(({ id, label }) => ({ id, label })),
  }));
}

/** Per question: chosen option ids, the short-text answer, and follow-up text per option (allergies). */
export type Answers = Record<string, { optionIds: string[]; text: string; optionText: Record<string, string> }>;

export async function loadMyAnswers(eventId: string, userId: string): Promise<Answers> {
  const { data: rsvp } = await supabase.from('rsvps').select('id').eq('event_id', eventId).eq('user_id', userId).maybeSingle();
  if (!rsvp) return {};
  const { data, error } = await supabase.from('rsvp_answers').select('question_id, option_id, text_answer').eq('rsvp_id', rsvp.id);
  if (error) throw error;

  const answers: Answers = {};
  for (const row of data ?? []) {
    const a = (answers[row.question_id] ??= { optionIds: [], text: '', optionText: {} });
    if (row.option_id) {
      a.optionIds.push(row.option_id);
      if (row.text_answer) a.optionText[row.option_id] = row.text_answer;
    } else if (row.text_answer) {
      a.text = row.text_answer;
    }
  }
  return answers;
}

function answersPayload(questions: GuestQuestion[], answers: Answers) {
  return questions.flatMap((q) => {
    const a = answers[q.id];
    if (!a) return [];
    if (q.type === 'short') return a.text.trim() ? [{ question_id: q.id, text_answer: a.text.trim() }] : [];
    return a.optionIds.map((optionId) => ({
      question_id: q.id,
      option_id: optionId,
      text_answer: a.optionText[optionId]?.trim() ?? '',
    }));
  });
}

/**
 * Accepting an event with a questionnaire: answers + "yes" in one step. You're only
 * going (or waitlisted) once this succeeds — the database rejects incomplete answers.
 */
export async function rsvpWithAnswers(eventId: string, questions: GuestQuestion[], answers: Answers): Promise<RsvpResult> {
  const { data, error } = await supabase.rpc('rsvp_with_answers', {
    p_event_id: eventId,
    p_answers: answersPayload(questions, answers),
  });
  if (error) throw error;
  markDataChanged();
  return data as unknown as RsvpResult;
}

/** Editing answers after you're already going. */
export async function saveAnswers(eventId: string, questions: GuestQuestion[], answers: Answers) {
  const { error } = await supabase.rpc('save_rsvp_answers', {
    p_event_id: eventId,
    p_answers: answersPayload(questions, answers),
  });
  if (error) throw error;
  markDataChanged();
}

/** Every question answered (choice questions need a pick; short text needs words). */
export function missingAnswers(questions: GuestQuestion[], answers: Answers) {
  return questions.filter((q) => {
    const a = answers[q.id];
    return q.type === 'short' ? !a?.text.trim() : !a?.optionIds.length;
  }).length;
}

/** Host approval: accept (going, or the waitlist if full) or decline someone's request. */
export async function respondToJoinRequest(eventId: string, userId: string, accept: boolean): Promise<void> {
  const { error } = await supabase.rpc('respond_to_join_request', { p_event: eventId, p_user: userId, p_accept: accept });
  if (error) throw error;
  markDataChanged();
}

/** Host: nudge everyone invited who hasn't replied. Returns how many were reminded. */
export async function remindPending(eventId: string): Promise<number> {
  const { data, error } = await supabase.rpc('remind_pending', { p_event: eventId });
  if (error) throw error;
  return Number(data ?? 0);
}

/** Host: remind one person who was invited and hasn't replied (no limit). */
export async function remindGuest(eventId: string, userId: string) {
  const { error } = await supabase.rpc('remind_guest', { p_event: eventId, p_user: userId });
  if (error) throw error;
}

/** Host approving each guest: move someone from the waitlist to going (needs a free spot). */
export async function letInFromWaitlist(eventId: string, userId: string): Promise<void> {
  const { error } = await supabase.rpc('let_in_from_waitlist', { p_event: eventId, p_user: userId });
  if (error) throw error;
  markDataChanged();
}

/**
 * After an event: the host, or someone who went, adds people who came (e.g. a friend who only got
 * Evlore later). They're asked "Did you go?". Returns how many were asked.
 */
export async function addToPastEvent(eventId: string, userIds: string[]): Promise<number> {
  const { data, error } = await supabase.rpc('add_to_past_event', { p_event: eventId, p_people: userIds });
  if (error) throw error;
  markDataChanged();
  return (data as number | null) ?? 0;
}

/** Someone added you to this (ended) event and you haven't said if you went: who. Else null. */
export async function loadPastInvite(eventId: string): Promise<{ added_by: string } | null> {
  const { data, error } = await supabase.rpc('get_past_invite', { p_event: eventId });
  if (error) throw error;
  return (data as { added_by: string } | null) ?? null;
}

/** Your answer: went (it's an event you went to) or not (the invite goes). */
export async function answerPastEvent(eventId: string, went: boolean): Promise<void> {
  const { error } = await supabase.rpc('answer_past_event', { p_event: eventId, p_went: went });
  if (error) throw error;
  markDataChanged();
}

/**
 * Host changed their mind about someone they declined or removed: they're going (or on the
 * waitlist if it's full) and get "You're in!".
 */
export async function letBackIn(eventId: string, userId: string): Promise<void> {
  const { error } = await supabase.rpc('let_back_in', { p_event: eventId, p_user: userId });
  if (error) throw error;
  markDataChanged();
}

/** Host: take someone off the guest list (going or waitlisted). They can't join again unless the host lets them back in. */
export async function removeGuest(eventId: string, userId: string): Promise<void> {
  const { error } = await supabase.rpc('remove_guest', { p_event: eventId, p_user: userId });
  if (error) throw error;
  markDataChanged();
}

/** What a removed guest sees. */
export const removedText = (title: string) => `The host took you off the guest list for ${title}`;

/** What a guest sees once a request was declined, or wasn't answered in time. */
export const requestNotAcceptedText = (title: string) => `Your request for ${title} wasn't accepted`;
