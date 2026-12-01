import { router } from 'expo-router';
import { View } from 'react-native';

import { Button, Divider, Screen } from '@/components';
import { ProfileView } from '@/components/profile/ProfileView';
import { signOut, useAuth } from '@/lib/auth';
import { spacing } from '@/theme/tokens';

/** Your own profile (design 3c). */
export default function YouScreen() {
  const { session, profile } = useAuth();
  if (!session) return null;

  return (
    <Screen>
      <ProfileView userId={session.user.id} />

      <Divider />

      {/* TEMP: these move to the Settings screen (next step). */}
      <View style={{ gap: spacing.sm }}>
        <Button
          label={profile?.has_password ? 'Change password' : 'Add a password'}
          variant="secondary"
          onPress={() => router.push('/set-password')}
          fullWidth
        />
        <Button label="Sign out" variant="dangerSoft" onPress={signOut} fullWidth />
        {__DEV__ && (
          <Button label="Dev: components gallery" variant="ghost" onPress={() => router.push('/dev-components')} />
        )}
      </View>
    </Screen>
  );
}
