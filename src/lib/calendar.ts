// The phone's own calendar (Apple / Google). The legacy API is the one that works in Expo Go.
import * as Calendar from 'expo-calendar/legacy';
import { Alert, Platform } from 'react-native';

import { formatTime } from './format';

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
