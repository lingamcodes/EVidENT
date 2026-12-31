// The phone's own calendar (Apple / Google). The legacy API is the one that works in Expo Go.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Calendar from 'expo-calendar/legacy';
import { Alert, Platform } from 'react-native';

import { colors } from '@/theme/tokens';
import { formatTime, shownEnd } from './format';
import { isFirm, type PlannerEvent } from './planner';
import { supabase } from './supabase';

/** Events with no end time are treated as this long. */
const DEFAULT_LENGTH_MS = 2 * 60 * 60 * 1000;

type EventTimes = { title: string; start: Date; end?: Date | null; location?: string | null; notes?: string | null; url?: string };

/**
 * "Add to calendar": opens the phone's own new-event sheet, filled in, so the person
 * reviews and saves it themselves. A one-off copy — later changes don't follow it.
 * No calendar permission needed.
 */
export async function addToCalendar(e: EventTimes) {
  await Calendar.createEventInCalendarAsync({
    title: e.title,
    startDate: e.start,
    endDate: e.end ?? new Date(e.start.getTime() + DEFAULT_LENGTH_MS),
    location: e.location ?? undefined,
    notes: [e.notes, e.url].filter(Boolean).join('\n\n') || undefined,
    url: Platform.OS === 'ios' ? e.url : undefined,
  });
}

/**
 * Titles of things already in the phone's calendar that overlap this event (all-day
 * items and the event itself, if it was added, are ignored). Reads on the phone only —
 * nothing is uploaded. Asks for calendar access the first time; if refused, finds nothing.
 */
export async function findClashes(e: EventTimes): Promise<{ title: string; start: Date }[]> {
  try {
    let { status, canAskAgain } = await Calendar.getCalendarPermissionsAsync();
    if (status !== 'granted' && canAskAgain) ({ status } = await Calendar.requestCalendarPermissionsAsync());
    if (status !== 'granted') return [];
    const end = e.end ?? new Date(e.start.getTime() + DEFAULT_LENGTH_MS);
    const calendars = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);
    if (!calendars.length) return [];
    const found = await Calendar.getEventsAsync(calendars.map((c) => c.id), e.start, end);
    return found
      .filter((c) => !c.allDay)
      .filter((c) => new Date(c.startDate) < end && new Date(c.endDate) > e.start)
      .filter((c) => c.title.trim().toLowerCase() !== e.title.trim().toLowerCase())
      .map((c) => ({ title: c.title || 'Something', start: new Date(c.startDate) }));
  } catch {
    return [];
  }
}

/**
 * Before "I'm going": if the phone's calendar has something at the same time, ask
 * "You have CS2040 Lecture at 7pm. Still going?". Resolves true to carry on.
 */
export async function confirmNoClash(e: EventTimes): Promise<boolean> {
  const clashes = await findClashes(e);
  if (!clashes.length) return true;
  const [first, ...rest] = clashes;
  const what = `${first.title} at ${formatTime(first.start)}${rest.length ? ` and ${rest.length} more` : ''}`;
  return new Promise((resolve) =>
    Alert.alert('You have something on', `${what} in your calendar. Still going?`, [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: "I'm going", onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) }),
  );
}

/* ── Sync to the phone's calendar ──────────────────────────────────────
 * One-way: everything you're hosting or going to goes into an "Evlore" calendar on
 * the phone. Each sync adds new events, updates changed ones and removes ones you're
 * no longer going to. Which phone event belongs to which Evlore event is kept on the
 * phone (AsyncStorage) — nothing is uploaded. */

const CALENDAR_TITLE = 'Evlore';
/** The calendar's name before the app was renamed (2026-12): adopted and renamed. */
const OLD_CALENDAR_TITLE = 'Evident';
const storageKey = (userId: string) => `evident.calendarSync.${userId}`;
/** Synced window: recent past (so a just-finished event isn't yanked) to a year ahead. */
const SYNC_PAST_MS = 30 * 24 * 60 * 60 * 1000;
const SYNC_AHEAD_MS = 365 * 24 * 60 * 60 * 1000;

/** Evlore event → its phone event, and when it ends (so old ones aren't treated as removed). */
type SyncState = { calendarId?: string; events: Record<string, string>; ends?: Record<string, string> };

async function readState(userId: string): Promise<SyncState> {
  try {
    const raw = await AsyncStorage.getItem(storageKey(userId));
    return raw ? (JSON.parse(raw) as SyncState) : { events: {} };
  } catch {
    return { events: {} };
  }
}

/** The phone's "Evlore" calendar, made the first time. */
async function evidentCalendar(state: SyncState): Promise<string> {
  const calendars = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);
  const existing =
    calendars.find((c) => c.id === state.calendarId) ??
    calendars.find((c) => c.title === CALENDAR_TITLE && c.allowsModifications) ??
    calendars.find((c) => c.title === OLD_CALENDAR_TITLE && c.allowsModifications);
  if (existing) {
    // Made before the rename: give it the new name rather than starting a second calendar.
    if (existing.title === OLD_CALENDAR_TITLE) {
      await Calendar.updateCalendarAsync(existing.id, { title: CALENDAR_TITLE }).catch(() => {});
    }
    return existing.id;
  }
  const source =
    Platform.OS === 'ios'
      ? (await Calendar.getDefaultCalendarAsync()).source
      : { isLocalAccount: true, name: CALENDAR_TITLE, type: Calendar.SourceType.LOCAL };
  return Calendar.createCalendarAsync({
    title: CALENDAR_TITLE,
    name: CALENDAR_TITLE,
    color: colors.accent,
    entityType: Calendar.EntityTypes.EVENT,
    sourceId: Platform.OS === 'ios' ? source.id : undefined,
    source,
    ownerAccount: 'personal',
    accessLevel: Calendar.CalendarAccessLevel.OWNER,
  });
}

/**
 * Sync your Evlore events into the phone's "Evlore" calendar. Asks for calendar
 * access if needed; returns null if it was refused, else how many events are synced.
 */
export async function syncToPhoneCalendar(userId: string): Promise<number | null> {
  let { status, canAskAgain } = await Calendar.getCalendarPermissionsAsync();
  if (status !== 'granted' && canAskAgain) ({ status } = await Calendar.requestCalendarPermissionsAsync());
  if (status !== 'granted') return null;

  const now = Date.now();
  const { data, error } = await supabase.rpc('get_planner', {
    p_from: new Date(now - SYNC_PAST_MS).toISOString(),
    p_to: new Date(now + SYNC_AHEAD_MS).toISOString(),
  });
  if (error) throw error;
  const mine = ((data as unknown as PlannerEvent[]) ?? []).filter((e) => isFirm(e.status));

  const state = await readState(userId);
  const calendarId = await evidentCalendar(state);
  const next: SyncState = { calendarId, events: {}, ends: {} };
  const windowStart = new Date(now - SYNC_PAST_MS);

  // Keep what's done even if one event fails, so the next sync doesn't duplicate.
  let failed = 0;
  try {
    for (const e of mine) {
      const start = new Date(e.date_time);
      next.ends![e.id] = shownEnd(e.date_time, e.ends_at) ?? e.date_time;
      const details = {
        title: e.title,
        startDate: start,
        endDate: shownEnd(e.date_time, e.ends_at) ? new Date(shownEnd(e.date_time, e.ends_at)!) : new Date(start.getTime() + DEFAULT_LENGTH_MS),
        location: e.location ?? '',
        notes: e.status === 'hosting' ? 'Hosting · from Evlore' : 'Going · from Evlore',
      };
      const known = state.calendarId === calendarId ? state.events[e.id] : undefined;
      let deviceId: string | null = null;
      if (known) {
        try {
          deviceId = await Calendar.updateEventAsync(known, details);
        } catch {
          deviceId = null; // deleted on the phone: add it again
        }
      }
      try {
        next.events[e.id] = deviceId ?? (await Calendar.createEventAsync(calendarId, details));
      } catch {
        failed++;
        if (known) next.events[e.id] = known; // keep the link; retry next time
      }
    }

    // No longer hosting / going (or deleted): take them off the phone.
    if (state.calendarId === calendarId) {
      for (const [eventId, deviceId] of Object.entries(state.events)) {
        if (next.events[eventId] || mine.some((e) => e.id === eventId)) continue;
        // Ended before the synced window: it just isn't fetched any more — keep it on the
        // phone (and stop tracking it). Otherwise you left it, or it was deleted: remove.
        const ended = state.ends?.[eventId];
        if (ended && new Date(ended) < windowStart) continue;
        await Calendar.deleteEventAsync(deviceId).catch(() => {});
      }
    }
  } finally {
    await AsyncStorage.setItem(storageKey(userId), JSON.stringify(next));
  }
  if (failed) throw new Error(`Synced ${mine.length - failed} of ${mine.length} events. Tap Sync to try the rest again.`);
  return mine.length;
}
