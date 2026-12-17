import FontAwesome from '@expo/vector-icons/FontAwesome';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';

import { colors, sizes } from '@/theme/tokens';

type Tone = 'default' | 'muted' | 'subtle' | 'accent' | 'onAccent';

const toneColors: Record<Tone, string> = {
  default: colors.text,
  muted: colors.textMuted,
  subtle: colors.textSubtle,
  accent: colors.accentText,
  onAccent: colors.textOnAccent,
};

type Props = {
  tone?: Tone;
  size?: 'lg' | 'md' | 'sm';
} & (
  | {
      /** SF Symbol on iOS, Material Symbol on Android, e.g. { ios: 'bell', android: 'notifications' }. */
      name: SymbolViewProps['name'];
      brand?: never;
    }
  /** A brand logo (system symbol sets have none), e.g. for profile social links. */
  | { brand: 'instagram' | 'linkedin'; name?: never }
);

/** App icon (system symbols, or a brand logo), coloured from tokens. */
export function Icon({ name, brand, tone = 'default', size = 'md' }: Props) {
  const dimension = size === 'lg' ? sizes.iconLarge : size === 'md' ? sizes.icon : sizes.iconSmall;
  if (brand) return <FontAwesome name={brand} size={dimension} color={toneColors[tone]} />;
  return <SymbolView name={name} size={dimension} tintColor={toneColors[tone]} />;
}
