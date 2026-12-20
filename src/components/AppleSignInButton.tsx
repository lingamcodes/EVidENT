import * as AppleAuthentication from 'expo-apple-authentication';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useAppleSignIn } from '@/lib/auth';
import { layout, radii, spacing } from '@/theme/tokens';

import { Text } from './Text';

/**
 * "Continue with Apple": Apple's own button (its design rules require it), with any error
 * underneath. Shows nothing where Apple sign-in isn't available, e.g. on Android.
 */
export function AppleSignInButton() {
  const apple = useAppleSignIn();
  const [available, setAvailable] = useState(false);

  useEffect(() => {
    AppleAuthentication.isAvailableAsync().then(setAvailable, () => setAvailable(false));
  }, []);

  if (!available) return null;
  return (
    <View style={styles.wrap} pointerEvents={apple.busy ? 'none' : 'auto'}>
      <AppleAuthentication.AppleAuthenticationButton
        buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
        buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
        cornerRadius={radii.pill}
        style={styles.button}
        onPress={apple.start}
      />
      {apple.error && <Text variant="small" tone="danger">{apple.error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  button: { alignSelf: 'stretch', height: layout.touchTarget },
});
