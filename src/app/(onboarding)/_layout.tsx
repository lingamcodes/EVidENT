import { Stack } from 'expo-router';

// Everyone goes through the same steps, in order, whatever they signed up with:
//   create-password (Google / Apple only) → account (step 1: name, username, Terms tick)
//   → profile (step 2) → follow (step 3).
// Each screen checks the saved profile itself (onboardingRedirect) and sends you to the step
// you still need, so no step can be skipped. (Stack.Protected was used before; on 30 Dec it let
// Google / Apple sign-ups land past step 1 in TestFlight and then blocked going back.)
export const unstable_settings = { initialRouteName: 'account' };

export default function OnboardingLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
