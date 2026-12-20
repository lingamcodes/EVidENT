import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { View } from 'react-native';

import { AppleSignInButton, Button, Divider, Screen, Text } from '@/components';
import { useAuth, useGoogleSignIn } from '@/lib/auth';
import { siteUrl } from '@/lib/links';
import { spacing } from '@/theme/tokens';

export default function WelcomeScreen() {
  const google = useGoogleSignIn();
  const { showNotice } = useAuth();
  const openPage = (path: string) => {
    const url = siteUrl(path);
    if (url) WebBrowser.openBrowserAsync(url);
    else showNotice("The website address isn't set up yet.");
  };

  return (
    <Screen>
      <View style={{ gap: spacing.sm, paddingTop: spacing.xxxl }}>
        <Text variant="display">Evlore</Text>
        <Text variant="body" tone="muted">
          Build Your Lore. Host, join and remember the things your people do together.
        </Text>
      </View>

      <View style={{ gap: spacing.sm }}>
        <AppleSignInButton />
        <Button label="Continue with Google" variant="secondary" onPress={google.start} loading={google.busy} fullWidth />
        {google.error && <Text variant="small" tone="danger">{google.error}</Text>}
      </View>

      <Divider label="or" />

      <View style={{ gap: spacing.sm }}>
        <Button label="Sign in" onPress={() => router.push('/log-in')} fullWidth />
        <Button label="New here? Sign up with email" variant="ghost" onPress={() => router.push('/sign-up')} fullWidth />
      </View>

      <View style={{ gap: spacing.xs }}>
        <Text variant="caption" align="center">
          By continuing you confirm you're 13 or older and agree to the Terms, community rules and Privacy Policy. Be normal.
        </Text>
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: spacing.md }}>
          <Button label="Terms" variant="ghost" size="xs" onPress={() => openPage('/terms')} />
          <Button label="Privacy Policy" variant="ghost" size="xs" onPress={() => openPage('/privacy')} />
        </View>
      </View>
    </Screen>
  );
}
