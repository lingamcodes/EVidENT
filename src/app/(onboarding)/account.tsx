import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Input, Screen, SegmentedControl, StepProgress, Text } from '@/components';
import { signOut, useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { cleanUsername, useUsernameCheck, usernameMessage } from '@/lib/username';
import { spacing } from '@/theme/tokens';

type AccountType = 'individual' | 'org';

/** Onboarding 1 of 3 (design 10a): who you are and your handle. */
export default function AccountStep() {
  const { session, profile } = useAuth();
  const userId = session?.user.id;

  const [accountType, setAccountType] = useState<AccountType>(profile?.account_type ?? 'individual');
  const [name, setName] = useState(profile?.name ?? '');
  const [username, setUsername] = useState(profile?.username ?? '');
  const [status, setStatus] = useUsernameCheck(username, userId, profile?.username);
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);


  const ready = name.trim().length > 0 && status === 'available';

  const save = async () => {
    if (!userId) return;
    setSaving(true);
    setError(undefined);
    const { error: updateError } = await supabase
      .from('users')
      .update({ account_type: accountType, name: name.trim(), username })
      .eq('id', userId);

    setSaving(false);
    if (updateError) {
      if (updateError.code === '23505') setStatus('taken');
      else setError(updateError.message);
      return;
    }
    router.push('/profile');
  };

  const message = usernameMessage[status];

  return (
    <Screen>
      <StepProgress total={3} current={1} />
      <View style={{ gap: spacing.xs }}>
        <Text variant="eyebrow">Step 1 of 3</Text>
        <Text variant="title">Make your account</Text>
        <Text variant="body" tone="muted">A name and a handle. Everything else can wait.</Text>
      </View>

      <View style={{ gap: spacing.sm }}>
        <Text variant="eyebrow">I'm joining as</Text>
        <SegmentedControl
          options={[
            { key: 'individual', label: 'Myself' },
            { key: 'org', label: 'An organisation' },
          ]}
          value={accountType}
          onChange={setAccountType}
        />
      </View>

      <View style={{ gap: spacing.md }}>
        <Input
          label={accountType === 'org' ? 'Organisation name' : 'Your name'}
          value={name}
          onChangeText={setName}
          autoComplete={accountType === 'org' ? 'off' : 'name'}
        />
        <Input
          label="Username"
          prefix="@"
          value={username}
          onChangeText={(v) => setUsername(cleanUsername(v))}
          autoCapitalize="none"
          autoCorrect={false}
          success={status === 'available' ? message : undefined}
          error={status === 'invalid' || status === 'taken' ? message : undefined}
          hint={status === 'checking' ? message : undefined}
        />
      </View>

      {error && <Text variant="small" tone="danger">{error}</Text>}
      <Button label="Continue" onPress={save} loading={saving} disabled={!ready} fullWidth />
      <Button label="Not you? Sign out" variant="ghost" onPress={signOut} />
    </Screen>
  );
}
