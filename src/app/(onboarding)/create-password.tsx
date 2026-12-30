import { Redirect } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Input, Screen, Text } from '@/components';
import { MIN_PASSWORD_LENGTH, onboardingRedirect, setPassword, signOut, useAuth } from '@/lib/auth';
import { spacing } from '@/theme/tokens';

/**
 * Google/Apple sign-ins land here first: their email (locked) and a password, so they
 * can also log in by email. No name field — it comes from Google or Apple, and onboarding
 * step 1 lets them check it. (The email sign-up page still asks for a name.)
 */
export default function CreatePasswordScreen() {
  const { session, profile, refreshProfile } = useAuth();
  const email = session?.user.email ?? profile?.email ?? '';
  const userId = session?.user.id;
  const provider = session?.user.app_metadata.provider === 'apple' ? 'Apple' : 'Google';

  const [password, setPw] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const tooShort = password.length > 0 && password.length < MIN_PASSWORD_LENGTH;
  const ready = password.length >= MIN_PASSWORD_LENGTH;

  const submit = async () => {
    if (!userId) return;
    setBusy(true);
    setError(undefined);
    try {
      await setPassword(userId, password);
      // has_password is now true, so this screen sends you on to step 1 (onboardingRedirect).
      await refreshProfile();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save your password.');
      setBusy(false);
    }
  };


  // Every sign-up does the steps in order (see _layout.tsx).
  const goTo = onboardingRedirect('create-password', profile);
  if (goTo) return <Redirect href={goTo} />;

  return (
    <Screen>
      <View style={{ gap: spacing.xs, paddingTop: spacing.xl }}>
        <Text variant="title">Make your account</Text>
        <Text variant="body" tone="muted">
          You're in with {provider}. Add a password so you can also log in with your email.
        </Text>
      </View>

      <View style={{ gap: spacing.md }}>
        <Input label="Email" value={email} editable={false} hint={`From your ${provider} account`} />
        <Input
          label="Password"
          value={password}
          onChangeText={setPw}
          secureTextEntry
          autoComplete="new-password"
          textContentType="newPassword"
          hint={`At least ${MIN_PASSWORD_LENGTH} characters`}
          error={tooShort ? `At least ${MIN_PASSWORD_LENGTH} characters` : undefined}
        />
        {error && <Text variant="small" tone="danger">{error}</Text>}
        <Button label="Continue" onPress={submit} loading={busy} disabled={!ready} fullWidth />
      </View>

      <Button label="Not you? Sign out" variant="ghost" onPress={signOut} />
    </Screen>
  );
}
