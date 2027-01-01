import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { useAuth } from '@/lib/auth';
import {
  deleteEvent,
  endsAt,
  formCategories,
  parseCost,
  paymentQrUrl,
  pickAndUploadPaymentQr,
  hasStarted,
  startsAt,
  onlineLinkProblem,
  googleMapsSearchUrl,
  isPlaceTbc,
  pickAndUploadCover,
  rsvpByConflict,
  saveEvent,
  usesAdvancedSettings,
  validateForPublish,
  withoutAdvancedSettings,
  type EventForm as Form,
  type FormMode,
  type FormErrors,
} from '@/lib/events';
import { deleteFromArchive, RESTORE_HINT } from '@/lib/memories';
import { findClashes } from '@/lib/calendar';
import { CATEGORIES, MAX_CATEGORIES, MAX_TAGS, cleanTag, eventFacts, tagProblem, type CategoryKey } from '@/lib/categories';
import { loadPopularTags } from '@/lib/explore';
import { formatTime } from '@/lib/format';
import { formatDate } from '@/lib/format';
import { sizes, spacing } from '@/theme/tokens';
import { AddTile } from '../AddTile';
import { Button } from '../Button';
import { ChoiceRow } from '../ChoiceRow';
import { CoverImage } from '../CoverImage';
import { DateTimeField } from '../DateTimeField';
import { Dialog } from '../Dialog';
import { FadeSwap } from '../FadeSwap';
import { Divider } from '../Divider';
import { Icon } from '../Icon';
import { IconButton } from '../IconButton';
import { Input } from '../Input';
import { InviteFriendsDialog } from '../InviteFriendsDialog';
import { OptionCard } from '../OptionCard';
import { PaymentQr } from '../PaymentQr';
import { PersonChip } from '../PersonChip';
import { QuestionnaireSection } from '../questionnaire/QuestionnaireSection';
import { SegmentedControl } from '../SegmentedControl';
import { Screen } from '../Screen';
import { Chevron } from '../Chevron';
import { Chip } from '../Chip';
import { LocationPicker } from './LocationPicker';
import { Text } from '../Text';
import { Toggle } from '../Toggle';

type Props = {
  initial: Form;
};

/** Create / edit event (design 5b). Saves itself; closes back to where it was opened from. */
export function EventForm({ initial }: Props) {
  const { session, showNotice } = useAuth();
  const userId = session?.user.id;
  const editing = !!initial.id;
  // A started event is only deleted for you (it stays for guests); judged on the saved times.
  const started = editing && hasStarted(initial);
  const editingLive = editing && initial.status === 'published';


  const [form, setForm] = useState<Form>(initial);
  // Basic / Advanced tabs. An event that already uses advanced settings opens on Advanced.
  const [mode, setMode] = useState<FormMode>(editing && usesAdvancedSettings(initial) ? 'advanced' : 'basic');
  const advanced = mode === 'advanced';
  // What gets checked and saved: on Basic, the advanced settings are left out (the form
  // keeps them, so switching back to Advanced brings them back).
  const effective = useMemo(() => (advanced ? form : withoutAdvancedSettings(form)), [advanced, form]);
  const [attempted, setAttempted] = useState(false);
  const [saving, setSaving] = useState<'draft' | 'published' | null>(null);
  const [error, setError] = useState<string>();
  const [uploading, setUploading] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [categoryHint, setCategoryHint] = useState<string | null>(null);
  const [tagDraft, setTagDraft] = useState('');
  const [tagError, setTagError] = useState<string | null>(null);
  const [tagSuggestions, setTagSuggestions] = useState<{ tag: string; uses: number }[]>([]);

  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => ({ ...f, [key]: value }));

  // Host: something already in the phone's calendar at this time? (Read on the phone only.)
  const [clash, setClash] = useState<string | null>(null);
  const clashStart = form.startTime ? startsAt(form) : null;
  const clashEnd = endsAt(form);
  const startKey = clashStart?.getTime() ?? null;
  const endKey = clashEnd?.getTime() ?? null;
  useEffect(() => {
    if (!clashStart || started) {
      setClash(null);
      return;
    }
    let live = true;
    findClashes({ title: form.title || initial.title, start: clashStart, end: clashEnd }).then((list) => {
      if (!live) return;
      const [first, ...rest] = list;
      setClash(first ? `${first.title} at ${formatTime(first.start)}${rest.length ? ` and ${rest.length} more` : ''}` : null);
    });
    return () => {
      live = false;
    };
    // Only when the times change, not on every keystroke in the title.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startKey, endKey, started]);
  const errors: FormErrors = useMemo(() => {
    const found = attempted ? validateForPublish(effective) : {};
    // RSVP-by after the start is flagged as soon as it happens, not only on Publish.
    const rsvpConflict = rsvpByConflict(effective);
    return rsvpConflict ? { ...found, rsvpBy: rsvpConflict } : found;
  }, [attempted, effective]);

  // Advanced → Basic: fine before the event is live (the advanced settings are kept but not
  // used). Once it's live, not if any are filled in, so a save can't strip them from it.
  const switchMode = (next: FormMode) => {
    if (next === mode) return;
    if (next === 'basic' && usesAdvancedSettings(form)) {
      if (editingLive) {
        showNotice("Your event is live, so it can't go back to Basic. Your advanced settings stay as they are.");
        return;
      }
      showNotice("Advanced settings won't be used on Basic. They're kept if you switch back.");
    }
    setMode(next);
  };

  // Categories: suggested from the title / notes / place; the host's ticks win.
  const categories = formCategories(effective);
  const toggleCategory = (key: CategoryKey) => {
    setCategoryHint(null);
    if (categories.includes(key)) {
      set('categoryChoices', { ...form.categoryChoices, [key]: false });
    } else if (categories.length >= MAX_CATEGORIES) {
      setCategoryHint(`Up to ${MAX_CATEGORIES} — untick one first.`);
    } else {
      set('categoryChoices', { ...form.categoryChoices, [key]: true });
    }
  };

  // Own tags: existing ones are suggested as you type, so "run" / "running" don't split.
  const typedTag = cleanTag(tagDraft);
  useEffect(() => {
    if (!typedTag) {
      setTagSuggestions([]);
      return;
    }
    let live = true;
    const timer = setTimeout(() => {
      loadPopularTags(typedTag)
        .then((list) => live && setTagSuggestions(list.filter((t) => !form.tags.includes(t.tag))))
        .catch(() => live && setTagSuggestions([]));
    }, 300);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [typedTag, form.tags]);
  const addTag = (raw: string) => {
    const tag = cleanTag(raw);
    const problem = tagProblem(tag, form.tags);
    if (problem) {
      setTagError(problem);
      return;
    }
    set('tags', [...form.tags, tag]);
    setTagDraft('');
    setTagError(null);
  };
  // No payment asked = shows under Free in Explore.
  // Asking for payment, even without an amount, isn't Free.
  const facts = eventFacts(startsAt(effective), effective.payOn ? (parseCost(effective.payAmount) ?? -1) : 0);

  const [qrUploading, setQrUploading] = useState(false);
  const addQr = async () => {
    if (!userId) return;
    setQrUploading(true);
    try {
      const path = await pickAndUploadPaymentQr(userId, form.id ?? 'new');
      if (path) setForm((f) => ({ ...f, payQrPath: path }));
      if (path) paymentQrUrl(path).then((url) => set('payQrPreview', url));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not upload that photo.');
    } finally {
      setQrUploading(false);
    }
  };

  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  const addCover = async () => {
    if (!userId) return;
    setUploading(true);
    try {
      const url = await pickAndUploadCover(userId);
      if (url) set('coverUrl', url);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not upload that photo.');
    } finally {
      setUploading(false);
    }
  };

  const save = async (status: 'draft' | 'published') => {
    if (!userId) return;
    setError(undefined);
    if (rsvpByConflict(effective)) {
      setError('Fix the RSVP-by date first — it has to be before the event starts.');
      return;
    }
    if (status === 'published') {
      setAttempted(true);
      if (Object.keys(validateForPublish(effective)).length) {
        setError('Fix the highlighted fields to publish.');
        return;
      }
    } else if (!form.title.trim()) {
      setAttempted(true);
      setError('A draft needs at least a title.');
      return;
    } else if (onlineLinkProblem(effective)) {
      setAttempted(true);
      setError(onlineLinkProblem(effective));
      return;
    }
    setSaving(status);
    try {
      await saveEvent(effective, status, userId);
      showNotice(editingLive ? 'Changes saved.' : status === 'published' ? `"${form.title.trim()}" is live.` : 'Draft saved.');
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the event.');
      setSaving(null);
    }
  };

  const remove = async () => {
    if (!form.id) return;
    // Checked now, not when the form opened: it may have started in the meantime.
    const startedNow = hasStarted(initial);
    try {
      if (startedNow) await deleteFromArchive(form.id);
      else await deleteEvent(form.id);
      setConfirmDelete(false);
      showNotice(startedNow ? RESTORE_HINT : 'Event deleted.');
      // The event page this was opened from no longer exists: go all the way back to the tabs.
      if (router.canDismiss()) router.dismissAll();
      else router.replace('/');
    } catch (e) {
      setConfirmDelete(false);
      setError(e instanceof Error ? e.message : 'Could not delete the event.');
    }
  };

  // Pickers can't go out of order: on the same day, the end time starts after the
  // start time and the RSVP-by time stops at the start time.
  const sameDay = (a: Date | null, b: Date | null) => !!a && !!b && a.toDateString() === b.toDateString();
  const endTimeMin =
    form.startTime && (!form.multiDay || !form.endDate || sameDay(form.endDate, form.startDate))
      ? new Date(form.startTime.getTime() + 15 * 60_000)
      : undefined;
  const rsvpTimeMax = form.startTime && sameDay(form.rsvpByDate, form.startDate) ? form.startTime : undefined;

  // Hosts can pick friends to invite while creating the event (public or private).
  const inviteFriends = (
    <>
      {form.invitees.length > 0 && (
        <View style={styles.wrap}>
          {form.invitees.map((p) => (
            <PersonChip
              key={p.id}
              name={p.name}
              avatarUrl={p.avatar_url}
              onRemove={() => set('invitees', form.invitees.filter((x) => x.id !== p.id))}
            />
          ))}
        </View>
      )}
      <Button
        label={form.invitees.length ? `Invite friends · ${form.invitees.length}` : 'Invite friends'}
        variant="secondary"
        onPress={() => setInviteOpen(true)}
        fullWidth
      />
    </>
  );

  return (
    <Screen
      footer={
        <>
          <View style={styles.flex}>
            <Button label={editingLive ? 'Save changes' : 'Publish'} onPress={() => save('published')} loading={saving === 'published'} disabled={!!saving} fullWidth />
          </View>
          {/* Only for new events and drafts: a live event isn't turned back into a draft here. */}
          {!editingLive && (
            <Button label="Save draft" variant="secondary" onPress={() => save('draft')} loading={saving === 'draft'} disabled={!!saving} />
          )}
          {editing && <Button label="Delete" variant="dangerSoft" onPress={() => setConfirmDelete(true)} disabled={!!saving} />}
        </>
      }
    >
      {/* Header */}
      <View style={styles.header}>
        <IconButton icon={<Chevron direction="left" />} onPress={close} accessibilityLabel="Back" variant="ghost" />
        <Text variant="label" tone="muted">{editing ? 'Edit event' : 'New event'}</Text>
        {/* Keeps the title centred now that there's no close button. */}
        <View style={styles.headerSpacer} />
      </View>

      <Input
        size="title"
        value={form.title}
        onChangeText={(v) => set('title', v)}
        placeholder="Event title"
        error={errors.title}
        accessibilityLabel="Event title"
      />

      {/* Cover */}
      {form.coverUrl ? (
        <View style={styles.stack}>
          <CoverImage uri={form.coverUrl} accessibilityLabel="Cover photo" />
          <Button label="Change cover" variant="secondary" size="sm" onPress={addCover} loading={uploading} />
        </View>
      ) : (
        <AddTile
          title={uploading ? 'Uploading…' : '+ Add cover photo'}
          subtitle="shows on the event card and invite link"
          height={sizes.coverImage}
          onPress={addCover}
        />
      )}

      {/* Basic / Advanced: Advanced adds payment, questionnaire, notes and own tags. */}
      <SegmentedControl
        options={[
          { key: 'basic', label: 'Basic settings' },
          { key: 'advanced', label: 'Advanced settings' },
        ]}
        value={mode}
        onChange={switchMode}
        fullWidth
      />

      {/* Fades in on each switch, so it's visible even when the change is further down. */}
      <FadeSwap trigger={mode}>
        <Divider />

        {/* When */}
        <View style={styles.stack}>
          <View style={styles.spread}>
            <Text variant="eyebrow">When</Text>
            <Toggle label="Multiple days" value={form.multiDay} onChange={(v) => set('multiDay', v)} />
          </View>
          {started && <Text variant="small" tone="muted">It has started, so the start can't change. You can still change when it ends.</Text>}
          {form.multiDay ? (
            <View style={styles.row}>
              <View style={styles.flex}>
                <DateTimeField mode="date" value={form.startDate} onChange={(d) => set('startDate', d)} placeholder="Start date" size="sm" disabled={started} />
              </View>
              <Text variant="label" tone="subtle">—</Text>
              <View style={styles.flex}>
                <DateTimeField mode="date" value={form.endDate} onChange={(d) => set('endDate', d)} placeholder="End date" size="sm" minimumDate={form.startDate ?? undefined} />
              </View>
            </View>
          ) : (
            <DateTimeField mode="date" value={form.startDate} onChange={(d) => set('startDate', d)} placeholder="Date" disabled={started} />
          )}
          <View style={styles.row}>
            <View style={styles.flex}>
              <DateTimeField mode="time" value={form.startTime} onChange={(d) => set('startTime', d)} placeholder="Starts" disabled={started} />
            </View>
            <Text variant="label" tone="subtle">—</Text>
            <View style={styles.flex}>
              <DateTimeField
                mode="time"
                value={form.endTime}
                onChange={(d) => set('endTime', d)}
                placeholder="Ends"
                minimumDate={endTimeMin}
              />
            </View>
          </View>
          {(errors.start || errors.end) && <Text variant="small" tone="danger">{errors.start ?? errors.end}</Text>}
          {clash && <Text variant="small" tone="accent">{`Heads up: you have ${clash} in your calendar then.`}</Text>}
        </View>

        <Divider />

        {/* RSVP by */}
        <View style={styles.stack}>
          <View style={styles.spread}>
            <Text variant="eyebrow">RSVP by (optional)</Text>
            <Toggle value={form.rsvpByOn} onChange={(v) => set('rsvpByOn', v)} accessibilityLabel="RSVP deadline" />
          </View>
          {form.rsvpByOn ? (
            <>
              <View style={styles.row}>
                <View style={styles.flex}>
                  <DateTimeField
                    mode="date"
                    value={form.rsvpByDate}
                    onChange={(d) => set('rsvpByDate', d)}
                    placeholder="Date"
                    size="sm"
                    maximumDate={form.startDate ?? undefined}
                  />
                </View>
                <View style={styles.flex}>
                  <DateTimeField
                    mode="time"
                    value={form.rsvpByTime}
                    onChange={(d) => set('rsvpByTime', d)}
                    placeholder="Time"
                    size="sm"
                    maximumDate={rsvpTimeMax}
                  />
                </View>
              </View>
              <Text variant="small" tone={errors.rsvpBy ? 'danger' : 'subtle'}>
                {errors.rsvpBy ?? `Must fall before the start date${form.startDate ? ` — ${formatDate(form.startDate)}` : ''}.`}
              </Text>
            </>
          ) : (
            <Text variant="small" tone="subtle">RSVPs stay open until the event starts.</Text>
          )}
        </View>

        <Divider />

        {/* Where */}
        <View style={styles.stack}>
          <Text variant="eyebrow">Where</Text>
          <SegmentedControl
            options={[
              { key: 'place', label: 'Place' },
              { key: 'online', label: 'Online' },
            ]}
            value={form.locationType}
            onChange={(v) => set('locationType', v)}
          />
          {form.locationType === 'place' && (
            <>
              <Input
                value={form.location}
                onChangeText={(v) =>
                  // "TBC" (or nothing) hides the map, so drop the pin now: it belongs to
                  // the old place and mustn't come back when a new place is typed.
                  setForm((f) => ({ ...f, location: v, coords: isPlaceTbc(v) || !v.trim() ? null : f.coords }))
                }
                placeholder="Address or place (or TBC)"
                error={errors.location}
              />
              {/* "TBC": nothing to find on the map yet. */}
              {!isPlaceTbc(form.location) && (
                <LocationPicker place={form.location} coords={form.coords} onChange={(c) => set('coords', c)} />
              )}
              <View style={styles.row}>
                <View style={styles.flex}>
                  <Input
                    size="sm"
                    value={form.mapLink}
                    onChangeText={(v) => set('mapLink', v)}
                    placeholder="Map or venue link (opens from Directions)"
                    autoCapitalize="none"
                    keyboardType="url"
                  />
                </View>
                {/* Find the place in Google Maps, then Share → Copy link and paste it here. */}
                <IconButton
                  icon={<Icon name={{ ios: 'map', android: 'map' }} tone="accent" />}
                  onPress={() => Linking.openURL(googleMapsSearchUrl(form.location))}
                  accessibilityLabel="Find it in Google Maps"
                  variant="outline"
                />
              </View>
            </>
          )}
          {form.locationType === 'online' && (
            <Input
              value={form.onlineLink}
              onChangeText={(v) => set('onlineLink', v)}
              placeholder="Meeting link (Zoom, Meet, Teams…) — optional"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              error={errors.location}
              hint="Only you and guests who are going can see the link."
            />
          )}
        </View>

        <Divider />

        {/* Who can see this */}
        <View style={styles.stack}>
          <Text variant="eyebrow">Who can see this</Text>
          <View style={styles.row}>
            <OptionCard
              title="Public"
              subtitle="Anyone can find it in Explore and on your profile"
              selected={form.visibility === 'public'}
              onPress={() => set('visibility', 'public')}
            />
            <OptionCard
              title="Private"
              subtitle="Invite only, hidden from profile"
              selected={form.visibility === 'private'}
              onPress={() => set('visibility', 'private')}
            />
          </View>

          {/* Private events always approve guests' invites, so there's nothing to switch. */}
          {form.visibility === 'public' ? (
            <>
              <View style={styles.spread}>
                <Text variant="label" tone="strong">Approve each guest</Text>
                <Toggle value={form.approveGuests} onChange={(v) => set('approveGuests', v)} accessibilityLabel="Approve each guest" />
              </View>
              <Text variant="small" tone="subtle">
                {form.approveGuests
                  ? 'People ask to join and you accept each one. Your own invite link and people you pick get straight in.'
                  : 'Anyone who can see the event can join straight away.'}
              </Text>
            </>
          ) : (
            <Text variant="small" tone="subtle">
              Your own invite link and people you pick get straight in. Anyone a guest invites asks to join, and you accept each one.
            </Text>
          )}

          {form.visibility === 'public' ? (
            <View style={styles.stack}>
              <Text variant="eyebrow">No. of pax</Text>
              <ChoiceRow selected={form.capacityMode === 'limit'} onPress={() => set('capacityMode', 'limit')} accessibilityLabel="Set a limit">
                <View style={styles.flex}>
                  <Input
                    size="sm"
                    value={form.capacity}
                    onChangeText={(v) => setForm((f) => ({ ...f, capacity: v.replace(/\D/g, ''), capacityMode: 'limit' }))}
                    onFocus={() => set('capacityMode', 'limit')}
                    placeholder="Set a limit"
                    keyboardType="number-pad"
                  />
                </View>
                <Text variant="label" tone="muted">max</Text>
              </ChoiceRow>
              <ChoiceRow selected={form.capacityMode === 'unlimited'} onPress={() => set('capacityMode', 'unlimited')}>
                <Text variant="bodyStrong">Unlimited</Text>
              </ChoiceRow>
              {errors.capacity && <Text variant="small" tone="danger">{errors.capacity}</Text>}
              {inviteFriends}
            </View>
          ) : (
            <View style={styles.stack}>
              {inviteFriends}
              <View style={styles.spread}>
                <Text variant="label" tone="strong">Allow others to invite</Text>
                <Toggle value={form.allowGuestInvites} onChange={(v) => set('allowGuestInvites', v)} accessibilityLabel="Allow others to invite" />
              </View>
              {form.allowGuestInvites && (
                <View style={styles.spread}>
                  <Text variant="label" tone="strong">Maximum no. of pax</Text>
                  <View style={styles.paxInput}>
                    <Input
                      size="sm"
                      value={form.maxPax}
                      onChangeText={(v) => set('maxPax', v.replace(/\D/g, ''))}
                      keyboardType="number-pad"
                      placeholder="30"
                      accessibilityLabel="Maximum number of guests"
                    />
                  </View>
                </View>
              )}
              {errors.capacity && <Text variant="small" tone="danger">{errors.capacity}</Text>}
              {inviteFriends}
            </View>
          )}
        </View>

        {advanced && (
          <>
            <Divider />

            {/* How to pay: details only reach guests once they're confirmed going. */}
            <View style={styles.stack}>
              <View style={styles.spread}>
                <Text variant="eyebrow">Guests pay to join</Text>
                <Toggle value={form.payOn} onChange={(v) => set('payOn', v)} accessibilityLabel="Guests pay to join" />
              </View>
              {form.payOn ? (
                <>
                  <Input
                    size="sm"
                    value={form.payAmount}
                    onChangeText={(v) => set('payAmount', v.replace(/[^\d.]/g, ''))}
                    placeholder="Amount in $, e.g. 5 (optional)"
                    keyboardType="decimal-pad"
                    accessibilityLabel="Amount in dollars"
                  />
                  <Input
                    value={form.payDetails}
                    onChangeText={(v) => set('payDetails', v)}
                    placeholder="How to pay, e.g. PayNow 9123 4567, your name as the reference"
                    multiline
                    maxLength={300}
                    accessibilityLabel="How to pay"
                  />
                  {form.payQrPath ? (
                    <View style={styles.row}>
                      <PaymentQr uri={form.payQrPreview} />
                      <View style={styles.stack}>
                        <Button label="Change" variant="secondary" size="sm" onPress={addQr} loading={qrUploading} />
                        <Button
                          label="Remove"
                          variant="ghost"
                          size="sm"
                          onPress={() => setForm((f) => ({ ...f, payQrPath: null, payQrPreview: null }))}
                        />
                      </View>
                    </View>
                  ) : (
                    <AddTile
                      title={qrUploading ? 'Uploading…' : '+ Add PayNow QR (optional)'}
                      subtitle="a screenshot from your banking app"
                      onPress={addQr}
                    />
                  )}
                  {errors.cost && <Text variant="small" tone="danger">{errors.cost}</Text>}
                  <Text variant="small" tone="subtle">
                    Everyone sees the amount. Only you and guests who are confirmed going see how to pay, and they can tick “I've paid”.
                  </Text>
                </>
              ) : (
                <Text variant="small" tone="subtle">No payment: it shows under Free in Explore.</Text>
              )}
            </View>

            <Divider />

            <View style={styles.stack}>
              <QuestionnaireSection questions={form.questions} onChange={(q) => set('questions', q)} />
              {errors.questions && <Text variant="small" tone="danger">{errors.questions}</Text>}
            </View>

            <Input
              value={form.notes}
              onChangeText={(v) => set('notes', v)}
              placeholder="Additional notes…"
              multiline
              accessibilityLabel="Additional notes"
              hint="Links (a WhatsApp group, a Google Form…) can be tapped on the event page. Everyone who can see the event sees the notes."
            />
          </>
        )}

        {/* What's it about: only public events show in Explore. */}
        {form.visibility === 'public' && (
          <>
            <Divider />
            <View style={styles.stack}>
              <Text variant="eyebrow">What's it about?</Text>
              <Text variant="small" tone="subtle">
                {`Highlighted ones are suggested from your title${advanced ? ' and notes' : ''}. Tap to change (up to ${MAX_CATEGORIES}).`}
              </Text>
              <View style={styles.wrap}>
                {CATEGORIES.map((c) => (
                  <Chip key={c.key} label={c.label} selected={categories.includes(c.key)} onPress={() => toggleCategory(c.key)} />
                ))}
              </View>
              {categoryHint && <Text variant="small" tone="accent">{categoryHint}</Text>}

              {/* Own tags: an advanced setting. */}
              {advanced && (
                <>
                  <Text variant="eyebrow">Your own tags (optional)</Text>
                  {form.tags.length > 0 && (
                    <View style={styles.wrap}>
                      {form.tags.map((t) => (
                        <Chip key={t} label={`${t}  ✕`} selected onPress={() => set('tags', form.tags.filter((x) => x !== t))} />
                      ))}
                    </View>
                  )}
                  {form.tags.length < MAX_TAGS && (
                    <Input
                      size="sm"
                      value={tagDraft}
                      onChangeText={(v) => {
                        setTagDraft(v);
                        setTagError(null);
                      }}
                      onSubmitEditing={() => addTag(tagDraft)}
                      placeholder="Add a tag, e.g. sunrise run"
                      autoCapitalize="none"
                      autoCorrect={false}
                      returnKeyType="done"
                      maxLength={40}
                      accessibilityLabel="Add your own tag"
                      error={tagError ?? undefined}
                    />
                  )}
                  {!!typedTag && (
                    <View style={styles.wrap}>
                      {tagSuggestions.map((t) => (
                        <Chip key={t.tag} label={`${t.tag} · ${t.uses}`} onPress={() => addTag(t.tag)} />
                      ))}
                      {!tagSuggestions.some((t) => t.tag === typedTag) && (
                        <Chip label={`+ Add “${typedTag}”`} onPress={() => addTag(typedTag)} />
                      )}
                    </View>
                  )}
                </>
              )}
              {facts.length > 0 && (
                <Text variant="small" tone="subtle">{`Added automatically: ${facts.join(' · ')}`}</Text>
              )}
            </View>
          </>
        )}
      </FadeSwap>

      {error && <Text variant="small" tone="danger">{error}</Text>}

      <InviteFriendsDialog
        visible={inviteOpen}
        userId={userId}
        selected={form.invitees}
        onDone={(people) => {
          set('invitees', people);
          setInviteOpen(false);
        }}
        onClose={() => setInviteOpen(false)}
      />

      <Dialog
        visible={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title={started ? 'Delete it for yourself?' : 'Delete this event?'}
        message={
          started
            ? "It's already started, so it stays for your guests, with its photos and their memories. It leaves your profile and archive (you can put it back from Settings → Your events)."
            : "Its questionnaire answers and invites go too. This can't be undone."
        }
        actions={
          <>
            <Button label="Keep it" variant="secondary" size="sm" onPress={() => setConfirmDelete(false)} />
            <Button label={started ? 'Delete for me' : 'Delete event'} variant="danger" size="sm" onPress={remove} />
          </>
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerSpacer: { width: sizes.iconButton },
  stack: { gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  spread: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs + 2 },
  flex: { flex: 1 },
  paxInput: { width: sizes.paxInput },
});
