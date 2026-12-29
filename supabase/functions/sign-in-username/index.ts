// Sign in with username + password (the app and the website call this; email sign-in
// goes straight to Supabase Auth). The username → email lookup happens only here, with
// the server-only key, so nobody can use it to find someone's email.
// Slows guessing: max 10 wrong passwords per username in 15 minutes, and 300 per IP — high,
// because a whole campus can share one address. Only wrong passwords count: when Auth itself
// is busy or down, people are told that, not "wrong password", and nobody gets locked.
import { createClient } from 'npm:@supabase/supabase-js@2';

const URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;

const USERNAME = /^[a-z0-9_.]{3,20}$/;
const WINDOW_MS = 15 * 60 * 1000;
const MAX_PER_USERNAME = 10;
const MAX_PER_IP = 300;
const WRONG = 'Wrong username or password.';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const admin = createClient(URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

async function failures(key: string) {
  const since = new Date(Date.now() - WINDOW_MS).toISOString();
  const { count } = await admin.from('login_attempts').select('id', { count: 'exact', head: true })
    .eq('key', key).gte('created_at', since);
  return count ?? 0;
}

async function recordFailure(keys: string[]) {
  await admin.from('login_attempts').insert(keys.map((key) => ({ key })));
  // Housekeeping: forget attempts older than a day.
  await admin.from('login_attempts').delete().lt('created_at', new Date(Date.now() - 86_400_000).toISOString());
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return reply(405, { error: 'Use POST.' });

  let body: { username?: unknown; password?: unknown };
  try {
    body = await req.json();
  } catch {
    return reply(400, { error: WRONG });
  }
  const username = String(body.username ?? '').trim().toLowerCase().replace(/^@/, '');
  const password = typeof body.password === 'string' ? body.password : '';
  if (!USERNAME.test(username) || !password || password.length > 200) return reply(400, { error: WRONG });

  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown';
  const keys = [`u:${username}`, `ip:${ip}`];
  if ((await failures(keys[0])) >= MAX_PER_USERNAME || (await failures(keys[1])) >= MAX_PER_IP) {
    return reply(429, { error: 'Too many tries. Wait 15 minutes, or log in with your email.' });
  }

  const { data: user } = await admin.from('users').select('id').eq('username', username).maybeSingle();
  const { data: auth } = user ? await admin.auth.admin.getUserById(user.id) : { data: null };
  const email = auth?.user?.email;
  if (!email) {
    await recordFailure(keys);
    return reply(400, { error: WRONG });
  }

  const client = createClient(URL, ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error || !data.session) {
    if (error?.code === 'email_not_confirmed') {
      return reply(400, { error: 'This account is waiting for you to confirm your email.', code: 'unconfirmed' });
    }
    if (error?.code === 'user_banned') {
      return reply(403, { error: 'This account has been suspended. If you think this is a mistake, email support@evlore.app.', code: 'suspended' });
    }
    if (error?.code === 'invalid_credentials') {
      await recordFailure(keys);
      return reply(400, { error: WRONG });
    }
    console.error('sign-in failed', error?.status, error?.code);
    if (error?.status === 429) {
      return reply(429, { error: 'Lots of people are logging in right now. Wait a few minutes, or log in with your email.' });
    }
    return reply(503, { error: 'Could not log you in right now. Try again in a minute.' });
  }
  return reply(200, { access_token: data.session.access_token, refresh_token: data.session.refresh_token });
});
