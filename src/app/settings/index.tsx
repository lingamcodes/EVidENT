import Constants from 'expo-constants';
import * as WebBrowser from 'expo-web-browser';
import { router, type Href } from 'expo-router';
import { View } from 'react-native';

import { Icon, IconButton, ListRow, Screen, SectionHeader, Text } from '@/components';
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

      <View style={{ gap: spacing.xs }}>
        <SectionHeader title="Account" />
        <View>
          <ListRow label="Edit profile" onPress={() => router.push('/settings/profile' as Href)} />
          <ListRow label="Email" detail={profile?.email ?? session?.user.email ?? ''} divided />
          <ListRow
            label={profile?.has_password ? 'Change password' : 'Add a password'}
            onPress={() => router.push('/set-password')}
            divided
          />
          <ListRow label="Sign-in methods" detail={providers} divided />
        </View>
      </View>

      <View style={{ gap: spacing.xs }}>
        <SectionHeader title="Privacy & safety" />
        <ListRow label="Blocked accounts" onPress={() => router.push('/settings/blocked' as Href)} />
      </View>

      <View style={{ gap: spacing.xs }}>
        <SectionHeader title="Notifications" />
        <ListRow label="Push notifications" detail="Coming soon" />
      </View>

      <View style={{ gap: spacing.xs }}>
        <SectionHeader title="Support" />
        <View>
          <ListRow label="Contact us" onPress={() => contact('Evident: question')} />
          <ListRow label="Report a problem" onPress={() => contact('Evident: problem report')} divided />
        </View>
      </View>

      <View style={{ gap: spacing.xs }}>
        <SectionHeader title="About" />
        <View>
          <ListRow label="Terms of Service" onPress={() => openPage('/terms')} />
          <ListRow label="Privacy Policy" onPress={() => openPage('/privacy')} divided />
          <ListRow label="Version" detail={Constants.expoConfig?.version ?? '—'} divided />
          {__DEV__ && (
            <ListRow label="Developer: components gallery" onPress={() => router.push('/dev-components')} divided />
          )}
        </View>
      </View>

      <View>
        <ListRow label="Sign out" onPress={signOut} />
        <ListRow label="Delete account" tone="danger" onPress={() => router.push('/settings/delete-account' as Href)} divided />
      </View>
    </Screen>
  );
}
