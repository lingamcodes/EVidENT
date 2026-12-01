import * as Linking from 'expo-linking';

/** The Evident website (Vercel, `web/`): invite pages, Privacy Policy, Terms. */
export const siteUrl = (path: string) => {
  const base = process.env.EXPO_PUBLIC_INVITE_BASE_URL?.replace(/\/$/, '');
  return base ? `${base}${path}` : null;
};

/** Where "Contact us" / "Report a problem" emails go (EXPO_PUBLIC_SUPPORT_EMAIL). */
export const supportEmail = () => process.env.EXPO_PUBLIC_SUPPORT_EMAIL?.trim() || null;

export function emailSupport(subject: string) {
  const to = supportEmail();
  if (!to) return false;
  Linking.openURL(`mailto:${to}?subject=${encodeURIComponent(subject)}`);
  return true;
}
