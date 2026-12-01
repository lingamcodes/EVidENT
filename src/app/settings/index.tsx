import Constants from 'expo-constants';
import * as WebBrowser from 'expo-web-browser';
import { router, type Href } from 'expo-router';
import { View } from 'react-native';

import { Button, Card, Icon, IconButton, ListRow, Screen, SectionHeader, Text } from '@/components';
import { signOut, useAuth } from '@/lib/auth';
import { emailSupport, siteUrl } from '@/lib/links';
import { spacing } from '@/theme/tokens';

const PROVIDER_NAMES: Record<string, string> = { email: 'Email', google: 'Google', apple: 'Apple' };

/** Settings (from ··· on your profile), grouped the way Instagram / Luma do it. */
export default function SettingsScreen() {
  const { session, profile, showNotice } = useAuth();
  const providers = ((session?.user.app_metadata?.providers as string[] | undefined) ?? [session?.user.app_metadata?.provider])
    .filter(Boolean)
    .map((p) => PROVIDER_NAMES[p as string] ?? p)
    .join(', ');

  const openPage = (path: string) => {
    const url = siteUrl(path);
    if (url) WebBrowser.openBrowserAsync(url);
    else showNotice('The website address isn\'t set up yet.');
  };
  const contact = (subject: string) => {
    if (!emailSupport(subject)) showNotice('Support email coming soon.');
  };

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <IconButton
          icon={<Icon name={{ ios: 'chevron.left', android: 'chevron_left' }} size="lg" />}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          accessibilityLabel="Back"
          variant="ghost"
        />
        <Text variant="title">Settings</Text>
      </View>

      <View style={{ gap: spacing.sm }}>
        <SectionHeader title="Account" />
        <Card padding="none">
          <ListRow label="Edit profile" onPress={() => router.push('/settings/profile' as Href)} />
          <ListRow label="Email" detail={profile?.email ?? session?.user.email ?? ''} divided />
          <ListRow
            label={profile?.has_password ? 'Change password' : 'Add a password'}
            onPress={() => router.push('/set-password')}
            divided
          />
          <ListRow label="Sign-in methods" detail={providers} divided />
        </Card>
      </View>

      <View style={{ gap: spacing.sm }}>
        <SectionHeader title="Privacy & safety" />
        <Card padding="none">
          <ListRow label="Blocked accounts" onPress={() => router.push('/settings/blocked' as Href)} />
        </Card>
      </View>

      <View style={{ gap: spacing.sm }}>
        <SectionHeader title="Notifications" />
        <Card padding="none">
          <ListRow label="Push notifications" detail="Coming soon" />
        </Card>
      </View>

      <View style={{ gap: spacing.sm }}>
        <SectionHeader title="Support" />
        <Card padding="none">
          <ListRow label="Contact us" onPress={() => contact('Evident: question')} />
          <ListRow label="Report a problem" onPress={() => contact('Evident: problem report')} divided />
        </Card>
      </View>

      <View style={{ gap: spacing.sm }}>
        <SectionHeader title="About" />
        <Card padding="none">
          <ListRow label="Terms of Service" onPress={() => openPage('/terms')} />
          <ListRow label="Privacy Policy" onPress={() => openPage('/privacy')} divided />
          <ListRow label="Version" detail={Constants.expoConfig?.version ?? '—'} divided />
          {__DEV__ && (
            <ListRow label="Developer: components gallery" onPress={() => router.push('/dev-components')} divided />
          )}
        </Card>
      </View>

      <View style={{ gap: spacing.sm }}>
        <Button label="Sign out" variant="secondary" onPress={signOut} fullWidth />
        <Card padding="none">
          <ListRow label="Delete account" tone="danger" onPress={() => router.push('/settings/delete-account' as Href)} />
        </Card>
      </View>
    </Screen>
  );
}
