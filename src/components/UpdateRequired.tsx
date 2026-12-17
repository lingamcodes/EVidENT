import { Linking, Platform, View } from 'react-native';

import { storeUrl } from '@/lib/appVersion';
import { spacing } from '@/theme/tokens';
import { Button } from './Button';
import { Screen } from './Screen';
import { Text } from './Text';

/** Shown instead of the app when this version is too old to keep working (src/lib/appVersion.ts). */
export function UpdateRequired() {
  const url = storeUrl();
  const store = Platform.OS === 'ios' ? 'the App Store' : 'Google Play';
  return (
    <Screen scroll={false}>
      <View style={{ flex: 1, justifyContent: 'center', gap: spacing.lg }}>
        <View style={{ gap: spacing.sm }}>
          <Text variant="display">Time to update</Text>
          <Text variant="body" tone="muted">
            {`This version of Evlore is out of date. Update it from ${store} to keep using it — your events and photos are all still there.`}
          </Text>
        </View>
        {url && <Button label="Update" onPress={() => Linking.openURL(url)} fullWidth />}
      </View>
    </Screen>
  );
}
