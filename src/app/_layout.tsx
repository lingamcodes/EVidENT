import { Figtree_400Regular, Figtree_600SemiBold, Figtree_700Bold } from '@expo-google-fonts/figtree';
import { InterTight_700Bold, InterTight_800ExtraBold } from '@expo-google-fonts/inter-tight';
import { useFonts } from 'expo-font';
import { useEffect, useState } from 'react';
import { DefaultTheme, Stack, ThemeProvider, usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';

import { Toast, UpdateRequired } from '@/components';
import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { useUpdateRequired } from '@/lib/appVersion';
import { AuthProvider, useAuth } from '@/lib/auth';
import { markReady, observeRoot } from '@/lib/observe';
import { usePushNotifications } from '@/lib/push';
import { colors } from '@/theme/tokens';

// Behind screens while they slide in: the page colour, not the default grey-white.
const theme = { ...DefaultTheme, colors: { ...DefaultTheme.colors, background: colors.background } };

SplashScreen.preventAutoHideAsync();

function RootLayout() {
  const [fontsLoaded] = useFonts({
    InterTight_700Bold,
    InterTight_800ExtraBold,
    Figtree_400Regular,
    Figtree_600SemiBold,
    Figtree_700Bold,
  });

  // Keep the native splash up until the design fonts are ready.
  if (!fontsLoaded) return null;

  // Light mode only for MVP.
  return (
    <ThemeProvider value={theme}>
      <AuthProvider>
        <RootNavigator />
      </AuthProvider>
    </ThemeProvider>
  );
}

export default observeRoot(RootLayout);

/** Picks which part of the app is reachable: signed out, onboarding, or the app itself. */
function RootNavigator() {
  const { session, profile, loading, passwordRecovery, notice, dismissNotice } = useAuth();
  const updateRequired = useUpdateRequired();
  const pathname = usePathname();

  // Which part of the app is reachable. Decided only once the session AND that
  // account's profile are loaded; while a new profile loads (e.g. right after
  // signing in) the previous decision stays, so the navigator never unmounts and
  // never briefly routes to onboarding.
  const current = loading
    ? null
    : {
        hasSession: !!session,
        recovery: !!session && passwordRecovery,
        signedIn: !!session && !passwordRecovery,
        onboarded: !!profile?.onboarded_at,
      };
  const [decided, setDecided] = useState(current);
  // Adopt a new decision once loaded (React's "adjust state during render" pattern).
  if (current && JSON.stringify(current) !== JSON.stringify(decided)) setDecided(current);
  // First launch: keep the splash until the stored session and profile are known.
  const routes = current ?? decided;
  // Ready to use once the first real screen can show (for start-up times).
  useEffect(() => {
    if (routes) markReady();
  }, [routes]);
  // Push: asks once and saves this phone's token when signed in and onboarded.
  usePushNotifications(routes?.signedIn && routes.onboarded ? session?.user.id : null);
  if (!routes) return null;
  const { hasSession, recovery, signedIn, onboarded } = routes;
  // Too old to keep working (app_config.min_version): only the update screen.
  if (updateRequired) {
    return (
      <>
        <UpdateRequired />
        <AnimatedSplashOverlay />
      </>
    );
  }

  return (
    <>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Protected guard={!hasSession}>
          <Stack.Screen name="(auth)" />
        </Stack.Protected>

        <Stack.Protected guard={recovery}>
          <Stack.Screen name="reset-password" />
        </Stack.Protected>

        <Stack.Protected guard={signedIn && !onboarded}>
          <Stack.Screen name="(onboarding)" />
        </Stack.Protected>

        <Stack.Protected guard={signedIn && onboarded}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="set-password" options={{ presentation: 'modal' }} />
          <Stack.Screen name="events/new" options={{ presentation: 'modal' }} />
          <Stack.Screen name="events/[id]" />
          <Stack.Screen name="events/[id]/edit" options={{ presentation: 'modal' }} />
          <Stack.Screen name="events/[id]/rsvp" />
          <Stack.Screen name="events/[id]/responses" />
          <Stack.Screen name="events/[id]/announce" />
          <Stack.Screen name="notifications" />
          <Stack.Screen name="profile/[id]/index" />
          <Stack.Screen name="profile/[id]/followers" />
          <Stack.Screen name="settings/index" />
          <Stack.Screen name="settings/profile" />
          <Stack.Screen name="settings/blocked" />
          <Stack.Screen name="settings/events" />
          <Stack.Screen name="settings/fonts" />
          <Stack.Screen name="memory/[id]" />
          <Stack.Screen name="settings/delete-account" />
          <Stack.Screen name="report" />
          <Stack.Screen name="invite/[code]" />
          <Stack.Screen name="dev-components" />
        </Stack.Protected>
      </Stack>
      <Toast message={notice} onDismiss={dismissNotice} />
      <AnimatedSplashOverlay waitForHome={signedIn && onboarded && pathname === '/'} />
    </>
  );
}
