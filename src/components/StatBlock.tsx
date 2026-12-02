import { Pressable } from 'react-native';

import { Text } from './Text';

/** A bold number then its label on one line ("12 Events attended"). */
export function StatBlock({ value, label, onPress }: { value: number; label: string; onPress?: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={`${value} ${label}`}
    >
      <Text variant="body" tone="muted">
        <Text variant="bodyStrong">{value.toLocaleString('en-SG')}</Text> {label}
      </Text>
    </Pressable>
  );
}
