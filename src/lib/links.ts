import * as Linking from 'expo-linking';

/** The Evlore website (Vercel, `web/`): invite pages, Privacy Policy, Terms. */
export const siteUrl = (path: string) => {
  const base = process.env.EXPO_PUBLIC_INVITE_BASE_URL?.replace(/\/$/, '') || 'https://evlore.app';
  return `${base}${path}`;
};

/** Where "Contact us" / "Report a problem" emails go (EXPO_PUBLIC_SUPPORT_EMAIL, else support@evlore.app). */
export const supportEmail = () => process.env.EXPO_PUBLIC_SUPPORT_EMAIL?.trim() || 'support@evlore.app';

export function emailSupport(subject: string) {
  const to = supportEmail();
  if (!to) return false;
  Linking.openURL(`mailto:${to}?subject=${encodeURIComponent(subject)}`);
  return true;
}
