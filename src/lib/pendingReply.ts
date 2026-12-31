/**
 * The invite screen's Accept / Join / Ask to join / Decline, handed to the event page, which
 * sends it (questions, calendar clash, approval, waitlist all in one place).
 *
 * Kept in memory, never in the link: a "reply=yes" link could make someone RSVP just by
 * opening it. Only the invite screen sets it, for one event, and it's used once within a minute.
 */
type Reply = 'yes' | 'no';

let pending: { eventId: string; answer: Reply; at: number } | null = null;
const MAX_AGE_MS = 60_000;

export function setPendingReply(eventId: string, answer: Reply) {
  pending = { eventId, answer, at: Date.now() };
}

/** The reply for this event, if the invite screen just sent one (and forgets it). */
export function takePendingReply(eventId: string): Reply | null {
  const p = pending;
  if (!p || p.eventId !== eventId || Date.now() - p.at > MAX_AGE_MS) return null;
  pending = null;
  return p.answer;
}
