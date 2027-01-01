import Constants from 'expo-constants';
import * as WebBrowser from 'expo-web-browser';
import { router, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { Chevron, Icon, IconButton, ListRow, Screen, SectionHeader, Text, Toggle } from '@/components';
import { signOut, useAuth } from '@/lib/auth';
import { downloadMyData } from '@/lib/exportData';
import { pushEnabled, pushSupported, turnOffPush, turnOnPush } from '@/lib/push';
import { markDataChanged } from '@/lib/freshness';
import { emailSupport, siteUrl } from '@/lib/links';
import { supabase } from '@/lib/supabase';
import { spacing } from '@/theme/tokens';

const PROVIDER_NAMES: Record<string, string> = { email: 'Email', google: 'Google', apple: 'Apple' };

/** Settings (from ··· on your profile), grouped the way Instagram / Luma do it. */
export default function SettingsScreen() {
  const { session, profile, refreshProfile, showNotice } = useAuth();
  // Shown straight away; put back if saving fails.
  const [isPrivate, setIsPrivate] = useState<boolean | null>(null);
  const [exporting, setExporting] = useState(false);
  const [push, setPush] = useState(false);
  useEffect(() => {
    pushEnabled().then(setPush).catch(() => {});
  }, []);
  const togglePush = async (on: boolean) => {
    setPush(on);
    try {
      if (!on) return await turnOffPush();
      if (!(await turnOnPush())) {
        setPush(false);
        showNotice('Notifications are off for Evlore in your phone\'s Settings. Turn them on there first.');
      }
    } catch (e) {
      setPush(!on);
      showNotice(e instanceof Error ? e.message : 'Could not change notifications.');
    }
  };
  const exportData = async () => {
    setExporting(true);
    try {
      await downloadMyData();
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'Could not prepare your data.');
    } finally {
      setExporting(false);
    }
  };
  const privateShown = isPrivate ?? profile?.is_private ?? false;
  const providers = ((session?.user.app_metadata?.providers as string[] | undefined) ?? [session?.user.app_metadata?.provider])
    .filter(Boolean)
    .map((p) => PROVIDER_NAMES[p as string] ?? p)
    .join(', ');

  const openPage = (path: string) => {
    const url = siteUrl(path);
    if (url) WebBrowser.openBrowserAsync(url);
    else showNotice('The website address isn\'t set up yet.');
  };
  const setPrivate = async (next: boolean) => {
    if (!session) return;
    setIsPrivate(next);
    const { error } = await supabase.from('users').update({ is_private: next }).eq('id', session.user.id);
    if (error) {
      setIsPrivate(!next);
      return showNotice(error.message);
    }
    markDataChanged();
    showNotice(next ? 'Your profile is now private.' : 'Your profile is now public.');
    refreshProfile();
  };

  const contact = (subject: string) => {
    emailSupport(subject);
  };

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <IconButton
          icon={<Chevron direction="left" />}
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
        <SectionHeader title="Events" />
        <View>
          <ListRow label="Your events" detail="Incl. deleted from archive" onPress={() => router.push('/settings/events' as Href)} />
        </View>
      </View>

      <View style={{ gap: spacing.xs }}>
        <SectionHeader title="Privacy & safety" />
        <View>
          <ListRow
            label="Private profile"
            onPress={() => setPrivate(!privateShown)}
            trailing={<Toggle value={privateShown} onChange={setPrivate} accessibilityLabel="Private profile" />}
          />
          <Text variant="small" tone="muted">
            {profile?.account_type === 'org'
              ? privateShown
                ? 'People ask to follow you. Only your followers see your followers and events.'
                : 'Anyone can follow you and see your followers and events.'
              : privateShown
                ? 'Only your friends see your friends and events. Others see only what you share.'
                : 'Anyone can see your friends and the events you host or go to.'}
          </Text>
          <ListRow label="Blocked accounts" onPress={() => router.push('/settings/blocked' as Href)} divided />
          <ListRow
            label="Download my data"
            detail={exporting ? 'Preparing…' : undefined}
            onPress={exporting ? undefined : exportData}
            divided
          />
        </View>
      </View>

      <View style={{ gap: spacing.xs }}>
        <SectionHeader title="Notifications" />
        {pushSupported ? (
          <ListRow
            label="Push notifications"
            onPress={() => togglePush(!push)}
            trailing={<Toggle value={push} onChange={togglePush} accessibilityLabel="Push notifications" />}
          />
        ) : (
          <ListRow label="Push notifications" detail="Not in Expo Go" />
        )}
      </View>

      <View style={{ gap: spacing.xs }}>
        <SectionHeader title="Support" />
        <View>
          <ListRow label="Contact us" onPress={() => contact('Evlore: question')} />
          <ListRow label="Report a problem" onPress={() => contact('Evlore: problem report')} divided />
        </View>
      </View>

      <View style={{ gap: spacing.xs }}>
        <SectionHeader title="About" />
        <View>
          <ListRow label="Terms of Service" onPress={() => openPage('/terms')} />
          <ListRow label="Privacy Policy" onPress={() => openPage('/privacy')} divided />
          <ListRow label="Version" detail={Constants.expoConfig?.version ?? '—'} divided />
          {/* Both fonts are under the SIL Open Font License (no credit required; shown anyway). */}
          <ListRow label="Fonts: Inter Tight and Figtree" detail="openfontlicense.org" onPress={() => WebBrowser.openBrowserAsync('https://openfontlicense.org')} divided />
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
