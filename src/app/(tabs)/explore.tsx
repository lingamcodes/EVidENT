import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import {
  Button,
  Card,
  EventCard,
  EventCarousel,
  EventCarouselSkeleton,
  PersonListSkeleton,
  PersonRow,
  Screen,
  SectionHeader,
  Text,
  Input,
} from '@/components';
import { useAuth } from '@/lib/auth';
import {
  loadSuggestedOrgs,
  loadThisWeek,
  searchEvents,
  searchPeople,
  type ExploreEvent,
  type ExplorePerson,
} from '@/lib/explore';
import { formatWhen } from '@/lib/format';
import { markDataChanged, needsReload } from '@/lib/freshness';
import { follow, profileHref, relationButton, respondToRequest } from '@/lib/profiles';
import { spacing } from '@/theme/tokens';

/** Wait this long after the last keystroke before searching. */
const SEARCH_DELAY_MS = 300;

const LOAD_ERROR = "Couldn't load this. Check your connection and try again.";

/**
 * Explore: search people, orgs and public events; otherwise what's on this week
 * and orgs to follow. Only public events — no map / geographic discovery (out of scope).
 */
export default function ExploreScreen() {
  const { session, showNotice } = useAuth();
  const myId = session?.user.id;

  const [query, setQuery] = useState('');
  const [thisWeek, setThisWeek] = useState<ExploreEvent[] | null>(null);
  const [orgs, setOrgs] = useState<ExplorePerson[] | null>(null);
  const [people, setPeople] = useState<ExplorePerson[] | null>(null);
  const [events, setEvents] = useState<ExploreEvent[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  // Sections that failed to load (offline, etc.): say so instead of "nothing here".
  const [failed, setFailed] = useState<Partial<Record<'week' | 'orgs' | 'people' | 'events', boolean>>>({});
  const fail = (key: keyof typeof failed) => setFailed((f) => ({ ...f, [key]: true }));
  const loadedAt = useRef(0);

  const reload = useCallback(() => {
    if (!myId) return;
    if (loadedAt.current && !needsReload(loadedAt.current)) return;
    loadedAt.current = Date.now();
    setFailed((f) => ({ ...f, week: false, orgs: false }));
    // On failure, try again next time the tab is opened.
    loadThisWeek().then(setThisWeek).catch(() => {
      loadedAt.current = 0;
      fail('week');
      setThisWeek([]);
    });
    loadSuggestedOrgs(myId).then(setOrgs).catch(() => {
      loadedAt.current = 0;
      fail('orgs');
      setOrgs([]);
    });
  }, [myId]);
  useFocusEffect(reload);

  // Search as you type (debounced); a newer query wins over a slower older one.
  const searching = query.trim().length > 0;
  useEffect(() => {
    if (!myId || !searching) return;
    setPeople(null);
    setEvents(null);
    setFailed((f) => ({ ...f, people: false, events: false }));
    let stale = false;
    const timer = setTimeout(() => {
      searchPeople(myId, query).then((r) => !stale && setPeople(r)).catch(() => {
        if (!stale) (fail('people'), setPeople([]));
      });
      searchEvents(query).then((r) => !stale && setEvents(r)).catch(() => {
        if (!stale) (fail('events'), setEvents([]));
      });
    }, SEARCH_DELAY_MS);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [myId, query, searching]);

  const openEvent = (id: string) => router.push({ pathname: '/events/[id]', params: { id } });

  const updateRelation = (id: string, relation: ExplorePerson['relation']) => {
    const patch = (list: ExplorePerson[] | null) => list?.map((p) => (p.id === id ? { ...p, relation } : p)) ?? null;
    setOrgs(patch);
    setPeople(patch);
  };

  const press = async (person: ExplorePerson) => {
    // Already connected / requested: changes happen on their profile (it confirms).
    if (person.relation !== 'none' && person.relation !== 'incoming') {
      router.push(profileHref(person.id));
      return;
    }
    setBusy(person.id);
    try {
      const relation =
        person.relation === 'incoming' ? await respondToRequest(person.id, true) : await follow(person.id);
      updateRelation(person.id, relation);
      markDataChanged();
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'Could not update.');
    } finally {
      setBusy(null);
    }
  };

  const personRow = (p: ExplorePerson) => (
      <PersonRow
        key={p.id}
        onPress={() => router.push(profileHref(p.id))}
        name={p.name}
        avatarUrl={p.avatar_url}
        subtitle={[p.account_type === 'org' ? 'Org' : null, p.username ? `@${p.username}` : null].filter(Boolean).join(' · ') || undefined}
        action={
          <Button {...relationButton(p.relation, p.account_type)} size="sm" onPress={() => press(p)} disabled={busy === p.id} />
        }
      />
  );

  const eventCard = (e: ExploreEvent) => (
    <EventCard
      key={e.id}
      title={e.title}
      meta={[formatWhen(e.date_time), e.location, e.host && `By ${e.host.name}`].filter(Boolean).join(' · ')}
      imageUrl={e.cover_image}
      onPress={() => openEvent(e.id)}
    />
  );

  return (
    <Screen>
      <View style={{ gap: spacing.xl }}>
        <View style={{ gap: spacing.md }}>
          <Text variant="title">Explore</Text>
          <Input
            value={query}
            onChangeText={setQuery}
            placeholder="Search people, orgs and events"
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            clearButtonMode="while-editing"
            accessibilityLabel="Search"
          />
        </View>

        {searching ? (
          <>
            <View style={{ gap: spacing.sm }}>
              <SectionHeader title="People & orgs" />
              {people === null && <PersonListSkeleton rows={3} />}
              {failed.people && <Text variant="body" tone="muted">{LOAD_ERROR}</Text>}
              {people?.length === 0 && !failed.people && <Text variant="body" tone="muted">No one matches “{query.trim()}”.</Text>}
              {!!people?.length && <View style={{ gap: spacing.md }}>{people.map(personRow)}</View>}
            </View>
            <View style={{ gap: spacing.sm }}>
              <SectionHeader title="Events" />
              {events === null && <EventCarouselSkeleton />}
              {failed.events && <Text variant="body" tone="muted">{LOAD_ERROR}</Text>}
              {events?.length === 0 && !failed.events && <Text variant="body" tone="muted">No upcoming public events match.</Text>}
              {!!events?.length && <EventCarousel>{events.map(eventCard)}</EventCarousel>}
            </View>
          </>
        ) : (
          <>
            <View style={{ gap: spacing.sm }}>
              <SectionHeader title="On this week" />
              {thisWeek === null && <EventCarouselSkeleton />}
              {failed.week && <Text variant="body" tone="muted">{LOAD_ERROR}</Text>}
              {thisWeek?.length === 0 && !failed.week && (
                <Card>
                  <Text variant="body" tone="strong">Nothing public this week yet. Host something with the + below.</Text>
                </Card>
              )}
              {!!thisWeek?.length && <EventCarousel>{thisWeek.map(eventCard)}</EventCarousel>}
            </View>
            <View style={{ gap: spacing.sm }}>
              <SectionHeader title="Orgs to follow" />
              {orgs === null && <PersonListSkeleton rows={4} />}
              {failed.orgs && <Text variant="body" tone="muted">{LOAD_ERROR}</Text>}
              {orgs?.length === 0 && !failed.orgs && <Text variant="body" tone="muted">You're following every org so far.</Text>}
              {!!orgs?.length && <View style={{ gap: spacing.md }}>{orgs.map(personRow)}</View>}
            </View>
          </>
        )}
      </View>
    </Screen>
  );
}
