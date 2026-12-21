import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Chevron, ChoiceRow, Icon, IconButton, Input, Screen, Text } from '@/components';
import { useAuth } from '@/lib/auth';
import { REPORT_REASONS, sendReport, type ReportReason } from '@/lib/safety';
import { spacing } from '@/theme/tokens';

const DETAILS_MAX = 1000;

/** Report a person or an event: a reason and optional details, sent for review. */
export default function ReportScreen() {
  const { user, event, photo, post, name } = useLocalSearchParams<{
    user?: string;
    event?: string;
    photo?: string;
    post?: string;
    name?: string;
  }>();
  const { session, showNotice } = useAuth();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string>();

  const what = photo ? 'photo' : post ? 'post' : event ? 'event' : 'person';

  const send = async () => {
    if (!session || !reason) return;
    setSending(true);
    setError(undefined);
    try {
      await sendReport(session.user.id, { userId: user, eventId: event, photo }, reason, details);
      showNotice('Thanks, your report was sent. We review every report.');
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send the report.');
      setSending(false);
    }
  };

  return (
    <Screen
      footer={
        <View style={{ flex: 1 }}>
          <Button label="Send report" variant="danger" onPress={send} loading={sending} disabled={!reason} fullWidth />
        </View>
      }
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <IconButton
          icon={<Chevron direction="left" />}
          onPress={() => router.back()}
          accessibilityLabel="Back"
          variant="ghost"
        />
        <Text variant="title">Report</Text>
      </View>

      <View style={{ gap: spacing.xs }}>
        <Text variant="heading">
          {name && (what === 'event' || what === 'person')
            ? `What's wrong with ${what === 'event' ? `"${name}"` : name}?`
            : `What's wrong with this ${what}?`}
        </Text>
        <Text variant="body" tone="muted">
          Reports are private: {what === 'event' ? 'the host' : what === 'person' ? 'they' : 'nobody'} won't know who sent it.
        </Text>
      </View>

      <View style={{ gap: spacing.sm }} accessibilityRole="radiogroup">
        {REPORT_REASONS.filter((r) => r.key !== 'photo' || what === 'event' || what === 'post').map((r) => (
          <ChoiceRow key={r.key} selected={reason === r.key} onPress={() => setReason(r.key)} accessibilityLabel={r.label}>
            <Text variant="bodyStrong">{r.label}</Text>
          </ChoiceRow>
        ))}
      </View>

      <Input
        label="Anything else we should know? (optional)"
        value={details}
        onChangeText={setDetails}
        maxLength={DETAILS_MAX}
        multiline
        hint={`${details.length} / ${DETAILS_MAX}`}
      />

      {error && <Text variant="small" tone="danger">{error}</Text>}
    </Screen>
  );
}
