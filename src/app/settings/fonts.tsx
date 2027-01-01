import { router } from 'expo-router';
import { View } from 'react-native';

import { Chevron, IconButton, Screen, Text } from '@/components';
import { FONT_COPYRIGHTS, FONT_LICENCE } from '@/lib/fontLicence';
import { spacing } from '@/theme/tokens';

/** Settings → Fonts: whose fonts we use, and their licence in full. */
export default function FontsScreen() {
  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <IconButton icon={<Chevron direction="left" />} onPress={() => router.back()} accessibilityLabel="Back" variant="ghost" />
        <Text variant="title">Fonts</Text>
      </View>
      <Text variant="body">Evlore uses Inter Tight and Figtree, both under the SIL Open Font License, Version 1.1.</Text>
      <View style={{ gap: spacing.sm }}>
        {[...FONT_COPYRIGHTS, ...FONT_LICENCE].map((paragraph) => (
          <Text key={paragraph} variant="small" tone="muted" selectable>{paragraph}</Text>
        ))}
      </View>
    </Screen>
  );
}
