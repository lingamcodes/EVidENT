import { supabase } from './supabase';
import { shownEnd } from './format';

/**
 * The Planner (design 7a): a month calendar of your events. Status says how you're
 * involved — hosting and going are firm (solid), waitlist and invited aren't (dashed).
 */
export type PlannerStatus = 'hosting' | 'going' | 'waitlist' | 'invited';

export type PlannerEvent = {
  id: string;
  title: string;
  date_time: string;
  ends_at: string | null;
  location: string | null;
  cover_image: string | null;
  status: PlannerStatus;
  /** The event's spot on the map (null = not pinned). */
  lat: number | null;
  lng: number | null;
  location_type: 'place' | 'online';
};

export const plannerStatusLabel: Record<PlannerStatus, string> = {
  hosting: 'Hosting',
  going: 'Going',
  waitlist: 'Waitlist',
  invited: 'Undecided',
};

/** Hosting / going are settled; waitlist / invited are shown as maybes. */
export const isFirm = (s: PlannerStatus) => s === 'hosting' || s === 'going';

/** Events touching the month (local time) that starts on `month`'s 1st. */
export async function loadPlannerMonth(month: Date): Promise<PlannerEvent[]> {
  const from = new Date(month.getFullYear(), month.getMonth(), 1);
  const to = new Date(month.getFullYear(), month.getMonth() + 1, 1);
  const { data, error } = await supabase.rpc('get_planner', { p_from: from.toISOString(), p_to: to.toISOString() });
  if (error) throw error;
  return (data as unknown as PlannerEvent[]) ?? [];
}

const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** Does the event cover this calendar day (multi-day events cover each day)? */
export function onDay(e: PlannerEvent, day: Date) {
  const start = dayStart(new Date(e.date_time)).getTime();
  const end = dayStart(new Date(shownEnd(e.date_time, e.ends_at) ?? e.date_time)).getTime();
  const t = dayStart(day).getTime();
  return t >= start && t <= end;
}

export const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/** Monday-first grid for the month: null = padding before the 1st / after the last day. */
export function monthCells(month: Date): (Date | null)[] {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const lead = (first.getDay() + 6) % 7;
  const cells: (Date | null)[] = Array.from({ length: lead }, () => null);
  for (let d = 1; d <= days; d++) cells.push(new Date(month.getFullYear(), month.getMonth(), d));
  while (cells.length % 7) cells.push(null);
  return cells;
}
