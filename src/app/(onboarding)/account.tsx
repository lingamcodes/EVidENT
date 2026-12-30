import { Redirect, router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, ChoiceRow, Input, Screen, SegmentedControl, StepProgress, Text } from '@/components';
import { onboardingRedirect, signOut, useAuth } from '@/lib/auth';
import { siteUrl } from '@/lib/links';
import { supabase } from '@/lib/supabase';
import { cleanUsername, useUsernameCheck, usernameMessage } from '@/lib/username';
import { spacing } from '@/theme/tokens';

type AccountType = 'individual' | 'org';

/** Onboarding 1 of 3 (design 10a): who you are and your handle. */
export default function AccountStep() {
  const { session, profile, showNotice, refreshProfile } = useAuth();
  const userId = session?.user.id;

  const [accountType, setAccountType] = useState<AccountType>(profile?.account_type ?? 'individual');
  const [name, setName] = useState(profile?.name ?? '');
  const [username, setUsername] = useState(profile?.username ?? '');
  const [status, setStatus] = useUsernameCheck(username, userId, profile?.username);
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [agreed, setAgreed] = useState(!!profile?.terms_accepted_at);

  const ready = name.trim().length > 0 && status === 'available' && agreed;

  const openPage = (path: string) => {
    const url = siteUrl(path);
    if (url) WebBrowser.openBrowserAsync(url);
    else showNotice("The website address isn't set up yet.");
  };

  const save = async () => {
    if (!userId) return;
    setSaving(true);
    setError(undefined);
    const { error: updateError } = await supabase
      .from('users')
      // The server stamps its own time on terms_accepted_at, once.
      .update({ account_type: accountType, name: name.trim(), username, terms_accepted_at: new Date().toISOString() })
      .eq('id', userId);

    if (updateError) {
      setSaving(false);
      if (updateError.code === '23505') setStatus('taken');
      else setError(updateError.message);
      return;
    }
    // Steps 2 and 3 open only once step 1 is saved (stepOneDone), so load it first.
    await refreshProfile();
    setSaving(false);
    router.push('/profile');
  };

  const message = usernameMessage[status];


  // Every sign-up does the steps in order (see _layout.tsx).
  const goTo = onboardingRedirect('account', profile);
  if (goTo) return <Redirect href={goTo} />;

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

      <View style={{ gap: spacing.xs }}>
        <ChoiceRow marker="checkbox" selected={agreed} onPress={() => setAgreed((a) => !a)}>
          <View style={{ flex: 1 }}>
            <Text variant="body">I'm 13 or older, and I've read and agree to the Terms and Privacy Policy.</Text>
          </View>
        </ChoiceRow>
        <View style={{ flexDirection: 'row', gap: spacing.md }}>
          <Button label="Terms" variant="ghost" size="xs" onPress={() => openPage('/terms')} />
          <Button label="Privacy Policy" variant="ghost" size="xs" onPress={() => openPage('/privacy')} />
        </View>
      </View>

      {error && <Text variant="small" tone="danger">{error}</Text>}
      <Button label="Continue" onPress={save} loading={saving} disabled={!ready} fullWidth />
      <Button label="Not you? Sign out" variant="ghost" onPress={signOut} />
    </Screen>
  );
}
