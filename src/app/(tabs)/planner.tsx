import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import {
  Button,
  Card,
  Chevron,
  IconButton,
  MonthCalendar,
  PlannerEventRow,
  PlannerMap,
  Screen,
  SegmentedControl,
  Text,
} from '@/components';
import { formatTime } from '@/lib/format';
import { loadPlannerMonth, onDay, sameDay, type PlannerEvent } from '@/lib/planner';
import { layout, spacing } from '@/theme/tokens';

const firstOfMonth = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1);

/**
 * Planner (design 7a): a month of everything you're hosting, going to, waitlisted for
 * or invited to — as a calendar (then the selected day's events) or a map, one date at
 * a time.
 */
export default function PlannerScreen() {
  const [month, setMonth] = useState(() => firstOfMonth(new Date()));
  const [selected, setSelected] = useState(() => new Date());
  const [events, setEvents] = useState<PlannerEvent[] | null>(null);
  const [view, setView] = useState<'calendar' | 'map'>('calendar');

  useFocusEffect(
    useCallback(() => {
      let live = true;
      loadPlannerMonth(month)
        .then((list) => live && setEvents(list))
        .catch(() => live && setEvents([]));
      return () => {
        live = false;
      };
    }, [month]),
  );

  const changeMonth = (step: number) => {
    const next = new Date(month.getFullYear(), month.getMonth() + step, 1);
    setMonth(next);
    setEvents(null);
    // Keep today selected when moving back to this month; otherwise the 1st.
    setSelected(sameDay(firstOfMonth(new Date()), next) ? new Date() : next);
  };

  const dayEvents = (events ?? []).filter((e) => onDay(e, selected));
  const isToday = sameDay(selected, new Date());
  const monthLabel = month.toLocaleDateString('en-SG', { month: 'long', year: 'numeric' });
  const count = events?.length ?? 0;
  const openEvent = (id: string) => router.push({ pathname: '/events/[id]', params: { id } });

  // The Calendar / Map switch leads the screen (no page title).
  const header = (
    <>
      <SegmentedControl
        options={[
          { key: 'calendar', label: 'Calendar' },
          { key: 'map', label: 'Map' },
        ]}
        value={view}
        onChange={setView}
        variant="track"
      />
    </>
  );

  // Like 7a: the month on the left, how many events on the right; ‹ › change month.
  const monthBar = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
      <Text variant="heading">{monthLabel}</Text>
      <IconButton
        icon={<Chevron direction="left" size="sm" />}
        onPress={() => changeMonth(-1)}
        accessibilityLabel="Previous month"
        variant="ghost"
        size="xs"
      />
      <IconButton
        icon={<Chevron direction="right" size="sm" />}
        onPress={() => changeMonth(1)}
        accessibilityLabel="Next month"
        variant="ghost"
        size="xs"
      />
      <View style={{ flex: 1, alignItems: 'flex-end' }}>
        <Text variant="small" tone="subtle">{events === null ? ' ' : `${count} ${count === 1 ? 'event' : 'events'}`}</Text>
      </View>
    </View>
  );

  // Map: the month's events, one date at a time, edge to edge below the header.
  if (view === 'map') {
    return (
      <Screen scroll={false}>
        {header}
        {/* No month header here: the date bar on the map says which day it is. */}
        <View style={{ flex: 1, marginHorizontal: -layout.screenGutter, marginBottom: -spacing.lg }}>
          <PlannerMap key={month.toISOString()} events={events ?? []} onOpenEvent={openEvent} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      {header}

      <View style={{ gap: spacing.md }}>
        {monthBar}
        <MonthCalendar month={month} events={events ?? []} selected={selected} onSelect={setSelected} />
      </View>

      <View style={{ gap: spacing.md }}>
        <Text variant="eyebrow">
          {selected.toLocaleDateString('en-SG', { weekday: 'long', day: 'numeric', month: 'long' })}
          {isToday ? ' · today' : ''}
        </Text>
        {dayEvents.length > 0 ? (
          dayEvents.map((e) => (
            <PlannerEventRow
              key={e.id}
              title={e.title}
              meta={[formatTime(new Date(e.date_time)), e.location].filter(Boolean).join(' · ')}
              status={e.status}
              onPress={() => openEvent(e.id)}
            />
          ))
        ) : events !== null ? (
          <Card tone="dashed">
            <View style={{ alignItems: 'center', gap: spacing.sm }}>
              <Text variant="listTitle">Nothing on</Text>
              <Text variant="small" tone="muted">A free day. Host something?</Text>
              <Button label="New event" size="sm" onPress={() => router.push('/events/new')} />
            </View>
          </Card>
        ) : null}
      </View>
    </Screen>
  );
}
