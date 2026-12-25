// Revoke "Sign in with Apple" when someone deletes their account (App Store rule 5.1.1(v)).
// The app asks the person to confirm with Apple once more, which gives a one-time
// authorization code. Here we swap that code for Apple's token and revoke it, so Evlore
// disappears from their Apple ID's "Sign in with Apple" list. Nothing is stored.
// Needs the caller signed in (JWT checked by Supabase) and three secrets:
//   APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_PRIVATE_KEY (the .p8 key with Sign in with Apple ticked).
import { importPKCS8, SignJWT } from 'npm:jose@5';
import { createClient } from 'npm:@supabase/supabase-js@2';

const URL = Deno.env.get('SUPABASE_URL')!;
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;
const TEAM_ID = Deno.env.get('APPLE_TEAM_ID');
const KEY_ID = Deno.env.get('APPLE_KEY_ID');
const PRIVATE_KEY = Deno.env.get('APPLE_PRIVATE_KEY');
/** The native app's bundle ID: Apple issues its codes to this client. */
const CLIENT_ID = 'com.evlore.app';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

/** Apple's "client secret": a short-lived JWT signed with our key. */
async function clientSecret() {
  const key = await importPKCS8(PRIVATE_KEY!.replace(/\\n/g, '\n'), 'ES256');
  return new SignJWT({})
    .setProtectedHeader({ alg: 'ES256', kid: KEY_ID! })
    .setIssuer(TEAM_ID!)
    .setSubject(CLIENT_ID)
    .setAudience('https://appleid.apple.com')
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(key);
}

async function apple(path: string, form: Record<string, string>) {
  const res = await fetch(`https://appleid.apple.com/auth/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(form),
  });
  const text = await res.text();
  return { ok: res.ok, data: text ? JSON.parse(text) : {} };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return reply(405, { error: 'Use POST.' });
  if (!TEAM_ID || !KEY_ID || !PRIVATE_KEY) return reply(503, { error: 'Apple revoke is not set up.' });

  // Only for a signed-in person whose account is linked to Apple.
  const auth = req.headers.get('Authorization') ?? '';
  const supabase = createClient(URL, ANON_KEY, { global: { headers: { Authorization: auth } } });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return reply(401, { error: 'Sign in first.' });
  if (!user.identities?.some((i) => i.provider === 'apple')) return reply(400, { error: 'Not signed in with Apple.' });

  let code: unknown;
  try {
    ({ code } = await req.json());
  } catch {
    return reply(400, { error: 'Missing code.' });
  }
  if (typeof code !== 'string' || code.length > 1000) return reply(400, { error: 'Missing code.' });

  try {
    const secret = await clientSecret();
    const token = await apple('token', { client_id: CLIENT_ID, client_secret: secret, code, grant_type: 'authorization_code' });
    const refresh = token.data.refresh_token as string | undefined;
    const access = token.data.access_token as string | undefined;
    if (!token.ok || (!refresh && !access)) return reply(400, { error: 'Apple did not accept the code.' });
    const revoked = await apple('revoke', {
      client_id: CLIENT_ID,
      client_secret: secret,
      token: refresh ?? access!,
      token_type_hint: refresh ? 'refresh_token' : 'access_token',
    });
    if (!revoked.ok) return reply(502, { error: 'Apple could not revoke it right now.' });
    return reply(200, { revoked: true });
  } catch {
    return reply(500, { error: 'Something went wrong talking to Apple.' });
  }
});
