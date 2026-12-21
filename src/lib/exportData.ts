import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { privatePhotoPath } from './signedUrls';
import { supabase } from './supabase';

/** How long the photo download links in the file work. */
const LINK_DAYS = 7;

type PhotoRow = { url: string; download?: string };

/**
 * Settings → Download my data: everything we hold about you (export_my_data) as one
 * JSON file, shared through the phone's share sheet. Your own album / memory photos get
 * download links that work for 7 days (the files themselves are private).
 */
export async function downloadMyData(): Promise<void> {
  const { data, error } = await supabase.rpc('export_my_data');
  if (error) throw error;
  const out = data as Record<string, unknown> & {
    album_photos_you_added?: PhotoRow[];
    memory_photos?: PhotoRow[];
  };

  const rows = [...(out.album_photos_you_added ?? []), ...(out.memory_photos ?? [])];
  const paths = [...new Set(rows.map((r) => privatePhotoPath(r.url)).filter((p): p is string => !!p))];
  if (paths.length) {
    const { data: signed } = await supabase.storage
      .from('event-media')
      .createSignedUrls(paths, LINK_DAYS * 24 * 60 * 60);
    const links = new Map<string, string>();
    for (const s of signed ?? []) if (s.path && s.signedUrl) links.set(s.path, s.signedUrl);
    for (const r of rows) {
      const path = privatePhotoPath(r.url);
      const link = path ? links.get(path) : undefined;
      if (link) r.download = link;
    }
    out.photo_links_expire_in_days = LINK_DAYS;
  }

  const file = new File(Paths.cache, `evlore-my-data-${new Date().toISOString().slice(0, 10)}.json`);
  if (file.exists) file.delete();
  file.create();
  file.write(JSON.stringify(out, null, 2));
  await Sharing.shareAsync(file.uri, {
    mimeType: 'application/json',
    UTI: 'public.json',
    dialogTitle: 'Your Evlore data',
  });
}
