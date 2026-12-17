/**
 * Event categories (Explore filters) and the host's own tags.
 *
 * Categories are a FIXED list of 12. The event form ticks the ones that match words in
 * the title, notes and place name; the host can tick or untick any (max 3). No AI —
 * just the word lists below. Hosts can also add up to 3 tags of their own (lowercase,
 * ≤ 24 characters); existing tags are suggested first so "run" / "running" don't split.
 * The database checks the same limits (migration 20261215160000_explore_categories).
 *
 * Also used for "facts" that are worked out, never picked: Free (no payment asked), This weekend,
 * Morning / Afternoon / Evening.
 */

export type CategoryKey =
  | 'sports'
  | 'food'
  | 'outdoors'
  | 'social'
  | 'music'
  | 'games'
  | 'arts'
  | 'study'
  | 'volunteering'
  | 'career'
  | 'culture'
  | 'faith';

export const MAX_CATEGORIES = 3;
export const MAX_TAGS = 3;
export const MAX_TAG_LENGTH = 24;

/**
 * Words are matched whole (with an optional plural "s"), case-insensitive. Phrases
 * ("board game") match as written. Keep these in step with the backfill in the
 * migration only if you re-run it — saved events keep the categories they were saved with.
 */
export const CATEGORIES: { key: CategoryKey; label: string; words: string[] }[] = [
  {
    key: 'sports',
    label: 'Sports & fitness',
    words: ['sport', 'run', 'running', 'runner', 'jog', 'jogging', '5k', '10k', '21k', 'marathon', 'gym', 'workout', 'fitness', 'yoga', 'pilates', 'hiit', 'football', 'soccer', 'futsal', 'basketball', 'badminton', 'volleyball', 'tennis', 'pickleball', 'frisbee', 'swim', 'swimming', 'cycling', 'bike', 'biking', 'climbing', 'bouldering', 'dodgeball', 'netball', 'rugby', 'hockey', 'table tennis', 'squash', 'dragon boat', 'kayak', 'kayaking', 'rowing', 'stadium', 'training'],
  },
  {
    key: 'food',
    label: 'Food',
    words: ['food', 'dinner', 'lunch', 'breakfast', 'brunch', 'supper', 'makan', 'potluck', 'bbq', 'barbecue', 'kopi', 'coffee', 'cafe', 'prata', 'hawker', 'buffet', 'steamboat', 'hotpot', 'mookata', 'bake', 'baking', 'cook', 'cooking', 'snack', 'dessert', 'bubble tea', 'boba', 'pizza', 'sushi', 'ramen', 'ice cream', 'food court'],
  },
  {
    key: 'outdoors',
    label: 'Outdoors',
    words: ['outdoor', 'outdoors', 'hike', 'hiking', 'trek', 'trekking', 'trail', 'park', 'beach', 'picnic', 'camping', 'camp', 'nature', 'garden', 'botanic', 'reservoir', 'macritchie', 'east coast', 'sentosa', 'pulau ubin', 'sunrise', 'sunset', 'stargazing'],
  },
  {
    key: 'social',
    label: 'Social',
    words: ['social', 'mixer', 'hangout', 'hang out', 'chill', 'meetup', 'meet up', 'party', 'gathering', 'icebreaker', 'bonding', 'welcome', 'orientation', 'freshmen', 'freshie', 'farewell', 'birthday', 'karaoke', 'ktv', 'drinks', 'catch up'],
  },
  {
    key: 'music',
    label: 'Music',
    words: ['music', 'jam', 'concert', 'gig', 'band', 'choir', 'acapella', 'a cappella', 'orchestra', 'ensemble', 'open mic', 'dj', 'guitar', 'piano', 'string', 'singing', 'recital', 'jazz'],
  },
  {
    key: 'games',
    label: 'Games',
    words: ['game', 'board game', 'boardgame', 'card', 'mahjong', 'poker', 'chess', 'quiz', 'trivia', 'esports', 'gaming', 'werewolf', 'escape room', 'bingo'],
  },
  {
    key: 'arts',
    label: 'Arts & crafts',
    words: ['art', 'craft', 'crafting', 'drawing', 'painting', 'sketch', 'sketching', 'pottery', 'ceramics', 'photography', 'photo walk', 'crochet', 'knitting', 'calligraphy', 'origami', 'design', 'dance', 'dancing'],
  },
  {
    key: 'study',
    label: 'Study & talks',
    words: ['study', 'talk', 'lecture', 'seminar', 'workshop', 'revision', 'exam', 'tutorial', 'book club', 'reading', 'panel', 'sharing session', 'webinar', 'coding', 'hackathon', 'debate', 'forum', 'class'],
  },
  {
    key: 'volunteering',
    label: 'Volunteering',
    words: ['volunteer', 'volunteering', 'charity', 'community service', 'cip', 'fundraiser', 'fundraising', 'donation', 'donate', 'cleanup', 'clean up', 'befriending', 'elderly', 'outreach'],
  },
  {
    key: 'career',
    label: 'Career',
    words: ['career', 'internship', 'networking', 'resume', 'cv', 'interview', 'recruitment', 'job', 'industry', 'startup', 'founder', 'linkedin', 'career fair', 'mentorship', 'mentoring', 'alumni'],
  },
  {
    key: 'culture',
    label: 'Culture',
    words: ['culture', 'cultural', 'heritage', 'festival', 'deepavali', 'diwali', 'hari raya', 'chinese new year', 'cny', 'mid autumn', 'mooncake', 'christmas', 'lantern', 'language exchange', 'museum', 'exhibition', 'theatre', 'theater', 'movie night', 'film screening', 'international'],
  },
  {
    key: 'faith',
    label: 'Faith',
    words: ['faith', 'church', 'worship', 'prayer', 'pray', 'bible', 'fellowship', 'mosque', 'temple', 'christian', 'muslim', 'buddhist', 'hindu', 'catholic', 'mass', 'ramadan', 'iftar', 'cell group'],
  },
];

const LABELS = new Map(CATEGORIES.map((c) => [c.key, c.label]));
export const categoryLabel = (key: string) => LABELS.get(key as CategoryKey) ?? key;

/** "Mid-Autumn  BBQ!!" → " mid autumn bbq " (padded so whole words match with spaces). */
const normalise = (text: string) => ` ${text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;

const has = (padded: string, word: string) => padded.includes(` ${word} `) || padded.includes(` ${word}s `);

/** Distinct words of a category found in the text. */
const hits = (padded: string, words: string[]) => words.filter((w) => has(padded, w)).length;

/**
 * Categories that fit an event, best first (at most 3). A word in the title or the place
 * name counts 2, a word in the notes counts 1: a category needs 2 — so one passing word
 * in the notes ("bring snacks") isn't enough, but two ("prata and kopi after") are.
 */
export function suggestCategories(title: string, notes: string, place: string): CategoryKey[] {
  const head = normalise(`${title} ${place}`);
  const body = normalise(notes);
  return CATEGORIES.map((c, i) => ({ key: c.key, i, score: hits(head, c.words) * 2 + hits(body, c.words) }))
    .filter((c) => c.score >= 2)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, MAX_CATEGORIES)
    .map((c) => c.key);
}

/**
 * What the form saves: the host's own choices win; anything they haven't touched follows
 * the suggestions. Kept in the 12's order, at most 3 (suggestions fill what's left).
 */
export function effectiveCategories(suggested: CategoryKey[], choices: Partial<Record<CategoryKey, boolean>>): CategoryKey[] {
  const chosen = CATEGORIES.map((c) => c.key).filter((k) => choices[k] === true);
  const auto = suggested.filter((k) => choices[k] === undefined && !chosen.includes(k));
  const picked = [...chosen, ...auto].slice(0, MAX_CATEGORIES);
  return CATEGORIES.map((c) => c.key).filter((k) => picked.includes(k));
}

/* ── Own tags ─────────────────────────────────────────────────────────── */

/** Not allowed as tags (the event can still be reported). Kept short on purpose. */
const BLOCKED = ['fuck', 'shit', 'cunt', 'bitch', 'nigger', 'nigga', 'faggot', 'retard', 'porn', 'sex', 'nude', 'cock', 'dick', 'pussy', 'slut', 'whore', 'knn', 'cb', 'ccb', 'lanjiao', 'pukimak'];

/** "  #Sunrise  RUN " → "sunrise run"; '' if nothing usable is left. */
export function cleanTag(raw: string) {
  return raw
    .toLowerCase()
    .replace(/^#+/, '')
    .replace(/[^a-z0-9 &+'-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_TAG_LENGTH)
    .trim();
}

/** Why a tag can't be added, or null if it can. */
export function tagProblem(tag: string, existing: string[]) {
  if (!tag) return 'Type a word or two.';
  if (!/^[a-z0-9]/.test(tag)) return 'Start the tag with a letter or number.';
  if (existing.includes(tag)) return 'Already added.';
  if (existing.length >= MAX_TAGS) return `Up to ${MAX_TAGS} tags of your own.`;
  const padded = normalise(tag);
  if (BLOCKED.some((w) => has(padded, w))) return "That tag isn't allowed.";
  if (CATEGORIES.some((c) => c.label.toLowerCase() === tag)) return 'That one is a category — tick it above.';
  return null;
}

/* ── Facts (worked out, never picked) ─────────────────────────────────── */

/** "Free" for cost 0, "$5" / "$12.50" for a price, null when the host didn't say. */
export function costLabel(cost: number | null | undefined) {
  if (cost === null || cost === undefined) return null;
  if (cost === 0) return 'Free';
  return `$${Number.isInteger(cost) ? cost : cost.toFixed(2)}`;
}

export function timeOfDay(date: Date) {
  const h = date.getHours();
  return h < 12 ? 'Morning' : h < 17 ? 'Afternoon' : 'Evening';
}

/** This coming weekend on the phone's clock: Saturday 00:00 → Monday 00:00 (now, if it's already the weekend). */
export function weekendRange(now = new Date()) {
  const day = now.getDay(); // 0 Sun … 6 Sat
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  if (day !== 0 && day !== 6) start.setDate(start.getDate() + (6 - day));
  else if (day === 0) start.setDate(start.getDate() - 1);
  const end = new Date(start);
  end.setDate(start.getDate() + 2);
  return { from: start < now ? now : start, to: end };
}

export function isThisWeekend(date: Date, now = new Date()) {
  const { from, to } = weekendRange(now);
  return date >= from && date < to;
}

/** Facts shown with an event's tags: Free · This weekend · Evening. */
export function eventFacts(start: Date | null, cost: number | null | undefined, now = new Date()) {
  const facts: string[] = [];
  // No payment asked (no amount, or 0) = Free, the same as Explore's Free filter.
  if (!cost) facts.push('Free');
  if (start && isThisWeekend(start, now)) facts.push('This weekend');
  if (start) facts.push(timeOfDay(start));
  return facts;
}
