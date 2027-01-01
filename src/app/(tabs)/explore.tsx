import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';

import {
  AvatarStack,
  Button,
  Card,
  Chip,
  ChipRow,
  DayCarousel,
  EventCard,
  EventCarousel,
  EventCarouselSkeleton,
  Icon,
  IconButton,
  Input,
  PersonListSkeleton,
  PersonRow,
  PlainRow,
  RowText,
  Screen,
  SectionHeader,
  Tag,
  Text,
} from '@/components';
import { useAuth } from '@/lib/auth';
import { CATEGORIES, categoryLabel, costLabel, isThisWeekend } from '@/lib/categories';
import { getInvitePreview, inviteCodeInSearch, placeLabel, type InvitePreview } from '@/lib/events';
import {
  eventReason,
  hasFilters,
  loadCategoryOrder,
  loadFiltered,
  loadForYou,
  loadSuggestedOrgs,
  loadThisWeek,
  loadUpcoming,
  CATEGORY_ROW_MAX,
  searchEvents,
  searchPeople,
  type ExploreEvent,
  type ExploreFilters,
  type ExplorePerson,
  type SearchEvent,
} from '@/lib/explore';
import { formatWhen } from '@/lib/format';
import { markDataChanged, needsReload } from '@/lib/freshness';
import { follow, profileHref, relationButton, respondToRequest } from '@/lib/profiles';
import { sizes, spacing } from '@/theme/tokens';

/** Wait this long after the last keystroke before searching. */
const SEARCH_DELAY_MS = 300;

const LOAD_ERROR = "Couldn't load this. Check your connection and try again.";

const NO_FILTERS: ExploreFilters = { categories: [], weekend: false, free: false, tag: null };

/** "Today · Wed 17", "Tomorrow · Thu 18", "Fri 19". */
function dayLabel(d: Date, now = new Date()) {
  const short = d.toLocaleDateString('en-SG', { weekday: 'short', day: 'numeric' });
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  if (d.toDateString() === now.toDateString()) return `Today · ${short}`;
  if (d.toDateString() === tomorrow.toDateString()) return `Tomorrow · ${short}`;
  return short;
}

/** This week's events by day, in order; days with nothing on are left out. */
function byDay(events: ExploreEvent[]) {
  const days: { key: string; date: Date; events: ExploreEvent[] }[] = [];
  for (const e of events) {
    const d = new Date(e.date_time);
    const key = d.toDateString();
    const last = days[days.length - 1];
    if (last?.key === key) last.events.push(e);
    else days.push({ key, date: d, events: [e] });
  }
  return days;
}

/** Card corner: "Invited" first (you're on the guest list), else a price. */
const badgeFor = (e: ExploreEvent) => (e.invited ? 'Invited' : e.cost ? (costLabel(e.cost) ?? undefined) : undefined);

const toFaces = (faces: ExploreEvent['friends']) => faces.map((f) => ({ id: f.id, name: f.name, avatarUrl: f.avatar_url }));

/**
 * Explore (design board 4): search people, orgs and public events; filter chips (This
 * weekend, Free, the 12 categories); "For you" with why; this week as a carousel split by
 * day; orgs to follow. Only public events — no map / geographic discovery (out of scope).
 */
export default function ExploreScreen() {
  const { session, showNotice } = useAuth();
  const myId = session?.user.id;
  // Tapping a tag on an event page opens Explore filtered by it.
  const params = useLocalSearchParams<{ tag?: string; category?: string }>();

  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState<ExploreFilters>(NO_FILTERS);
  const [forYou, setForYou] = useState<ExploreEvent[] | null>(null);
  const [thisWeek, setThisWeek] = useState<ExploreEvent[] | null>(null);
  // Upcoming public events, sorted into one row per category on the All page.
  const [upcoming, setUpcoming] = useState<ExploreEvent[] | null>(null);
  const [orgs, setOrgs] = useState<ExplorePerson[] | null>(null);
  // Category chips in your own order (friends going, then your recent events); [] = usual order.
  const [categoryOrder, setCategoryOrder] = useState<string[]>([]);
  const [results, setResults] = useState<ExploreEvent[] | null>(null);
  const [people, setPeople] = useState<ExplorePerson[] | null>(null);
  const [events, setEvents] = useState<SearchEvent[] | null>(null);
  // A pasted invite link (or code) shows that invitation instead of a search.
  const [invite, setInvite] = useState<{ code: string; preview: InvitePreview | null | 'error' } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  // Sections that failed to load (offline, etc.): say so instead of "nothing here".
  const [failed, setFailed] = useState<Partial<Record<'forYou' | 'week' | 'upcoming' | 'orgs' | 'results' | 'people' | 'events', boolean>>>({});
  const fail = (key: keyof typeof failed) => setFailed((f) => ({ ...f, [key]: true }));
  const loadedAt = useRef(0);

  useEffect(() => {
    if (params.tag) setFilters({ ...NO_FILTERS, tag: params.tag });
    else if (params.category) setFilters({ ...NO_FILTERS, categories: [params.category] });
    if (params.tag || params.category) setQuery('');
  }, [params.tag, params.category]);

  const reload = useCallback(() => {
    if (!myId) return;
    if (loadedAt.current && !needsReload(loadedAt.current)) return;
    loadedAt.current = Date.now();
    setFailed((f) => ({ ...f, forYou: false, week: false, upcoming: false, orgs: false }));
    // On failure, try again next time the tab is opened.
    const retry = (key: 'forYou' | 'week' | 'upcoming' | 'orgs') => {
      loadedAt.current = 0;
      fail(key);
    };
    loadForYou().then(setForYou).catch(() => (retry('forYou'), setForYou([])));
    loadThisWeek().then(setThisWeek).catch(() => (retry('week'), setThisWeek([])));
    loadUpcoming().then(setUpcoming).catch(() => (retry('upcoming'), setUpcoming([])));
    loadSuggestedOrgs(myId).then(setOrgs).catch(() => (retry('orgs'), setOrgs([])));
    loadCategoryOrder().then(setCategoryOrder).catch(() => {});
  }, [myId]);
  useFocusEffect(reload);

  // Filtered list: reloads whenever the chips change; a newer choice wins over a slower one.
  const filtering = hasFilters(filters);
  useEffect(() => {
    if (!myId || !filtering) return;
    setResults(null);
    setFailed((f) => ({ ...f, results: false }));
    let stale = false;
    loadFiltered(filters)
      .then((r) => !stale && setResults(r))
      .catch(() => {
        if (!stale) (fail('results'), setResults([]));
      });
    return () => {
      stale = true;
    };
  }, [myId, filters, filtering]);

  const inviteCode = inviteCodeInSearch(query);
  useEffect(() => {
    if (!inviteCode) return;
    let stale = false;
    getInvitePreview(inviteCode).then(
      (preview) => !stale && setInvite({ code: inviteCode, preview }),
      () => !stale && setInvite({ code: inviteCode, preview: 'error' }),
    );
    return () => {
      stale = true;
    };
  }, [inviteCode]);
  const shownInvite = inviteCode && invite?.code === inviteCode ? invite.preview : undefined;
  const openInvite = (code: string) => {
    setQuery('');
    router.push({ pathname: '/invite/[code]', params: { code } });
  };

  // Search as you type (debounced); a newer query wins over a slower older one.
  const typed = query.trim().length > 0;
  const searching = typed && !inviteCode;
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
      searchEvents(myId, query).then((r) => !stale && setEvents(r)).catch(() => {
        if (!stale) (fail('events'), setEvents([]));
      });
    }, SEARCH_DELAY_MS);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [myId, query, searching]);

  const openEvent = (id: string) => router.push({ pathname: '/events/[id]', params: { id } });

  const categories = useMemo(() => {
    const rank = (key: string) => {
      const i = categoryOrder.indexOf(key);
      return i < 0 ? categoryOrder.length : i;
    };
    // Stable sort: categories not in your order keep the usual order after the rest.
    return [...CATEGORIES].sort((a, b) => rank(a.key) - rank(b.key));
  }, [categoryOrder]);

  // All page: one row per category that has upcoming events, in your chip order.
  const categoryRows = useMemo(
    () =>
      upcoming
        ? categories
            .map((c) => ({ ...c, events: upcoming.filter((e) => e.categories.includes(c.key)) }))
            .filter((c) => c.events.length > 0)
        : [],
    [categories, upcoming],
  );

  const toggleCategory = (key: string) =>
    setFilters((f) => ({
      ...f,
      categories: f.categories.includes(key) ? f.categories.filter((k) => k !== key) : [...f.categories, key],
    }));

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
      subtitle={
        p.reason ??
        ([p.account_type === 'org' ? 'Org' : null, p.username ? `@${p.username}` : null].filter(Boolean).join(' · ') || undefined)
      }
      action={<Button {...relationButton(p.relation, p.account_type)} size="sm" onPress={() => press(p)} disabled={busy === p.id} />}
    />
  );

  const searchCard = (e: SearchEvent) => (
    <EventCard
      key={e.id}
      infoBelow
      title={e.title}
      banner={formatWhen(e.date_time)}
      where={e.location}
      host={e.host ? { name: e.host.name, avatarUrl: e.host.avatar_url } : undefined}
      imageUrl={e.cover_image}
      badge={e.invited ? 'Invited' : undefined}
      onPress={() => openEvent(e.id)}
    />
  );

  // "For you": big cards with friends' faces and the reason.
  const forYouCard = (e: ExploreEvent) => (
    <EventCard
      key={e.id}
      infoBelow
      title={e.title}
      banner={formatWhen(e.date_time)}
      where={placeLabel(e.location_type, e.location)}
      host={e.host ? { name: e.host.name, avatarUrl: e.host.avatar_url } : undefined}
      imageUrl={e.cover_image}
      friends={toFaces(e.friends)}
      friendsCount={e.friends_count}
      badge={badgeFor(e)}
      reason={eventReason(e)}
      onPress={() => openEvent(e.id)}
    />
  );

  // This week: cards under their day's label, with the day and date on the card too.
  const dayCard = (e: ExploreEvent) => (
    <EventCard
      key={e.id}
      infoBelow
      width={sizes.eventCard.width}
      size="compact"
      title={e.title}
      banner={formatWhen(e.date_time)}
      host={e.host ? { name: e.host.name, avatarUrl: e.host.avatar_url } : undefined}
      imageUrl={e.cover_image}
      friends={toFaces(e.friends)}
      friendsCount={e.friends_count}
      badge={badgeFor(e)}
      onPress={() => openEvent(e.id)}
    />
  );

  // Category rows: the same cards as This week, with the day as well as the time.
  const categoryCard = (e: ExploreEvent) => (
    <EventCard
      key={e.id}
      infoBelow
      width={sizes.eventCard.width}
      size="compact"
      title={e.title}
      banner={formatWhen(e.date_time)}
      host={e.host ? { name: e.host.name, avatarUrl: e.host.avatar_url } : undefined}
      imageUrl={e.cover_image}
      friends={toFaces(e.friends)}
      friendsCount={e.friends_count}
      badge={badgeFor(e)}
      onPress={() => openEvent(e.id)}
    />
  );

  // Filtered results: plain rows like Your events, with the reason and the event's tags.
  const resultRow = (e: ExploreEvent) => {
    const reason = eventReason(e);
    const start = new Date(e.date_time);
    // Only a price is worth a tag; no payment asked is the norm (and the Free filter).
    const cost = e.cost ? costLabel(e.cost) : null;
    return (
      <PlainRow
        key={e.id}
        thumbUrl={e.cover_image}
        thumbSize="lg"
        title={e.title}
        titleTag={e.invited ? <Tag label="Invited" variant="accent" /> : undefined}
        titleTagEnd
        onPress={() => openEvent(e.id)}
      >
        <RowText>{[formatWhen(e.date_time), placeLabel(e.location_type, e.location)].join(' · ')}</RowText>
        {e.friends.length > 0 ? (
          <AvatarStack people={toFaces(e.friends)} size="xs" label={reason ?? undefined} />
        ) : (
          !!reason && <RowText tone="muted">{reason}</RowText>
        )}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
          {e.categories.map((c) => (
            <Tag key={c} label={categoryLabel(c)} variant="secondary" />
          ))}
          {e.tags.map((t) => (
            <Tag key={t} label={`#${t}`} variant="neutral" />
          ))}
          {cost && <Tag label={cost} variant="accent" />}
          {isThisWeekend(start) && <Tag label="This weekend" variant="outline" />}
        </View>
      </PlainRow>
    );
  };

  const filterSummary = () => {
    if (results === null) return null;
    const n = results.length;
    return `${n} upcoming ${n === 1 ? 'event' : 'events'}${n > 1 ? " · friends' picks first" : ''}`;
  };

  return (
    <Screen>
      <View style={{ gap: spacing.xl }}>
        <View style={{ gap: spacing.md }}>
          <Text variant="title">Explore</Text>
          <Input
            value={query}
            onChangeText={setQuery}
            placeholder="Search people, orgs, events or paste an invite link"
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            accessibilityLabel="Search"
            trailing={
              typed ? (
                <IconButton
                  icon={<Icon name={{ ios: 'xmark', android: 'close' }} size="sm" tone="muted" />}
                  onPress={() => setQuery('')}
                  accessibilityLabel="Clear search"
                  variant="ghost"
                  size="xs"
                />
              ) : undefined
            }
          />
          {!typed && (
            <ChipRow>
              {filters.tag && (
                <Chip label={`#${filters.tag}  ✕`} selected onPress={() => setFilters((f) => ({ ...f, tag: null }))} />
              )}
              <Chip label="All" selected={!filtering} onPress={() => setFilters(NO_FILTERS)} />
              <Chip
                label={filters.weekend ? 'This weekend  ✕' : 'This weekend'}
                selected={filters.weekend}
                onPress={() => setFilters((f) => ({ ...f, weekend: !f.weekend }))}
              />
              <Chip
                label={filters.free ? 'Free  ✕' : 'Free'}
                selected={filters.free}
                onPress={() => setFilters((f) => ({ ...f, free: !f.free }))}
              />
              {categories.map((c) => {
                const on = filters.categories.includes(c.key);
                return <Chip key={c.key} label={on ? `${c.label}  ✕` : c.label} selected={on} onPress={() => toggleCategory(c.key)} />;
              })}
            </ChipRow>
          )}
        </View>

        {inviteCode ? (
          <View style={{ gap: spacing.sm }}>
            <SectionHeader title="Invitation" />
            {shownInvite === undefined && <PersonListSkeleton rows={1} />}
            {shownInvite === 'error' && <Text variant="body" tone="muted">{LOAD_ERROR}</Text>}
            {shownInvite === null && (
              <Card>
                <Text variant="body" tone="strong">
                  This invite link doesn't work any more. The host may have reset it, or the event was deleted. Ask your friend for a new link.
                </Text>
              </Card>
            )}
            {!!shownInvite && shownInvite !== 'error' && (
              <PlainRow
                thumbUrl={shownInvite.cover_image}
                thumbSize="lg"
                title={shownInvite.title}
                onPress={() => openInvite(inviteCode)}
                accessibilityLabel={`Invitation to ${shownInvite.title}, from ${shownInvite.host_name}`}
              >
                <RowText>{`Hosted by ${shownInvite.host_name}`}</RowText>
                <RowText tone="muted">
                  {[shownInvite.date_time && formatWhen(shownInvite.date_time), shownInvite.location].filter(Boolean).join(' · ')}
                </RowText>
                <View style={{ alignItems: 'flex-start' }}>
                  <Button label="Open invitation" size="sm" onPress={() => openInvite(inviteCode)} />
                </View>
              </PlainRow>
            )}
          </View>
        ) : searching ? (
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
              {!!events?.length && <EventCarousel>{events.map(searchCard)}</EventCarousel>}
            </View>
          </>
        ) : filtering ? (
          <View style={{ gap: spacing.xs }}>
            {results === null && <PersonListSkeleton rows={4} />}
            {failed.results && <Text variant="body" tone="muted">{LOAD_ERROR}</Text>}
            {results?.length === 0 && !failed.results && (
              <Card>
                <Text variant="body" tone="strong">Nothing upcoming matches these yet. Try fewer filters.</Text>
              </Card>
            )}
            {!!results?.length && (
              <>
                <Text variant="small" tone="muted">{filterSummary()}</Text>
                <View>{results.map(resultRow)}</View>
              </>
            )}
          </View>
        ) : (
          <>
            {/* Hidden when there's nothing with a reason yet (new accounts). */}
            {(forYou === null || !!forYou.length || failed.forYou) && (
              <View style={{ gap: spacing.sm }}>
                <SectionHeader title="For you" />
                {forYou === null && <EventCarouselSkeleton />}
                {failed.forYou && <Text variant="body" tone="muted">{LOAD_ERROR}</Text>}
                {!!forYou?.length && <EventCarousel>{forYou.map(forYouCard)}</EventCarousel>}
              </View>
            )}
            <View style={{ gap: spacing.sm }}>
              <SectionHeader title="This week" />
              {thisWeek === null && <EventCarouselSkeleton />}
              {failed.week && <Text variant="body" tone="muted">{LOAD_ERROR}</Text>}
              {thisWeek?.length === 0 && !failed.week && (
                <Card>
                  <Text variant="body" tone="strong">Nothing public this week yet. Host something with the + below.</Text>
                </Card>
              )}
              {!!thisWeek?.length && (
                <DayCarousel
                  days={byDay(thisWeek).map((d) => ({ key: d.key, label: dayLabel(d.date), children: d.events.map(dayCard) }))}
                />
              )}
            </View>
            {/* One row per category with upcoming events; "See all" opens that filter. */}
            {failed.upcoming && <Text variant="body" tone="muted">{LOAD_ERROR}</Text>}
            {categoryRows.map((c) => (
              <View key={c.key} style={{ gap: spacing.sm }}>
                <SectionHeader
                  title={c.label}
                  actionLabel={c.events.length > CATEGORY_ROW_MAX ? 'See all' : undefined}
                  onAction={() => toggleCategory(c.key)}
                />
                <EventCarousel cardWidth={sizes.eventCard.width}>{c.events.slice(0, CATEGORY_ROW_MAX).map(categoryCard)}</EventCarousel>
              </View>
            ))}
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
