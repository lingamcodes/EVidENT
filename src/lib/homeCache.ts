import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Home's last loaded lists, kept on this phone so Home shows them at once on the next
 * open (instead of grey placeholders) while the fresh ones load. Per account; cleared
 * on sign-out. Nothing here is uploaded.
 */
export type HomePart = 'going' | 'hosting' | 'feed' | 'invites';

const PREFIX = 'home-cache:';
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const key = (userId: string) => `${PREFIX}${userId}`;

type Stored = Partial<Record<HomePart, { at: number; data: unknown }>>;

export async function loadHomeCache(userId: string): Promise<Partial<Record<HomePart, unknown>>> {
  try {
    const raw = await AsyncStorage.getItem(key(userId));
    if (!raw) return {};
    const stored = JSON.parse(raw) as Stored;
    const out: Partial<Record<HomePart, unknown>> = {};
    for (const [part, entry] of Object.entries(stored) as [HomePart, Stored[HomePart]][]) {
      if (entry && Date.now() - entry.at < MAX_AGE_MS) out[part] = entry.data;
    }
    return out;
  } catch {
    return {};
  }
}

// Writes for one account go one after another, so two parts saved at once don't undo each other.
let queue: Promise<void> = Promise.resolve();

export function saveHomePart(userId: string, part: HomePart, data: unknown) {
  queue = queue
    .then(async () => {
      const raw = await AsyncStorage.getItem(key(userId));
      const stored: Stored = raw ? JSON.parse(raw) : {};
      stored[part] = { at: Date.now(), data };
      await AsyncStorage.setItem(key(userId), JSON.stringify(stored));
    })
    .catch(() => {});
}

/** On sign-out: forget every account's saved Home on this phone. */
export async function clearHomeCache() {
  try {
    const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(PREFIX));
    if (keys.length) await AsyncStorage.multiRemove(keys);
  } catch {
    // nothing saved, or storage unavailable
  }
}
