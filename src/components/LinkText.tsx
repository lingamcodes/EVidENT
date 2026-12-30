import type { ComponentProps } from 'react';
import { Linking, StyleSheet, Text as RNText } from 'react-native';

import { colors } from '@/theme/tokens';
import { Text } from './Text';

type Props = Omit<ComponentProps<typeof Text>, 'children'> & { children: string };

/**
 * Web links found in plain text: "https://…", "www.…", or a short address with a path
 * ("forms.gle/abc", "chat.whatsapp.com/xyz", "t.me/group"). Trailing punctuation
 * ("…/abc." or "(…/abc)") isn't part of the link.
 */
const LINK = /\b(?:https?:\/\/[^\s<>"]+|www\.[^\s<>"]+|[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}\/[^\s<>"]*)/gi;

export function splitLinks(text: string): { text: string; url?: string }[] {
  const parts: { text: string; url?: string }[] = [];
  let last = 0;
  for (const m of text.matchAll(LINK)) {
    let link = m[0].replace(/[.,;:!?'")\]]+$/, '');
    // Keep a closing bracket that belongs to the link, e.g. a Wikipedia "(…)" page.
    if (m[0].length > link.length && link.includes('(') && m[0][link.length] === ')') link += ')';
    const start = m.index ?? 0;
    if (start > last) parts.push({ text: text.slice(last, start) });
    const url = /^https?:\/\//i.test(link) ? link.replace(/^http:/i, 'https:') : `https://${link}`;
    parts.push({ text: link, url });
    last = start + link.length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}

/** Text whose web links can be tapped (opens them in the browser or their app). */
export function LinkText({ children, ...rest }: Props) {
  return (
    <Text {...rest} selectable>
      {splitLinks(children).map((part, i) =>
        part.url ? (
          <RNText
            key={i}
            style={styles.link}
            onPress={() => Linking.openURL(part.url!)}
            accessibilityRole="link"
          >
            {part.text}
          </RNText>
        ) : (
          part.text
        ),
      )}
    </Text>
  );
}

/**
 * A tappable word or phrase inside a <Text> (e.g. "Terms" in a sentence): underlined,
 * accent colour, softly highlighted. Its tap doesn't reach the row around it.
 */
export function InlineLink({ children, onPress }: { children: string; onPress: () => void }) {
  return (
    <RNText style={[styles.link, styles.highlight]} onPress={onPress} accessibilityRole="link">
      {children}
    </RNText>
  );
}

const styles = StyleSheet.create({
  link: { color: colors.accentText, textDecorationLine: 'underline' },
  highlight: { backgroundColor: colors.accentSoft },
});
