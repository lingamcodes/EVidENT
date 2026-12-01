import { useLocalSearchParams } from 'expo-router';

import { Screen } from '@/components';
import { ProfileView } from '@/components/profile/ProfileView';

/** Someone's profile (designs 3b / 3c). Your own profile lives on the You tab. */
export default function ProfileScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <Screen>
      <ProfileView userId={id} showBack />
    </Screen>
  );
}
