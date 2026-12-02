import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { Button, Card, Icon, IconButton, MonthCalendar, PlannerEventRow, Screen, Text } from '@/components';
import { formatTime } from '@/lib/format';
import { loadPlannerMonth, onDay, sameDay, type PlannerEvent } from '@/lib/planner';
import { spacing } from '@/theme/tokens';

const firstOfMonth = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1);

/**
 * Planner (design 7a): a month of everything you're hosting, going to, waitlisted for
 * or invited to, then the selected day's events. (The design's Map view is out of scope.)
 */
export default function PlannerScreen() {
  const [month, setMonth] = useState(() => firstOfMonth(new Date()));
  const [selected, setSelected] = useState(() => new Date());
  const [events, setEvents] = useState<PlannerEvent[] | null>(null);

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

  return (
    <Screen>
      <Text variant="title">Planner</Text>

      <View style={{ gap: spacing.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
          <IconButton
            icon={<Icon name={{ ios: 'chevron.left', android: 'chevron_left' }} />}
            onPress={() => changeMonth(-1)}
            accessibilityLabel="Previous month"
            variant="ghost"
            size="sm"
          />
          <View style={{ flex: 1, alignItems: 'center' }}>
            <Text variant="heading">{monthLabel}</Text>
          </View>
          <IconButton
            icon={<Icon name={{ ios: 'chevron.right', android: 'chevron_right' }} />}
            onPress={() => changeMonth(1)}
            accessibilityLabel="Next month"
            variant="ghost"
            size="sm"
          />
        </View>
        <Text variant="small" tone="subtle" align="center">
          {events === null ? ' ' : `${count} ${count === 1 ? 'event' : 'events'}`}
        </Text>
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
              onPress={() => router.push({ pathname: '/events/[id]', params: { id: e.id } })}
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
