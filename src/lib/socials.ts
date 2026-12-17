/**
 * Social links on profiles. Stored as an Instagram handle and a full LinkedIn URL
 * (the database checks both shapes); these turn whatever people paste into that.
 */

/** "@name", "instagram.com/name/" or "name" → "name"; null if empty, undefined if invalid. */
export function cleanInstagram(input: string): string | null | undefined {
  const v = input
    .trim()
    .replace(/^(https?:\/\/)?(www\.)?instagram\.com\//i, '')
    .replace(/^@/, '')
    .replace(/[/?#].*$/, '');
  if (!v) return null;
  return /^[A-Za-z0-9._]{1,30}$/.test(v) ? v : undefined;
}

/**
 * A linkedin.com profile/page URL, or just the name at the end of one, → the full
 * https://www.linkedin.com/in|company/… URL; null if empty, undefined if invalid.
 * A bare name is a person's profile (/in/) or, for org accounts, a page (/company/).
 */
export function cleanLinkedIn(input: string, isOrg: boolean): string | null | undefined {
  const v = input.trim().replace(/[?#].*$/, '');
  if (!v) return null;
  const url = v.match(/^(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/(in|company|school)\/([A-Za-z0-9_%-]+)\/?$/i);
  if (url) return `https://www.linkedin.com/${url[1].toLowerCase()}/${url[2]}`;
  if (/^[A-Za-z0-9_%-]{2,100}$/.test(v)) return `https://www.linkedin.com/${isOrg ? 'company' : 'in'}/${v}`;
  return undefined;
}

export const instagramUrl = (handle: string) => `https://www.instagram.com/${handle}`;
