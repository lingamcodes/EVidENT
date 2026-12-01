import { Screen } from '@/components';
import { ProfileView } from '@/components/profile/ProfileView';
import { useAuth } from '@/lib/auth';

/** Your own profile (design 3c). ··· opens Settings; Edit opens Edit profile. */
export default function YouScreen() {
  const { session } = useAuth();
  if (!session) return null;

  return (
    <Screen>
      <ProfileView userId={session.user.id} />
    </Screen>
  );
}
