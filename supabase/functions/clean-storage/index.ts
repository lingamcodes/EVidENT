// Storage clean-up, step 2: delete files nothing points to (see migration
// 20261229110000_storage_orphans.sql for what counts as used).
//
// Only the service role can call it (Authorization: Bearer <service_role key>). Nothing is
// deleted unless the body says {"delete": true}; without it, it only reports what it would
// delete. Files must be older than min_age_days (default 2, at least 1) so uploads in
// progress are never touched, and at most `limit` files (default 500, max 1000) go per run.
//
//   {"delete": false}                  → counts and sizes per bucket, plus the first 50 names
//   {"delete": true, "limit": 200}     → deletes up to 200 and says how many
//
// Deploy (dev only by CLI): npx supabase functions deploy clean-storage --project-ref <dev-ref> --use-api
import { createClient } from 'npm:@supabase/supabase-js@2';

const URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body, null, 2), { status, headers: { 'Content-Type': 'application/json' } });

type Orphan = { bucket: string; name: string; size: number | null; created_at: string };

Deno.serve(async (req) => {
  if (req.method !== 'POST') return reply(405, { error: 'Use POST.' });
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!SERVICE_KEY || token !== SERVICE_KEY) return reply(403, { error: 'Service role only.' });

  let body: { delete?: unknown; min_age_days?: unknown; limit?: unknown } = {};
  try {
    body = await req.json();
  } catch {
    // an empty body means a report
  }
  const doDelete = body.delete === true;
  const days = Math.max(1, Number(body.min_age_days) || 2);
  const limit = Math.min(1000, Math.max(1, Number(body.limit) || 500));

  const admin = createClient(URL, SERVICE_KEY, { auth: { persistSession: false } });
  const { data, error } = await admin.rpc('storage_orphans', { p_min_age: `${days} days` });
  if (error) return reply(500, { error: error.message });
  const orphans = (data ?? []) as Orphan[];

  const byBucket: Record<string, { files: number; bytes: number }> = {};
  for (const o of orphans) {
    const b = (byBucket[o.bucket] ??= { files: 0, bytes: 0 });
    b.files += 1;
    b.bytes += o.size ?? 0;
  }

  if (!doDelete) {
    return reply(200, {
      deleted: 0,
      would_delete: orphans.length,
      by_bucket: byBucket,
      first_files: orphans.slice(0, 50).map((o) => `${o.bucket}/${o.name}`),
    });
  }

  let deleted = 0;
  const failed: string[] = [];
  const batch = orphans.slice(0, limit);
  for (const bucket of new Set(batch.map((o) => o.bucket))) {
    const names = batch.filter((o) => o.bucket === bucket).map((o) => o.name);
    for (let i = 0; i < names.length; i += 100) {
      const part = names.slice(i, i + 100);
      const { data: removed, error: removeError } = await admin.storage.from(bucket).remove(part);
      if (removeError) failed.push(`${bucket}: ${removeError.message}`);
      else deleted += removed?.length ?? 0;
    }
  }
  return reply(200, { deleted, left: orphans.length - deleted, by_bucket: byBucket, failed });
});
