import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { borders, colors, radii, sizes } from '@/theme/tokens';

/** A PayNow QR code (square, on white so phones can scan it from a screenshot). */
export function PaymentQr({ uri }: { uri: string | null }) {
  return (
    <View style={styles.frame}>
      {uri && <Image source={{ uri }} style={styles.image} contentFit="contain" accessibilityLabel="PayNow QR code" />}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    width: sizes.paymentQr,
    height: sizes.paymentQr,
    borderRadius: radii.md,
    borderWidth: borders.hairline,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  image: { width: '100%', height: '100%' },
});
