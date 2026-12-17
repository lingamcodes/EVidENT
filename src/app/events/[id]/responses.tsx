import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import {
  Button,
  Card,
  Chevron,
  Dialog,
  Divider,
  Icon,
  IconButton,
  PersonRow,
  ResponsesSkeleton,
  Screen,
  SegmentedControl,
  Tag,
  TallyRow,
  Text,
} from '@/components';
import { useAuth } from '@/lib/auth';
import { loadEventPage, type EventPage } from '@/lib/events';
import { respondToJoinRequest } from '@/lib/rsvp';
import { PREVIEW_COUNT } from '@/lib/lists';
import {
  answerText,
  loadResponses,
  optionPickers,
  shareResponsesCsv,
  shareResponsesText,
  type EventResponses,
  type GuestResponse,
} from '@/lib/responses';
import { sizes, spacing } from '@/theme/tokens';

type View_ = 'summary' | 'guests';

/**
 * Host's view of the RSVP questionnaire: a per-question summary (tap an option to
 * see who picked it), each guest's answers, flags for answers to "important"
 * questions, and export as text or a spreadsheet (CSV).
 */
export default function ResponsesScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session, showNotice } = useAuth();
  const userId = session?.user.id;

  const [page, setPage] = useState<EventPage | null>(null);
  const [data, setData] = useState<EventResponses | null>(null);
  const [error, setError] = useState<string>();
  const [view, setView] = useState<View_>('summary');
  const [open, setOpen] = useState<string | null>(null); // expanded option id
  const [guest, setGuest] = useState<GuestResponse | null>(null);
  // Answering a request (host approval) from its answers.
  const [answering, setAnswering] = useState(false);
  const [exporting, setExporting] = useState<'text' | 'csv' | null>(null);
  // Lists past PREVIEW_COUNT the host chose to expand (question / option / 'guests').
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const expand = (key: string) => setExpanded((s) => new Set(s).add(key));
  const preview = <T,>(key: string, items: T[]) => (expanded.has(key) ? items : items.slice(0, PREVIEW_COUNT));
  const showAll = (key: string, total: number) =>
    !expanded.has(key) && total > PREVIEW_COUNT ? (
      <View style={{ alignItems: 'flex-start' }}>
        <Button label={`Show all ${total}`} variant="ghost" size="sm" onPress={() => expand(key)} />
      </View>
    ) : null;

  useFocusEffect(
    useCallback(() => {
      if (!userId) return;
      loadEventPage(id, userId).then(setPage).catch(() => {});
      loadResponses(id)
        .then(setData)
        .catch((e) => setError(e instanceof Error ? e.message : 'Could not load the responses.'));
    }, [id, userId]),
  );

  const isRequest = (g: GuestResponse | null) => !!g && !!data?.requests.some((r) => r.person.id === g.person.id);

  /** Host approval: Accept → going (or the waitlist if full); Decline → they're told. */
  const answerRequest = async (g: GuestResponse, accept: boolean) => {
    setAnswering(true);
    try {
      await respondToJoinRequest(id, g.person.id, accept);
      setGuest(null);
      setData(await loadResponses(id));
      showNotice(accept ? `${g.person.name.split(' ')[0]} is in.` : `Declined ${g.person.name.split(' ')[0]}'s request.`);
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'Could not answer that request.');
    } finally {
      setAnswering(false);
    }
  };

  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const backButton = (
    <IconButton
      icon={<Chevron direction="left" />}
      onPress={back}
      accessibilityLabel="Back"
      variant="ghost"
    />
  );

  if (page && !page.isHost) {
    return (
      <Screen collapsingHeader={<View style={{ flexDirection: 'row' }}>{backButton}</View>}>
        <Text variant="body" tone="muted">Only the host can see everyone's responses.</Text>
      </Screen>
    );
  }

  const title = page?.title ?? 'Event';
  const going = data?.guests.filter((g) => !g.waitlisted).length ?? 0;
  const waitlist = data?.guests.filter((g) => g.waitlisted).length ?? 0;
  const flagged = data?.guests.filter((g) => g.flags.length) ?? [];

  const exportAs = async (kind: 'text' | 'csv') => {
    if (!data) return;
    setExporting(kind);
    try {
      if (kind === 'text') await shareResponsesText(title, data);
      else await shareResponsesCsv(title, data);
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'Could not export the responses.');
    } finally {
      setExporting(null);
    }
  };

  return (
    <Screen
      collapsingHeader={<View style={{ flexDirection: 'row' }}>{backButton}</View>}
      footer={
        data?.guests.length ? (
          <>
            <View style={{ flex: 1 }}>
              <Button label="Share as text" variant="secondary" onPress={() => exportAs('text')} loading={exporting === 'text'} fullWidth />
            </View>
            <View style={{ flex: 1 }}>
              <Button label="Export spreadsheet" onPress={() => exportAs('csv')} loading={exporting === 'csv'} fullWidth />
            </View>
          </>
        ) : undefined
      }
    >
      <View style={{ gap: spacing.xs }}>
        <Text variant="title">Responses</Text>
        <Text variant="body" tone="muted">
          {title}
          {data ? ` · ${going} going${waitlist ? ` · ${waitlist} on the waitlist` : ''}` : ''}
        </Text>
      </View>

      {!data && (error ? <Text variant="body" tone="danger">{error}</Text> : <ResponsesSkeleton />)}
      {data && !data.questions.length && <Text variant="body" tone="muted">This event has no questions.</Text>}
      {data && !!data.questions.length && !data.guests.length && (
        <Text variant="body" tone="muted">No responses yet — they appear here as guests RSVP.</Text>
      )}

      {/* Asked to join (host approval): read their answers, then Accept / Decline. */}
      {data && data.requests.length > 0 && (
        <View style={{ gap: spacing.sm }}>
          <Text variant="eyebrow">{`Asked to join · ${data.requests.length}`}</Text>
          {data.requests.map((g) => (
            <PersonRow
              key={g.person.id}
              onPress={() => setGuest(g)}
              name={g.person.name}
              avatarUrl={g.person.avatar_url}
              subtitle={g.person.username ? `@${g.person.username}` : undefined}
              action={g.flags.length ? <Tag label="Needs attention" variant="danger" /> : <Chevron direction="right" tone="subtle" />}
            />
          ))}
        </View>
      )}

      {/* C: answers to important questions that need attention */}
      {flagged.length > 0 && (
        <Card tone="sunken">
          <View style={{ gap: spacing.sm }}>
            <Tag label={`Needs attention · ${flagged.length}`} variant="danger" />
            {flagged.map((g) => (
              <Pressable key={g.person.id} onPress={() => setGuest(g)} accessibilityRole="button">
                <Text variant="body" tone="strong">
                  <Text variant="bodyStrong">{g.person.name}</Text> — {g.flags.join('; ')}
                </Text>
              </Pressable>
            ))}
          </View>
        </Card>
      )}

      {data && !!data.guests.length && (
        <SegmentedControl
          options={[
            { key: 'summary', label: 'Summary' },
            { key: 'guests', label: `By guest · ${data.guests.length}` },
          ]}
          value={view}
          onChange={setView}
        />
      )}

      {/* B: per question */}
      {data && !!data.guests.length && view === 'summary' &&
        data.questions.map((q) => {
          const answered = data.guests.filter((g) => g.answers[q.id]);
          return (
            <Card key={q.id}>
              <View style={{ gap: spacing.md }}>
                <View style={{ gap: spacing.xs }}>
                  {q.important && <Tag label="Important" variant="danger" />}
                  <Text variant="heading">{q.text}</Text>
                  <Text variant="small" tone="subtle">{`${answered.length} answered`}</Text>
                </View>
                {q.type === 'short'
                  ? [
                      ...preview(q.id, answered).map((g) => (
                        <Text key={g.person.id} variant="body" tone="strong">
                          <Text variant="bodyStrong">{g.person.name.split(' ')[0]}</Text> — {g.answers[q.id].text}
                        </Text>
                      )),
                      <View key="more">{showAll(q.id, answered.length)}</View>,
                    ]
                  : optionPickers(q, data.guests).map(({ option, people }) => (
                      <TallyRow
                        key={option.id}
                        label={option.label}
                        count={people.length}
                        total={answered.length}
                        expanded={open === option.id}
                        onPress={() => setOpen(open === option.id ? null : option.id)}
                      >
                        <View style={{ gap: spacing.xs }}>
                          {preview(option.id, people).map((g) => {
                            const detail = g.answers[q.id]?.options.find((o) => o.id === option.id)?.detail;
                            return (
                              <Pressable key={g.person.id} onPress={() => setGuest(g)} accessibilityRole="button">
                                <Text variant="small" tone="muted">
                                  {g.person.name}
                                  {detail ? ` — ${detail}` : ''}
                                </Text>
                              </Pressable>
                            );
                          })}
                          {showAll(option.id, people.length)}
                        </View>
                      </TallyRow>
                    ))}
              </View>
            </Card>
          );
        })}

      {/* A: per guest */}
      {data && !!data.guests.length && view === 'guests' && (
        <View style={{ gap: spacing.sm }}>
          {preview('guests', data.guests).map((g) => (
            <Pressable key={g.person.id} onPress={() => setGuest(g)} accessibilityRole="button" accessibilityLabel={`${g.person.name}'s answers`}>
              <PersonRow
                name={g.person.name}
                avatarUrl={g.person.avatar_url}
                subtitle={g.waitlisted ? 'Waitlist' : g.person.username ? `@${g.person.username}` : undefined}
                action={g.flags.length ? <Tag label="Needs attention" variant="danger" /> : <Chevron direction="right" tone="subtle" />}
              />
            </Pressable>
          ))}
          {showAll('guests', data.guests.length)}
        </View>
      )}

      <Dialog
        visible={!!guest}
        onClose={() => setGuest(null)}
        title={guest?.person.name ?? ''}
        actions={
          guest && isRequest(guest) ? (
            <>
              <Button label="Decline" variant="secondary" size="sm" onPress={() => answerRequest(guest, false)} disabled={answering} />
              <Button label="Accept" size="sm" onPress={() => answerRequest(guest, true)} disabled={answering} />
            </>
          ) : (
            <Button label="Done" onPress={() => setGuest(null)} fullWidth />
          )
        }
      >
        <ScrollView style={{ maxHeight: sizes.guestListMax }} contentContainerStyle={{ gap: spacing.md }}>
          {guest?.waitlisted && <Tag label="On the waitlist" variant="neutral" />}
          {isRequest(guest) && <Tag label="Asked to join" variant="accent" />}
          {data?.questions.map((q, i) => (
            <View key={q.id} style={{ gap: spacing.xs }}>
              {i > 0 && <Divider />}
              <Text variant="eyebrow">{q.text}</Text>
              <Text variant="body" tone="strong">{guest ? answerText(guest.answers[q.id]) : ''}</Text>
            </View>
          ))}
        </ScrollView>
      </Dialog>
    </Screen>
  );
}
