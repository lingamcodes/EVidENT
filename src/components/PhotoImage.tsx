import { Image, type ImageProps } from 'expo-image';

import { photoSource, useSignedUri } from '@/lib/signedUrls';

type Props = Omit<ImageProps, 'source'> & { uri: string | null | undefined };

/**
 * expo-image for any stored picture address. Private event photos get a signed link
 * (src/lib/signedUrls.ts); covers, profile photos and outside links show as they are.
 */
export function PhotoImage({ uri, ...rest }: Props) {
  const signed = useSignedUri(uri);
  return <Image {...rest} source={uri ? photoSource(uri, signed) : null} />;
}
