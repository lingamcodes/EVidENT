// End-to-end tests as the seeded fake people, through the real Supabase API
// (sign-in -> tables / RPCs / Storage) - the same path the app uses. DEV ONLY.
//
// Run:  npm run test:dev   (resets the fake data before and after, even on failure)
// Reads EXPO_PUBLIC_SUPABASE_URL / _ANON_KEY from .env.local and refuses to run
// unless that URL is the project the CLI is linked to (evident-dev).
const fs = require('fs');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');
const { execSync } = require('child_process');

const reseed = () => execSync('npm run db:seed-dev', { stdio: 'ignore' });
// Runs SQL on dev as the database owner (for things only we do in the SQL editor, e.g. staff).
const sql = (query) => {
  const f = path.join(require('os').tmpdir(), `persona-tests-${process.pid}.sql`);
  fs.writeFileSync(f, query);
  try { execSync(`npx supabase db query --linked -f "${f}"`, { stdio: 'ignore' }); } finally { fs.unlinkSync(f); }
};

const URL = (process.env.EXPO_PUBLIC_SUPABASE_URL || '').trim();
const KEY = (process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '').trim();
const linkedRef = fs.readFileSync(path.join(__dirname, '../../supabase/.temp/project-ref'), 'utf8').trim();
if (!URL || !KEY || !URL.includes(linkedRef)) {
  console.error(`Refusing to run: .env.local URL (${URL || 'missing'}) is not the linked dev project (${linkedRef}).`);
  process.exit(1);
}
const PW = 'TestPass123!';
const ID = {
  sundown: 'f0000000-0000-4000-8000-000000000001', kopi: 'f0000000-0000-4000-8000-000000000002',
  hall: 'f0000000-0000-4000-8000-000000000003', rachel: 'f0000000-0000-4000-8000-000000000004',
  dev: 'f0000000-0000-4000-8000-000000000005', mei: 'f0000000-0000-4000-8000-000000000006',
  arjun: 'f0000000-0000-4000-8000-000000000007',
};
const EV = {
  fiveK: 'fe000000-0000-4000-8000-000000000001', kallang: 'fe000000-0000-4000-8000-000000000002',
  kopi: 'fe000000-0000-4000-8000-000000000003', concert: 'fe000000-0000-4000-8000-000000000004',
  supper: 'fe000000-0000-4000-8000-000000000005', hike: 'fe000000-0000-4000-8000-000000000006',
  draft: 'fe000000-0000-4000-8000-000000000007', past: 'fe000000-0000-4000-8000-000000000008',
};

const results = [];
let section = '';
// Every events column except invite_code (only readable via get_invite_code).
const EVENT_COLS = 'allow_guest_invites, approve_guests, capacity, cover_image, created_at, date_time, description, ends_at, external_chat_link, host_id, id, location, location_lat, location_lng, location_type, location_updated_at, map_link, rsvp_by, status, title, updated_at, visibility, categories, tags, cost';
const check = (name, ok, detail = '') => results.push({ section, name, ok: !!ok, detail });
const errMsg = (e) => (e ? e.message || String(e) : '');

async function as(username) {
  const c = createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await c.auth.signInWithPassword({ email: `${username}@example.com`, password: PW });
  if (error) throw new Error(`login ${username}: ${error.message}`);
  return c;
}

// Minimal valid 1×1 JPEG for storage tests.
const JPEG = Buffer.from(
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==',
  'base64',
);

(async () => {
  console.log('Resetting fake data…');
  reseed();

  // ── Sign-in ──────────────────────────────────────────────────────────
  section = 'Sign-in';
  const P = {};
  for (const u of ['sundownrunners', 'kopiclub', 'hallensemble', 'racheltan', 'devkumar', 'meiling', 'arjunrao']) {
    try { P[u] = await as(u); check(`${u} can log in`, true); } catch (e) { check(`${u} can log in`, false, errMsg(e)); }
  }
  const anon = createClient(URL, KEY, { auth: { persistSession: false } });
  const { rachel, dev, mei, arjun } = { rachel: P.racheltan, dev: P.devkumar, mei: P.meiling, arjun: P.arjunrao };
  const sundown = P.sundownrunners, kopi = P.kopiclub, hall = P.hallensemble;

  // ── Privacy ──────────────────────────────────────────────────────────
  section = 'Privacy';
  {
    const { data, error } = await rachel.from('users').select('id, email').eq('id', ID.dev);
    check("Rachel can't read Dev's email", !!error || !(data?.[0]?.email), error ? 'blocked: ' + errMsg(error) : JSON.stringify(data));
    const { data: pub } = await rachel.from('users').select('name, username, bio').eq('id', ID.dev).single();
    check("Rachel can read Dev's public profile", pub?.name === 'Dev Kumar');
    const { data: me } = await rachel.rpc('get_my_profile').single();
    check('Rachel sees her own email via get_my_profile', me?.email === 'racheltan@example.com');
    const { error: e1 } = await rachel.from('users').update({ email: 'x@example.com' }).eq('id', ID.rachel);
    check("Rachel can't change her email", !!e1, errMsg(e1));
    const { data: d2 } = await rachel.from('users').update({ bio: 'hijacked' }).eq('id', ID.dev).select();
    check("Rachel can't edit Dev's profile", !d2?.length);
    const { error: e3 } = await rachel.from('users').update({ bio: 'Updated by test' }).eq('id', ID.rachel);
    check('Rachel can edit her own bio', !e3, errMsg(e3));
    await rachel.from('users').update({ account_type: 'org' }).eq('id', ID.rachel);
    const { data: me2 } = await rachel.rpc('get_my_profile').single();
    check("Rachel can't switch to org after onboarding", me2?.account_type === 'individual', me2?.account_type);
    const { data: anonUsers } = await anon.from('users').select('id').limit(5);
    check('Signed-out visitors read no users', !anonUsers?.length);
    const { data: anonEvents } = await anon.from('events').select('id').limit(5);
    check('Signed-out visitors read no events', !anonEvents?.length);
    const { data: acct } = await anon.rpc('check_account', { lookup_email: 'racheltan@example.com' });
    check('Account checker reports existing email (known trade-off)', acct?.exists === true);
  }

  // ── Private events & invites ─────────────────────────────────────────
  section = 'Private events';
  {
    const { data: seen } = await arjun.from('events').select('id').eq('id', EV.supper);
    check("Arjun (not invited) can't see Rachel's private Supper run", !seen?.length);
    const { data: soc } = await arjun.rpc('get_event_social', { p_event_id: EV.supper });
    check('…and gets no social data for it', soc === null);
    const { error: r1 } = await arjun.rpc('set_rsvp', { p_event_id: EV.supper, p_status: 'yes' });
    check('…and can\'t RSVP ("Event not found")', /not found/i.test(errMsg(r1)), errMsg(r1));
    const { data: draft } = await rachel.from('events').select('id').eq('id', EV.draft);
    check("Rachel can't see Arjun's draft", !draft?.length);
    const { data: hostCode } = await rachel.rpc('get_invite_code', { p_event: EV.supper });
    const host = { invite_code: hostCode };
    const { error: colErr } = await rachel.from('events').select('invite_code').eq('id', EV.supper);
    check('The invite code column isn\'t readable directly', !!colErr, errMsg(colErr));
    const { data: preview } = await anon.rpc('get_invite_preview', { code: host.invite_code });
    check('Invite preview works signed out (title, location)', preview?.title === 'Supper run + prata' && !!preview?.location);
    check('Invite preview has no guest data', preview && !('going' in preview) && !('guests' in preview));
    const { data: st0 } = await arjun.rpc('get_invite_status', { p_code: host.invite_code });
    check('Invite status before joining: "none", and no event id', st0?.status === 'none' && st0?.event_id === null, JSON.stringify(st0));
    const { data: stHost } = await rachel.rpc('get_invite_status', { p_code: host.invite_code });
    check('…the host gets "hosting" (no Join button)', stHost?.status === 'hosting' && stHost?.event_id === EV.supper, JSON.stringify(stHost));
    const { error: stAnon } = await anon.rpc('get_invite_status', { p_code: host.invite_code });
    check("…and it isn't callable signed out", !!stAnon);
    const { data: joined, error: jErr } = await arjun.rpc('join_event_by_code', { code: host.invite_code });
    check('Arjun joins with the invite code', joined === EV.supper, errMsg(jErr));
    const { data: seen2 } = await arjun.from('events').select('id').eq('id', EV.supper);
    check('…and can now see the event', seen2?.length === 1);
    const { data: r2, error: r2e } = await arjun.rpc('set_rsvp', { p_event_id: EV.supper, p_status: 'yes' });
    check('…and RSVP yes (no questionnaire)', r2?.status === 'yes', errMsg(r2e));
    const { data: st1 } = await arjun.rpc('get_invite_status', { p_code: host.invite_code });
    check('…after which the invite link says "going" (no Join button)', st1?.status === 'going' && st1?.event_id === EV.supper, JSON.stringify(st1));
    const { error: inv } = await dev.from('event_invites').insert({ event_id: EV.kopi, invitee_id: ID.arjun, invited_by: ID.dev });
    check("Dev (guest) can't invite others when the host doesn't allow it", !!inv, errMsg(inv));
    const { error: hostInv } = await kopi.from('event_invites').insert({ event_id: EV.kopi, invitee_id: ID.mei, invited_by: ID.kopi });
    check('Kopi Club (host) can invite Mei', !hostInv, errMsg(hostInv));
    const { data: rg } = await rachel.from('rsvps').select('user_id, status').eq('event_id', EV.supper);
    check('Rachel (host) sees all RSVPs on her event', (rg?.length ?? 0) >= 3, `${rg?.length} rows`);
    const { data: other } = await arjun.from('rsvps').select('user_id').eq('event_id', EV.supper);
    check("Arjun (guest) sees only his own RSVP, not others'", other?.length === 1 && other[0].user_id === ID.arjun, `${other?.length} rows`);
  }

  // ── Questionnaire required to RSVP ───────────────────────────────────
  section = 'Questionnaire RSVP';
  {
    const { data: invites } = await mei.rpc('get_my_invites');
    const kopiInvite = invites?.find((i) => i.event_id === EV.kopi);
    check("Mei's Invites tab shows Kopi + cards night", !!kopiInvite && kopiInvite.has_questions === true && kopiInvite.my_status === null);
    const { error: e1 } = await mei.rpc('set_rsvp', { p_event_id: EV.kopi, p_status: 'yes' });
    check('Plain "yes" is refused (must answer)', /answer/i.test(errMsg(e1)), errMsg(e1));
    const { data: qs } = await mei.from('event_questions').select('id, type, event_question_options(id, label)').eq('event_id', EV.kopi);
    const q = qs?.[0];
    const { error: e2 } = await mei.rpc('rsvp_with_answers', { p_event_id: EV.kopi, p_answers: [] });
    check('Empty answers are refused', /answer every/i.test(errMsg(e2)), errMsg(e2));
    const allergies = q?.event_question_options.find((o) => o.label === 'Allergies');
    const { data: ok, error: e3 } = await mei.rpc('rsvp_with_answers', {
      p_event_id: EV.kopi,
      p_answers: [{ question_id: q.id, option_id: allergies.id, text_answer: 'Peanuts' }],
    });
    check('Complete answers → going', ok?.status === 'yes', errMsg(e3));
    const { data: going } = await mei.rpc('get_my_going');
    check('Kopi now under Mei\'s "You\'re going"', going?.some((g) => g.event_id === EV.kopi));
    const { data: ans } = await kopi.from('rsvp_answers').select('text_answer, rsvps!inner(user_id)').eq('rsvps.user_id', ID.mei);
    check('Host sees Mei\'s allergy detail', ans?.some((a) => a.text_answer === 'Peanuts'));
    const { data: rachelAns } = await rachel.from('rsvp_answers').select('id, rsvps!inner(event_id)').eq('rsvps.event_id', EV.kopi);
    check("Rachel (not involved) can't read Kopi answers", !rachelAns?.length);
  }

  // ── Capacity, waitlist, leaving ──────────────────────────────────────
  section = 'Waitlist';
  {
    const { data: d1 } = await dev.rpc('set_rsvp', { p_event_id: EV.kallang, p_status: 'yes' });
    check('Dev joins full Kallang → waitlist #2 (Mei is #1)', d1?.waitlisted === true && d1?.waitlist_rank === 2, JSON.stringify(d1));
    const { data: soc } = await mei.rpc('get_event_social', { p_event_id: EV.kallang });
    check('Mei sees herself as waitlist #1', soc?.my_status === 'yes' && soc?.my_waitlist_rank === 1, JSON.stringify(soc));
    const { data: left } = await rachel.rpc('set_rsvp', { p_event_id: EV.kallang, p_status: 'no' });
    check('Rachel leaves Kallang', left?.status === 'no');
    const { data: soc2 } = await mei.rpc('get_event_social', { p_event_id: EV.kallang });
    check('Mei is promoted to going', soc2?.my_status === 'yes' && soc2?.my_waitlist_rank === 0, JSON.stringify(soc2));
    const { data: soc3 } = await dev.rpc('get_event_social', { p_event_id: EV.kallang });
    check('Dev moves up to waitlist #1', soc3?.my_waitlist_rank === 1, JSON.stringify(soc3));
    const { data: meiList } = await mei.rpc('get_event_participants', { p_event_id: EV.kallang });
    check('Mei (going) sees all 2 participants, herself included', meiList?.length === 2 && meiList.some((p) => p.id === ID.mei), JSON.stringify(meiList));
    const { data: devList } = await dev.rpc('get_event_participants', { p_event_id: EV.kallang });
    check("Dev (waitlisted) can't see the participant list", Array.isArray(devList) && devList.length === 0, JSON.stringify(devList));
    const { data: rachelList } = await rachel.rpc('get_event_participants', { p_event_id: EV.kallang });
    check("Rachel (left) can't see the participant list", Array.isArray(rachelList) && rachelList.length === 0, JSON.stringify(rachelList));
    const { data: hostList } = await sundown.rpc('get_event_participants', { p_event_id: EV.kallang });
    check('Host sees the participant list', hostList?.length === 2, JSON.stringify(hostList));
    const { error: inv1 } = await mei.from('event_invites').insert({ event_id: EV.kallang, invitee_id: ID.kopi, invited_by: ID.mei });
    check('Mei (going, public event) can invite a friend', !inv1, errMsg(inv1));
    const { error: invHost } = await mei.from('event_invites').insert({ event_id: EV.kallang, invitee_id: ID.sundown, invited_by: ID.mei });
    check("Mei can't invite the host to their own event", !!invHost, errMsg(invHost));
    const { error: dup } = await arjun.from('event_invites').upsert(
      [{ event_id: EV.kallang, invitee_id: ID.kopi, invited_by: ID.arjun }],
      { onConflict: 'event_id,invitee_id', ignoreDuplicates: true },
    );
    check('Inviting someone already invited is skipped, not an error', !dup, errMsg(dup));
    const { error: inv2 } = await dev.from('event_invites').insert({ event_id: EV.kallang, invitee_id: ID.hall, invited_by: ID.dev });
    check("Dev (waitlisted) can't invite to the public event", !!inv2, errMsg(inv2));
    const { data: hostView } = await sundown.from('rsvps').select('user_id, status, waitlist_position').eq('event_id', EV.kallang);
    const going = hostView?.filter((r) => r.status === 'yes' && r.waitlist_position === null).length;
    check('Host sees exactly 2 going (capacity respected)', going === 2, JSON.stringify(hostView));
    // (Mei hosts the past event, so test as Rachel.)
    const { error: past } = await rachel.rpc('set_rsvp', { p_event_id: EV.past, p_status: 'yes' });
    check("Can't RSVP to an event that already happened", /ended/i.test(errMsg(past)), errMsg(past));
    const { error: own } = await sundown.rpc('set_rsvp', { p_event_id: EV.kallang, p_status: 'yes' });
    check("Host can't RSVP to own event", /hosting/i.test(errMsg(own)), errMsg(own));
    const { error: direct } = await mei.from('rsvps').insert({ event_id: EV.concert, user_id: ID.mei, status: 'no' });
    check("Guests can't write RSVPs directly (must go through the rules)", !!direct, errMsg(direct));
  }

  // ── RSVP-by deadline ─────────────────────────────────────────────────
  section = 'RSVP-by deadline';
  {
    const day = 86400000;
    const { data: evId, error } = await arjun.rpc('save_event', {
      p_event: { approve_guests: false,
        title: 'Deadline test', status: 'published', visibility: 'public', location: 'Somewhere',
        date_time: new Date(Date.now() + 5 * day).toISOString(), rsvp_by: new Date(Date.now() - day).toISOString(),
      },
      p_questions: [],
    });
    check('Arjun creates an event whose RSVP-by has passed', !!evId, errMsg(error));
    const { error: late } = await rachel.rpc('set_rsvp', { p_event_id: evId, p_status: 'yes' });
    check('Rachel is told RSVPs have closed', /closed/i.test(errMsg(late)), errMsg(late));
    await arjun.from('event_invites').insert({ event_id: evId, invitee_id: ID.rachel, invited_by: ID.arjun });
    const { data: rInvites } = await rachel.rpc('get_my_invites');
    check("…and the closed invite isn't in her Invites", !(rInvites ?? []).some((i) => i.event_id === evId));
    const { error: bad } = await arjun.rpc('save_event', {
      p_event: { approve_guests: false, title: 'Bad', status: 'published', visibility: 'public', location: 'X',
        date_time: new Date(Date.now() + day).toISOString(), rsvp_by: new Date(Date.now() + 3 * day).toISOString() },
      p_questions: [],
    });
    check('RSVP-by after the start is rejected by the database', !!bad, errMsg(bad));
    const { data: del } = await rachel.from('events').delete().eq('id', evId).select('id');
    check("Rachel can't delete Arjun's event", !del?.length);
    const { data: del2, error: delErr } = await arjun.from('events').delete().eq('id', evId).select('id');
    check('Arjun (host) can delete it', del2?.length === 1, errMsg(delErr));
  }

  // ── Host edits keep guests' answers ──────────────────────────────────
  section = 'Editing';
  {
    const count = async () => (await sundown.from('rsvp_answers').select('id, rsvps!inner(event_id)').eq('rsvps.event_id', EV.fiveK)).data?.length ?? 0;
    const before = await count();
    const { data: ev } = await sundown.from('events').select(EVENT_COLS).eq('id', EV.fiveK).single();
    const { data: qs } = await sundown
      .from('event_questions').select('id, text, type, position, event_question_options(id, label, position)')
      .eq('event_id', EV.fiveK).order('position');
    const { error } = await sundown.rpc('save_event', {
      p_event: { approve_guests: false, id: ev.id, title: ev.title + ' (edited)', status: 'published', visibility: 'public',
        location: ev.location, date_time: ev.date_time, ends_at: ev.ends_at ?? '', cover_image: ev.cover_image ?? '' },
      p_questions: qs.map((q) => ({ id: q.id, text: q.text, type: q.type,
        options: q.event_question_options.map((o) => ({ id: o.id, label: o.label })) })),
    });
    const after = await count();
    check("Host renames the 5k without touching questions → guests' answers kept", !error && before > 0 && after === before, `${before} → ${after} ${errMsg(error)}`);
  }

  // ── Feed ─────────────────────────────────────────────────────────────
  section = 'Feed';
  {
    const { data: feed } = await arjun.rpc('get_home_feed', { p_limit: 30 });
    check('Arjun (follows Sundown) sees Sundown hosting Kallang', feed?.some((f) => f.verb === 'hosting' && f.target === 'Kallang night loop'));
    const { data: feedR } = await rachel.rpc('get_home_feed', { p_limit: 30 });
    check("Rachel's feed never shows private events she isn't invited to", !feedR?.some((f) => f.target === 'Kopi + cards night'));
    const { data: feedD } = await dev.rpc('get_home_feed', { p_limit: 30 });
    check('Feed returns at most the requested number of items', (feedD?.length ?? 0) <= 30);
    // Same query as loadFriends(): the invite popup's friend list.
    const { data: friends } = await rachel
      .from('follows')
      .select('users!follows_target_id_fkey!inner(id, account_type)')
      .eq('follower_id', ID.rachel)
      .eq('users.account_type', 'individual');
    const friendIds = (friends ?? []).map((r) => r.users?.id);
    check('Invite friend list: Rachel sees Dev but not Sundown (an org)', friendIds.includes(ID.dev) && !friendIds.includes(ID.sundown), JSON.stringify(friendIds));
  }

  // ── Home cards & badges ──────────────────────────────────────────────
  section = 'Home cards & badges';
  {
    const { data: going } = await rachel.rpc('get_my_going');
    const fiveK = going?.find((g) => g.event_id === EV.fiveK);
    check('Going card names the host (Sundown)', fiveK?.host_username === 'sundownrunners', JSON.stringify(fiveK));
    const faces = (fiveK?.friends_going_people ?? []).map((p) => p.id);
    check("Friends' faces = only Rachel's friends (Dev), not Arjun", faces.includes(ID.dev) && !faces.includes(ID.arjun) && fiveK?.friends_going === 1, JSON.stringify(fiveK?.friends_going_people));
    const { data: inv } = await dev.rpc('get_my_invites');
    const supper = inv?.find((i) => i.event_id === EV.supper);
    check('Invite has invited_at (for the unseen badge) and host', !!supper?.invited_at && supper?.host_username === 'racheltan', JSON.stringify(supper));
    const now = new Date().toISOString();
    const { error: seenErr } = await rachel.from('users').update({ last_seen_friends_at: now }).eq('id', ID.rachel);
    const { data: me } = await rachel.rpc('get_my_profile').maybeSingle();
    check('Opening Friends saves "seen" on the account', !seenErr && me?.last_seen_friends_at && new Date(me.last_seen_friends_at).getTime() === new Date(now).getTime(), errMsg(seenErr) || JSON.stringify(me?.last_seen_friends_at));
    await rachel.from('users').update({ last_seen_invites_at: now }).eq('id', ID.dev);
    const { data: devMe } = await dev.rpc('get_my_profile').maybeSingle();
    check("Rachel can't change Dev's seen times", devMe?.last_seen_invites_at === null, JSON.stringify(devMe?.last_seen_invites_at));
    const { error: peek } = await rachel.from('users').select('last_seen_friends_at').eq('id', ID.dev);
    check("Rachel can't read Dev's seen times", !!peek, errMsg(peek));
    // Per-item "seen" (badges count down one by one)
    const { error: s1 } = await rachel.from('seen_items').upsert(
      [{ kind: 'invites', item_key: EV.fiveK }], { onConflict: 'user_id,kind,item_key', ignoreDuplicates: true });
    const { error: s2 } = await rachel.from('seen_items').upsert(
      [{ kind: 'invites', item_key: EV.fiveK }], { onConflict: 'user_id,kind,item_key', ignoreDuplicates: true });
    const { data: mine } = await rachel.from('seen_items').select('item_key').eq('kind', 'invites');
    check('Viewing an invite saves it as seen (repeat views are fine)', !s1 && !s2 && mine?.length === 1, errMsg(s1 || s2) || JSON.stringify(mine));
    const { error: forge } = await rachel.from('seen_items').insert({ user_id: ID.dev, kind: 'invites', item_key: 'x' });
    check("Rachel can't mark things seen for Dev", !!forge, errMsg(forge));
    await dev.from('seen_items').insert({ kind: 'friends', item_key: 'dev-row' });
    const { data: spy } = await rachel.from('seen_items').select('item_key').eq('user_id', ID.dev);
    check("Rachel can't read Dev's seen items", !spy?.length, JSON.stringify(spy));
    await rachel.from('seen_items').delete().eq('user_id', ID.dev);
    const { data: devRows } = await dev.from('seen_items').select('item_key');
    check("Rachel can't clear Dev's seen items", devRows?.length === 1, JSON.stringify(devRows));
    const { error: bad } = await rachel.from('seen_items').insert({ kind: 'nonsense', item_key: 'x' });
    check('Only Friends / Invites seen items are accepted', !!bad, errMsg(bad));
    await rachel.from('seen_items').delete().eq('kind', 'invites');
    const { data: cleared } = await rachel.from('seen_items').select('item_key');
    check('Clearing seen items (watermark moved up) works', !cleared?.length, JSON.stringify(cleared));
  }

  // ── Guest invites ────────────────────────────────────────────────────
  section = 'Guest invites';
  {
    // Supper is private, hosted by Rachel, guest invites OFF; Dev is going.
    const { error: off } = await dev.from('event_invites').insert({ event_id: EV.supper, invitee_id: ID.kopi, invited_by: ID.dev });
    check("Guest can't invite to a private event when the host hasn't allowed it", !!off, errMsg(off));
    const { error: allow } = await rachel.from('events').update({ allow_guest_invites: true }).eq('id', EV.supper);
    check('Host turns on "Allow others to invite"', !allow, errMsg(allow));
    const { data: before } = await kopi.from('events').select('id').eq('id', EV.supper);
    check("Kopi Club can't see Rachel's private supper yet", !before?.length);
    const { error: on } = await dev.from('event_invites').insert({ event_id: EV.supper, invitee_id: ID.kopi, invited_by: ID.dev });
    check('…then Dev (a guest) can invite Kopi Club', !on, errMsg(on));
    const { data: seen } = await kopi.from('events').select('id').eq('id', EV.supper);
    check('…and Kopi Club can now see the private event', seen?.length === 1);
    const { data: kopiInv } = await kopi.rpc('get_my_invites');
    const sup = kopiInv?.find((i) => i.event_id === EV.supper);
    check("…it's on their Home: invited by Dev, hosted by Rachel", /dev/i.test(sup?.inviter_name ?? '') && sup?.host_username === 'racheltan', JSON.stringify(sup));
    const { error: imp } = await dev.from('event_invites').insert({ event_id: EV.supper, invitee_id: ID.hall, invited_by: ID.rachel });
    check("Can't send an invite in someone else's name", !!imp, errMsg(imp));
    const { data: others } = await arjun.from('event_invites').select('invitee_id, invited_by').eq('event_id', EV.kallang);
    check("Guests only see their own sent/received invites (Arjun can't see Mei's)", !others?.some((r) => r.invited_by === ID.mei), JSON.stringify(others));
    const { data: hostSees } = await sundown.from('event_invites').select('invitee_id').eq('event_id', EV.kallang);
    check('Host sees invites sent by guests', hostSees?.some((r) => r.invitee_id === ID.kopi), JSON.stringify(hostSees));
    const { error: hostPub } = await sundown.from('event_invites').insert({ event_id: EV.fiveK, invitee_id: ID.mei, invited_by: ID.sundown });
    check('Host can invite to a public event (event form, any visibility)', !hostPub, errMsg(hostPub));
  }

  // ── Leave, undo, rejoin ──────────────────────────────────────────────
  section = 'Leave & rejoin';
  {
    // Kallang (capacity 2) is full again: Arjun + Mei going, Dev waitlisted, Rachel left.
    const { data: goingNow } = await rachel.rpc('get_my_going');
    check('After leaving, Kallang is gone from Rachel\'s "You\'re going"', !goingNow?.some((g) => g.event_id === EV.kallang), JSON.stringify(goingNow?.map((g) => g.title)));
    const { data: hostRows } = await sundown.from('rsvps').select('status').eq('event_id', EV.kallang).eq('user_id', ID.rachel).single();
    check("…and the host sees her as can't go", hostRows?.status === 'no', JSON.stringify(hostRows));
    const { data: undo } = await rachel.rpc('set_rsvp', { p_event_id: EV.kallang, p_status: null });
    check('Undo after leaving clears the reply', undo?.status === null, JSON.stringify(undo));
    const { data: back } = await rachel.rpc('set_rsvp', { p_event_id: EV.kallang, p_status: 'yes' });
    check('Rejoining a full event puts you behind the waitlist (#2)', back?.waitlisted === true && back?.waitlist_rank === 2, JSON.stringify(back));
    const { data: list } = await rachel.rpc('get_event_participants', { p_event_id: EV.kallang });
    check('…and a waitlisted guest still gets no participant list', Array.isArray(list) && list.length === 0, JSON.stringify(list));
    const { data: plist } = await arjun.rpc('get_event_participants', { p_event_id: EV.fiveK });
    check("Participant list never includes people who can't go (Mei on the 5k)", !plist?.some((p) => p.id === ID.mei), JSON.stringify(plist));
    const { error: maybeErr } = await mei.rpc('set_rsvp', { p_event_id: EV.fiveK, p_status: 'maybe' });
    check('"Maybe" is no longer accepted', !!maybeErr, errMsg(maybeErr));
  }

  // ── Host responses ───────────────────────────────────────────────────
  section = 'Host responses';
  {
    // The exact query the Responses screen runs (src/lib/responses.ts).
    const { data: rows, error: rErr } = await kopi
      .from('rsvps')
      .select('created_at, waitlist_position, user:users!rsvps_user_id_fkey(id, name, username, avatar_url), rsvp_answers(question_id, option_id, text_answer)')
      .eq('event_id', EV.kopi)
      .eq('status', 'yes');
    const meiRow = rows?.find((r) => r.user?.id === ID.mei);
    check("Host's Responses query returns each guest with their answers", !rErr && meiRow?.rsvp_answers?.some((a) => a.text_answer === 'Peanuts'), errMsg(rErr) || JSON.stringify(rows));
    const { data: devSees } = await dev.from('rsvps')
      .select('user_id, rsvp_answers(text_answer)').eq('event_id', EV.kopi).eq('status', 'yes');
    check("A guest running the same query sees only their own answers", devSees?.every((r) => r.user_id === ID.dev), JSON.stringify(devSees));
    const { data: qs } = await kopi.from('event_questions').select('id, important').eq('event_id', EV.kopi);
    check('Questions carry the Important flag (off by default)', qs?.length && qs.every((q) => q.important === false), JSON.stringify(qs));

    const { data: newId, error: saveErr } = await rachel.rpc('save_event', {
      p_event: { approve_guests: false, title: 'Responses test', status: 'draft', visibility: 'public' },
      p_questions: [
        { text: 'Allergies?', type: 'short', important: true, options: [] },
        { text: 'Shirt size', type: 'mc', options: [{ label: 'S' }, { label: 'M' }] },
      ],
    });
    const { data: saved } = await rachel.from('event_questions').select('text, important').eq('event_id', newId).order('position');
    check('Host marks a question Important and it saves', !saveErr && saved?.[0]?.important === true && saved?.[1]?.important === false, errMsg(saveErr) || JSON.stringify(saved));
    const { data: qid } = await rachel.from('event_questions').select('id').eq('event_id', newId).eq('position', 1).single();
    await rachel.rpc('save_event', {
      p_event: { approve_guests: false, id: newId, title: 'Responses test', status: 'draft', visibility: 'public' },
      p_questions: [{ id: qid?.id, text: 'Shirt size', type: 'mc', important: true, options: [{ label: 'S' }] }],
    });
    const { data: edited } = await rachel.from('event_questions').select('text, important').eq('event_id', newId);
    check('Editing an event updates the flag (and drops removed questions)', edited?.length === 1 && edited[0].important === true, JSON.stringify(edited));
    await rachel.from('events').delete().eq('id', newId);

    // RSVP-by on invite cards
    const closes = new Date(Date.now() + 26 * 3600e3).toISOString();
    await rachel.from('events').update({ rsvp_by: closes }).eq('id', EV.supper);
    const { data: meiInv } = await mei.rpc('get_my_invites');
    const sup = meiInv?.find((i) => i.event_id === EV.supper);
    check('Invites include the RSVP-by deadline (for the banner)', sup && new Date(sup.rsvp_by).getTime() === new Date(closes).getTime(), JSON.stringify(sup?.rsvp_by));
  }

  // ── Profiles ─────────────────────────────────────────────────────────
  section = 'Profiles';
  {
    // Hall isn't part of Rachel's private supper: the profile must not count it.
    const { data: rp } = await hall.rpc('get_profile', { p_user: ID.rachel });
    const { data: hallSees } = await hall.rpc('get_profile_events', { p_user: ID.rachel, p_when: 'upcoming' });
    check("Profile counts only events the viewer can see (no private supper for Hall)",
      rp && rp.upcoming_count === (hallSees?.length ?? -1) && !hallSees?.some((e) => e.id === EV.supper),
      JSON.stringify({ count: rp?.upcoming_count, visible: hallSees?.map((e) => e.id) }));
    check('Profile events include ones they go to, not just host (Rachel → the 5k)',
      hallSees?.some((e) => e.id === EV.fiveK && e.hosting === false), JSON.stringify(hallSees));
    const { data: mp } = await mei.rpc('get_profile', { p_user: ID.rachel });
    check('…while Mei (invited) does see it counted', mp && mp.upcoming_count === rp.upcoming_count + 1,
      JSON.stringify({ mei: mp?.upcoming_count, hall: rp?.upcoming_count }));

    // Events attended: past events you went to or hosted; others see public ones only.
    const isPast = (e) => e?.status === 'published' && new Date(e.ends_at ?? e.date_time) < new Date();
    const { data: meiRsvps } = await mei.from('rsvps')
      .select('events(id, status, visibility, date_time, ends_at)')
      .eq('user_id', ID.mei).eq('status', 'yes').is('waitlist_position', null);
    const { data: meiHosted } = await mei.from('events')
      .select('id, status, visibility, date_time, ends_at').eq('host_id', ID.mei);
    const attended = new Map([...(meiRsvps ?? []).map((r) => r.events), ...(meiHosted ?? [])]
      .filter(isPast).map((e) => [e.id, e]));
    const { data: meiOwn } = await mei.rpc('get_profile', { p_user: ID.mei });
    const { data: meiByHall } = await hall.rpc('get_profile', { p_user: ID.mei });
    check('Events attended (own) counts every past event you went to or hosted',
      meiOwn?.attended_count === attended.size && (meiHosted ?? []).some((e) => e.id === EV.past),
      JSON.stringify({ count: meiOwn?.attended_count, expected: attended.size }));
    check('…others see only the public ones',
      meiByHall?.attended_count === [...attended.values()].filter((e) => e.visibility === 'public').length,
      JSON.stringify({ hall: meiByHall?.attended_count }));

    // Rachel and Dev are friends, and Dev follows Kopi Club → "Followed by 1 friend" on Kopi's profile.
    const { data: kp } = await rachel.rpc('get_profile', { p_user: ID.kopi });
    // (The real account may also be a mutual: Rachel follows it in the seed.)
    check('"Followed by" = people you follow who follow them', kp?.mutual_count === kp?.mutuals?.length && kp.mutuals.some((m) => m.id === ID.dev) && !kp.mutuals.some((m) => [ID.sundown, ID.hall, ID.arjun].includes(m.id)), JSON.stringify(kp?.mutuals));
    check("…and relation is 'none' (Rachel doesn't follow Kopi)", kp?.relation === 'none', kp?.relation);
    const { data: fl } = await rachel.rpc('get_followers', { p_user: ID.kopi });
    const mine = (f) => ['friends', 'following', 'me'].includes(f.relation);
    const firstNotFollowed = fl?.findIndex((f) => !mine(f)) ?? -1;
    check('Follower list puts your friends first', fl?.some((f) => f.id === ID.dev && f.relation === 'friends') &&
      (firstNotFollowed === -1 || fl.slice(firstNotFollowed).every((f) => !mine(f))), JSON.stringify(fl?.map((f) => [f.id, f.relation])));

    const { data: own } = await rachel.rpc('get_profile', { p_user: ID.rachel });
    check('Your own profile says is_me', own?.is_me === true);
    const { data: none } = await rachel.rpc('get_profile', { p_user: '00000000-0000-4000-8000-000000000000' });
    check('Unknown account → no profile', none === null, JSON.stringify(none));

    const { data: before } = await rachel.rpc('get_profile', { p_user: ID.sundown });
    const { data: r1, error: f1 } = await mei.rpc('follow_user', { p_target: ID.sundown });
    const { data: after } = await rachel.rpc('get_profile', { p_user: ID.sundown });
    check('Following an org is instant and the count goes up', !f1 && r1 === 'following' && after.followers_count === before.followers_count + 1, errMsg(f1) || r1);
    await mei.rpc('unfollow_user', { p_target: ID.sundown });
    const { data: back } = await rachel.rpc('get_profile', { p_user: ID.sundown });
    check('Unfollow works', back.followers_count === before.followers_count);
    const { error: forge } = await rachel.from('follows').insert({ follower_id: ID.dev, target_id: ID.hall });
    check("Follows can't be written directly (only through the RPCs)", !!forge, errMsg(forge));
    const { data: othersRows } = await hall.from('follows').select('id').eq('follower_id', ID.rachel);
    check("Other people's follows aren't readable", !othersRows?.length);

    const anon = createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const { error: anonErr } = await anon.rpc('get_profile', { p_user: ID.rachel });
    check('Signed-out visitors get no profiles', !!anonErr, errMsg(anonErr));
  }

  // ── Friends (request + accept) & private profiles ────────────────────
  section = 'Friends & private profiles';
  {
    const rel = async (client, other) => (await client.rpc('get_profile', { p_user: other })).data?.relation;
    // Mei and Arjun are strangers to start with.
    const { data: asked, error: askErr } = await mei.rpc('follow_user', { p_target: ID.arjun });
    check('Asking a person = a pending request', !askErr && asked === 'requested', errMsg(askErr) || asked);
    check('…they see it as incoming', (await rel(arjun, ID.mei)) === 'incoming');
    const { data: feedA } = await arjun.rpc('get_home_feed', { p_limit: 30 });
    check('…and it is at the top of their Friends feed', feedA?.[0]?.verb === 'request' && feedA[0].actor_id === ID.mei, JSON.stringify(feedA?.[0]));
    const { data: meiP } = await rachel.rpc('get_profile', { p_user: ID.arjun });
    const { data: arjunFriends } = await rachel.rpc('get_followers', { p_user: ID.arjun });
    check("A pending request doesn't count as a friend", !arjunFriends?.some((f) => f.id === ID.mei), JSON.stringify(meiP?.followers_count));
    const { error: wrongAccept } = await mei.rpc('respond_to_request', { p_requester: ID.arjun, p_accept: true });
    check("You can't accept your own request", !!wrongAccept, errMsg(wrongAccept));

    const { data: acc, error: accErr } = await arjun.rpc('respond_to_request', { p_requester: ID.mei, p_accept: true });
    check('Accepting makes you friends (both ways)', !accErr && acc === 'friends' && (await rel(mei, ID.arjun)) === 'friends', errMsg(accErr) || acc);
    const { data: feedM } = await mei.rpc('get_home_feed', { p_limit: 30 });
    check('…and the asker sees "accepted your friend request"', feedM?.some((f) => f.verb === 'accepted' && f.actor_id === ID.arjun), JSON.stringify(feedM?.slice(0, 3)));
    const { data: feedA2 } = await arjun.rpc('get_home_feed', { p_limit: 30 });
    check('…while the accepter sees no request any more', !feedA2?.some((f) => f.verb === 'request' && f.actor_id === ID.mei));

    const { data: un } = await arjun.rpc('unfollow_user', { p_target: ID.mei });
    check('Removing a friend removes both sides', un === 'none' && (await rel(mei, ID.arjun)) === 'none', un);

    // Asking back accepts: Mei asks Arjun, then Arjun "adds" Mei.
    await mei.rpc('follow_user', { p_target: ID.arjun });
    const { data: back } = await arjun.rpc('follow_user', { p_target: ID.mei });
    check('Asking someone who asked you = accepting', back === 'friends' && (await rel(mei, ID.arjun)) === 'friends', back);
    await mei.rpc('unfollow_user', { p_target: ID.arjun });

    // Decline: the request is removed, so the asker can ask again.
    await mei.rpc('follow_user', { p_target: ID.arjun });
    const { data: dec } = await arjun.rpc('respond_to_request', { p_requester: ID.mei, p_accept: false });
    check('Declining resets it: asker sees "Add friend" again', dec === 'none' && (await rel(mei, ID.arjun)) === 'none', dec);
    const { data: feedA3 } = await arjun.rpc('get_home_feed', { p_limit: 30 });
    check('…and the request leaves their feed', !feedA3?.some((f) => f.verb === 'request' && f.actor_id === ID.mei));
    await mei.rpc('follow_user', { p_target: ID.arjun });
    const { data: cancelled } = await mei.rpc('unfollow_user', { p_target: ID.arjun });
    check('Cancelling a request', cancelled === 'none' && (await rel(arjun, ID.mei)) === 'none', cancelled);

    // Invite lists: only accepted friends.
    await mei.rpc('follow_user', { p_target: ID.dev });
    const { data: meiFriends } = await mei.from('follows').select('target_id').eq('follower_id', ID.mei).eq('status', 'accepted');
    check("A pending request doesn't put them on your invite list", !meiFriends?.some((f) => f.target_id === ID.dev));
    await mei.rpc('unfollow_user', { p_target: ID.dev });

    // Private profiles. Rachel (friends with Dev) goes private; Hall is a stranger, Dev a friend.
    const { error: privErr } = await rachel.from('users').update({ is_private: true }).eq('id', ID.rachel);
    check('You can make your profile private', !privErr, errMsg(privErr));
    const { data: rHall } = await hall.rpc('get_profile', { p_user: ID.rachel });
    check('…others see it is private', rHall?.is_private === true);
    const { data: hallEvents } = await hall.rpc('get_profile_events', { p_user: ID.rachel, p_when: 'upcoming' });
    const { data: hallPast } = await hall.rpc('get_profile_events', { p_user: ID.rachel, p_when: 'past' });
    check('A stranger sees no events on a private profile (none shared)', !hallEvents?.length && !hallPast?.length && rHall.upcoming_count === 0,
      JSON.stringify(hallEvents?.map((e) => e.title)));
    // Her own event that Dev has nothing to do with.
    const { data: hersOnly } = await rachel.rpc('save_event', {
      p_event: { approve_guests: false, title: 'Only Rachel', status: 'published', visibility: 'public', location: 'Somewhere',
        date_time: new Date(Date.now() + 5 * 86400e3).toISOString() },
      p_questions: [],
    });
    const { data: devEvents } = await dev.rpc('get_profile_events', { p_user: ID.rachel, p_when: 'upcoming' });
    // (2026-12-18) Friends of a private profile see everything, not just shared events.
    const { data: devOwn } = await dev.rpc('get_profile_events', { p_user: ID.dev, p_when: 'upcoming' });
    const devIds = new Set((devOwn ?? []).map((e) => e.id));
    check("A friend sees her events too, not only shared ones",
      devEvents?.some((e) => e.id === EV.fiveK) && devEvents.some((e) => e.id === hersOnly) && !devIds.has(hersOnly),
      JSON.stringify(devEvents?.map((e) => e.title)));
    const { data: hallFriends } = await hall.rpc('get_followers', { p_user: ID.rachel });
    check('A stranger sees no friends on a private profile (none mutual)', Array.isArray(hallFriends) && hallFriends.length === 0, JSON.stringify(hallFriends));
    const { data: ownEvents } = await rachel.rpc('get_profile_events', { p_user: ID.rachel, p_when: 'upcoming' });
    check('You still see all your own events (incl. ones nobody else is shown)',
      (ownEvents?.length ?? 0) >= (devEvents?.length ?? 0) && ownEvents.some((e) => e.id === EV.supper), JSON.stringify(ownEvents?.map((e) => e.title)));
    await rachel.from('events').delete().eq('id', hersOnly);
    const { data: ownFriends } = await rachel.rpc('get_followers', { p_user: ID.rachel });
    check('…and all your friends', ownFriends?.some((f) => f.id === ID.dev));

    // Feed: a private person's "going" shows to friends only. Arjun follows Sundown;
    // make Sundown (an org, doesn't follow Arjun back) private and check Arjun's feed.
    await sundown.from('users').update({ is_private: true }).eq('id', ID.sundown);
    await sundown.rpc('follow_user', { p_target: ID.hall });
    await hall.rpc('follow_user', { p_target: ID.sundown });
    const { error: goErr } = await sundown.rpc('set_rsvp', { p_event_id: EV.hike, p_status: 'yes' });
    check('(setup) Sundown is going to the hike', !goErr, errMsg(goErr));
    // (2026-12-18) Private accounts: accepted followers / friends see their activity.
    const { data: arjunFeed } = await arjun.rpc('get_home_feed', { p_limit: 50 });
    check("A private org's \"going\" shows to its accepted followers (Arjun)",
      arjunFeed?.some((f) => f.verb === 'going' && f.actor_id === ID.sundown), JSON.stringify(arjunFeed?.filter((f) => f.actor_id === ID.sundown)));
    const { data: hallFeed } = await hall.rpc('get_home_feed', { p_limit: 50 });
    check("…but not while a follow request is still waiting (Hall)", !hallFeed?.some((f) => f.verb === 'going' && f.actor_id === ID.sundown),
      JSON.stringify(hallFeed?.filter((f) => f.actor_id === ID.sundown)));
    await sundown.rpc('set_rsvp', { p_event_id: EV.hike, p_status: null });
    await sundown.rpc('unfollow_user', { p_target: ID.hall });
    await hall.rpc('unfollow_user', { p_target: ID.sundown });
    await sundown.from('users').update({ is_private: false }).eq('id', ID.sundown);
    await rachel.from('users').update({ is_private: false }).eq('id', ID.rachel);
  }

  // ── Social links ─────────────────────────────────────────────────────
  section = 'Social links';
  {
    const { data: rp } = await hall.rpc('get_profile', { p_user: ID.rachel });
    check('Profiles show Instagram and LinkedIn', rp?.instagram === 'rachel.runs' && /linkedin\.com\/in\//.test(rp?.linkedin ?? ''),
      JSON.stringify({ ig: rp?.instagram, li: rp?.linkedin }));
    const { error: badIg } = await hall.from('users').update({ instagram: 'not a handle' }).eq('id', ID.hall);
    check("An Instagram value that isn't a handle is refused", !!badIg, errMsg(badIg));
    const { error: badLi } = await hall.from('users').update({ linkedin: 'javascript:alert(1)//linkedin.com/in/x' }).eq('id', ID.hall);
    check("A LinkedIn value that isn't a linkedin.com link is refused", !!badLi, errMsg(badLi));
    const { error: okLinks } = await hall.from('users')
      .update({ instagram: 'hall.e', linkedin: 'https://www.linkedin.com/company/hall-e' }).eq('id', ID.hall);
    check('Valid links save', !okLinks, errMsg(okLinks));
    const { data: forge } = await hall.from('users').update({ instagram: 'hijack' }).eq('id', ID.rachel).select('id');
    check("Can't set someone else's links", !forge?.length);
    await hall.from('users').update({ instagram: null, linkedin: null }).eq('id', ID.hall);
  }

  // ── Archive albums ───────────────────────────────────────────────────
  section = 'Archive albums';
  {
    // Albums on profile events (Archive)
    const { data: past } = await hall.rpc('get_profile_events', { p_user: ID.rachel, p_when: 'past' });
    const track = past?.find((e) => e.id === EV.past);
    check('Archive events carry their album (track night: 4 photos)', track?.album?.length === 4, JSON.stringify(track));
    check("…and say whether they hosted or went", track?.hosting === false);

    // Who went: the count is everyone; faces are everyone only if you were there.
    const { data: goingRows } = await rachel.rpc('get_event_participants', { p_event_id: EV.past });
    const everyone = (goingRows?.length ?? 0) + 1; // + host
    const { data: rPast } = await rachel.rpc('get_profile_events', { p_user: ID.rachel, p_when: 'past' });
    const rTrack = rPast?.find((e) => e.id === EV.past);
    check('Someone who went sees how many went and their faces', rTrack?.went?.count === everyone
      && rTrack.went.faces.length === Math.min(everyone, 5) && rTrack.went.faces.some((f) => f.id === ID.mei),
      JSON.stringify(rTrack?.went));
    const { data: hallFollows } = await hall.from('follows').select('target_id').eq('follower_id', ID.hall).eq('status', 'accepted');
    const allowed = new Set([ID.mei, ID.hall, ...(hallFollows ?? []).map((f) => f.target_id)]);
    check("Someone who didn't go sees the count but only friends' faces (and the host)",
      track?.went?.count === everyone && track.went.faces.every((f) => allowed.has(f.id)),
      JSON.stringify(track?.went));
    const { data: upc } = await hall.rpc('get_profile_events', { p_user: ID.rachel, p_when: 'upcoming' });
    check('Upcoming cards carry their host and who is going', (upc ?? []).length > 0
      && upc.every((e) => e.host?.id && e.went && e.went.count >= 1
        && e.went.faces.every((f) => allowed.has(f.id) || f.id === e.host.id)), JSON.stringify(upc?.map((e) => e.went)));
  }

  // ── Edit memory ──────────────────────────────────────────────────────
  section = 'Edit memory';
  {
    const pastOf = async (who, owner) => (await who.rpc('get_profile_events', { p_user: owner, p_when: 'past' })).data ?? [];
    const { data: hallMem } = await hall.rpc('get_memory', { p_event: EV.past });
    check("Someone who didn't go has no memory to edit", hallMem === null);
    const { error: hallSave } = await hall.rpc('save_memory', { p_event: EV.past, p_hidden: true, p_photos: null });
    check("…and can't save one", !!hallSave, errMsg(hallSave));

    const { data: mem } = await rachel.rpc('get_memory', { p_event: EV.past });
    check('Someone who went gets the photos to choose from (cover + album)', mem?.choices?.length === 5 && mem.photos === null,
      JSON.stringify(mem));
    const { data: devChoices } = await dev.rpc('get_memory', { p_event: EV.past });
    const devOwn = devChoices?.choices?.filter((c) => c.mine) ?? [];
    check('Edit memory marks photos you added to the album as yours (removable), others not',
      devOwn.length === 1 && devOwn[0].source === 'album' && mem.choices.filter((c) => c.mine).length === 2
      // The cover first, then your own photos, then everyone else's.
      && mem.choices[0].source === 'cover'
      && mem.choices.slice(1, 1 + mem.choices.filter((c) => c.mine).length).every((c) => c.mine), JSON.stringify(devChoices?.choices));
    const cover = mem.choices.find((c) => c.source === 'cover').url;
    const second = mem.choices.filter((c) => c.source === 'album')[1].url;

    // Choose photos → only Rachel's post changes.
    const { error: chooseErr } = await rachel.rpc('save_memory', { p_event: EV.past, p_hidden: false, p_photos: [second, cover] });
    const hallView = (await pastOf(hall, ID.rachel)).find((e) => e.id === EV.past);
    const devView = (await pastOf(hall, ID.dev)).find((e) => e.id === EV.past);
    check('Chosen photos show on her post, in her order', !chooseErr && hallView?.cover_image === second
      && JSON.stringify(hallView.album) === JSON.stringify([cover]), errMsg(chooseErr) || JSON.stringify(hallView));
    check("…and don't change anyone else's post", devView?.album?.length === 4);
    const { error: foreign } = await rachel.rpc('save_memory', { p_event: EV.past, p_hidden: false, p_photos: ['https://evil.example/x.jpg'] });
    check("Can't choose a photo that isn't the event's", !!foreign, errMsg(foreign));

    // Own photos: only on her post, never in the shared album.
    const { error: badUrl } = await rachel.rpc('add_memory_photo', { p_event: EV.past, p_url: 'https://evil.example/x.jpg' });
    check("Own photos must be files in your own folder", !!badUrl, errMsg(badUrl));
    const mine = `${URL}/storage/v1/object/public/event-media/${ID.rachel}/${EV.past}-test-0.jpg`;
    const { error: addErr } = await rachel.rpc('add_memory_photo', { p_event: EV.past, p_url: mine });
    const { data: mem2 } = await rachel.rpc('get_memory', { p_event: EV.past });
    check('Adding your own photo puts it on your post (and in your choice)', !addErr
      && mem2?.choices?.some((c) => c.url === mine && c.mine) && mem2.photos?.at(-1) === mine, errMsg(addErr) || JSON.stringify(mem2));
    const { data: devMem } = await dev.rpc('get_memory', { p_event: EV.past });
    const { data: media } = await dev.from('media').select('url').eq('event_id', EV.past);
    check("…but not in anyone else's memory or the shared album", !devMem?.choices?.some((c) => c.url === mine)
      && !media?.some((m) => m.url === mine));
    const { error: directIns } = await hall.from('memory_photos').insert({ user_id: ID.hall, event_id: EV.past, url: mine });
    check("Memory photos can't be written directly", !!directIns, errMsg(directIns));
    const { data: peek } = await hall.from('memories').select('*').eq('user_id', ID.rachel);
    check("Other people's memory settings can't be read directly", !peek?.length);

    // Hide from profile.
    const { data: before } = await hall.rpc('get_profile', { p_user: ID.rachel });
    const { error: hideErr } = await rachel.rpc('save_memory', { p_event: EV.past, p_hidden: true, p_photos: null });
    const { data: after } = await hall.rpc('get_profile', { p_user: ID.rachel });
    const hallList = await pastOf(hall, ID.rachel);
    const ownList = await pastOf(rachel, ID.rachel);
    check('A hidden post disappears for others (and from their Archive count)', !hideErr
      && !hallList.some((e) => e.id === EV.past) && after?.past_count === before?.past_count - 1, errMsg(hideErr));
    check('…but the owner still sees it, marked hidden', ownList.find((e) => e.id === EV.past)?.hidden === true);
    await rachel.rpc('save_memory', { p_event: EV.past, p_hidden: false, p_photos: null });
    check('…and unhiding brings it back', (await pastOf(hall, ID.rachel)).some((e) => e.id === EV.past));
  }

  // ── Security hardening (2026-12-02 audit) ────────────────────────────
  section = 'Security hardening';
  {
    // Albums: only the host and guests who went can add photos, into their own folder.
    const fileOf = (uploader, name = 'test') => `${URL}/storage/v1/object/public/event-media/${uploader}/${name}.jpg`;
    const photo = (who, uploader, event = EV.past, url = fileOf(uploader)) =>
      who.from('media').insert({ event_id: event, uploader_id: uploader, type: 'photo', url });
    const { error: strangerPhoto } = await photo(hall, ID.hall);
    check("Someone who didn't go can't add photos to a public event's album", !!strangerPhoto, errMsg(strangerPhoto));
    const { error: guestPhoto } = await photo(dev, ID.dev);
    check('A guest who went can add photos', !guestPhoto, errMsg(guestPhoto));
    const { error: hostPhoto } = await photo(mei, ID.mei);
    check('The host can add photos', !hostPhoto, errMsg(hostPhoto));
    const { error: wrongFolder } = await photo(dev, ID.dev, EV.past, fileOf(ID.rachel, 'stolen'));
    check("A photo must be a file in the uploader's own folder", !!wrongFolder, errMsg(wrongFolder));
    const { error: offsite } = await photo(dev, ID.dev, EV.past, 'https://evil.example/x.jpg');
    check('…not an outside link', !!offsite, errMsg(offsite));
    const sneaky = `https://evil.example/pixel.gif?x=/storage/v1/object/public/event-media/${ID.dev}/a.jpg`;
    const { error: sneakyAlbum } = await photo(dev, ID.dev, EV.past, sneaky);
    const { error: sneakyPost } = await dev.rpc('add_memory_photo', { p_event: EV.past, p_url: sneaky });
    check("…not an outside link dressed up with a storage path", !!sneakyAlbum && !!sneakyPost, errMsg(sneakyAlbum) + ' / ' + errMsg(sneakyPost));
    const otherProject = `https://someoneelse.supabase.co/storage/v1/object/public/event-media/${ID.dev}/a.jpg`;
    const { error: otherAlbum } = await photo(dev, ID.dev, EV.past, otherProject);
    check("…nor a file in another Supabase project's storage", !!otherAlbum, errMsg(otherAlbum));
    const { error: early } = await photo(rachel, ID.rachel, EV.fiveK);
    check('Guests going can add photos before the event too', !early, errMsg(early));
    await rachel.from('media').delete().eq('uploader_id', ID.rachel).eq('url', fileOf(ID.rachel));

    // Blocking hides each other's photos; the host can remove any photo.
    // (A guest blocks, not the host: a host blocking someone also removes them from the event.)
    await rachel.from('blocks').insert({ blocker_id: ID.rachel, blocked_id: ID.dev });
    const { data: rachelSees } = await rachel.from('media').select('id').eq('event_id', EV.past).eq('uploader_id', ID.dev);
    await rachel.from('blocks').delete().eq('blocker_id', ID.rachel).eq('blocked_id', ID.dev);
    check("A blocked person's photos are hidden from you", !rachelSees?.length, JSON.stringify(rachelSees));
    const { data: rachelDel } = await rachel.from('media').delete().eq('event_id', EV.past).eq('uploader_id', ID.dev).eq('url', fileOf(ID.dev)).select('id');
    check("Guests can't remove other guests' photos", !rachelDel?.length);
    const { data: hostDel } = await mei.from('media').delete().eq('event_id', EV.past).eq('uploader_id', ID.dev).eq('url', fileOf(ID.dev)).select('id');
    check('The host can remove any photo from their event', hostDel?.length === 1, JSON.stringify(hostDel));
    await mei.from('media').delete().eq('uploader_id', ID.mei).eq('url', fileOf(ID.mei));

    // Blocked: the basic users row is hidden both ways.
    await mei.from('blocks').insert({ blocker_id: ID.mei, blocked_id: ID.arjun });
    const { data: aSeesM } = await arjun.from('users').select('id, name').eq('id', ID.mei);
    const { data: mSeesA } = await mei.from('users').select('id, name').eq('id', ID.arjun);
    check("Blocked people can't read each other's profile row", !aSeesM?.length && !mSeesA?.length, JSON.stringify({ aSeesM, mSeesA }));
    await mei.from('blocks').delete().eq('blocker_id', ID.mei).eq('blocked_id', ID.arjun);
    const { data: back } = await arjun.from('users').select('id').eq('id', ID.mei);
    check('…and can again after unblocking', back?.length === 1);

    // Answers: an option from another question is refused.
    const { data: rRsvp } = await rachel.from('rsvps').select('id').eq('event_id', EV.fiveK).eq('user_id', ID.rachel).single();
    const { data: fiveKQs } = await rachel.from('event_questions').select('id, type').eq('event_id', EV.fiveK);
    const shortQ = fiveKQs?.find((q) => q.type === 'short');
    const mcQ = fiveKQs?.find((q) => q.type === 'mc');
    const { data: mcOpt } = await rachel.from('event_question_options').select('id').eq('question_id', mcQ?.id).limit(1).single();
    const { error: badOpt } = await rachel.from('rsvp_answers').insert({ rsvp_id: rRsvp?.id, question_id: shortQ?.id, option_id: mcOpt?.id });
    check("An answer can't use an option from a different question", !!badOpt, errMsg(badOpt));

    // Signed-out clients: no table access at all.
    const anonC = createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    let anonRows = 0;
    for (const t of ['users', 'events', 'rsvps', 'follows', 'media', 'event_invites', 'profile_photos', 'reports', 'blocks']) {
      const { data } = await anonC.from(t).select('*').limit(1);
      anonRows += data?.length ?? 0;
    }
    check('Signed-out clients read nothing from any table', anonRows === 0, String(anonRows));
    const { data: preview } = await anonC.rpc('get_invite_preview', { code: 'NOTAREALCODE' });
    check('…but the invite-link preview still works for them', preview === null || typeof preview === 'object');
  }

  // ── Block & report ───────────────────────────────────────────────────
  section = 'Block & report';
  {
    // Kallang (capacity 2): Arjun + Mei going, Dev waitlisted first. Sundown (host) blocks Arjun.
    const { data: before } = await dev.rpc('get_event_social', { p_event_id: EV.kallang });
    const { error: bErr } = await sundown.from('blocks').insert({ blocker_id: ID.sundown, blocked_id: ID.arjun });
    check('Host blocks a guest', !bErr, errMsg(bErr));
    const { data: hostRsvps } = await sundown.from('rsvps').select('user_id').eq('event_id', EV.kallang).eq('user_id', ID.arjun);
    check("…the guest's RSVP on the host's event is removed", !hostRsvps?.length, JSON.stringify(hostRsvps));
    const { data: after } = await dev.rpc('get_event_social', { p_event_id: EV.kallang });
    check('…and the freed spot goes to the waitlist (Dev promoted)',
      before?.my_waitlist_rank === 1 && after?.my_status === 'yes' && after?.my_waitlist_rank === 0, JSON.stringify({ before, after }));
    const { data: fol } = await arjun.from('follows').select('id').eq('follower_id', ID.arjun).eq('target_id', ID.sundown);
    check('…follows between them are removed', !fol?.length);
    const { data: seen } = await arjun.from('events').select('id').eq('id', EV.fiveK);
    check("Blocked person can't see the blocker's (public) events", !seen?.length);
    const { data: prof } = await arjun.rpc('get_profile', { p_user: ID.sundown });
    check("…or the blocker's profile", prof === null, JSON.stringify(prof));
    const { data: mine } = await sundown.rpc('get_profile', { p_user: ID.arjun });
    check('Blocker sees a "blocked" profile (to unblock)', mine?.blocked_by_me === true);
    const { error: refollow } = await arjun.rpc('follow_user', { p_target: ID.sundown });
    check("Can't follow across a block", !!refollow, errMsg(refollow));
    const { error: reinvite } = await sundown.from('event_invites').insert({ event_id: EV.fiveK, invitee_id: ID.arjun, invited_by: ID.sundown });
    check("Can't invite across a block", !!reinvite, errMsg(reinvite));
    const { error: rsvpErr } = await arjun.rpc('set_rsvp', { p_event_id: EV.fiveK, p_status: 'no' });
    check("Can't RSVP to the blocker's events", /not found/i.test(errMsg(rsvpErr)), errMsg(rsvpErr));
    const { data: plist } = await rachel.rpc('get_event_participants', { p_event_id: EV.fiveK });
    check('Other guests still work normally', Array.isArray(plist) && plist.length > 0);
    const { data: probe } = await mei.rpc('is_blocked_between', { a: ID.sundown, b: ID.arjun });
    check("Nobody else can probe who blocked whom", probe === false, JSON.stringify(probe));
    const { data: theirBlocks } = await mei.from('blocks').select('blocker_id');
    check("Block lists are private", !theirBlocks?.length);
    const { error: forgeBlock } = await mei.from('blocks').insert({ blocker_id: ID.rachel, blocked_id: ID.dev });
    check("Can't block on someone else's behalf", !!forgeBlock, errMsg(forgeBlock));

    await sundown.from('blocks').delete().eq('blocker_id', ID.sundown).eq('blocked_id', ID.arjun);
    const { data: seenAgain } = await arjun.from('events').select('id').eq('id', EV.fiveK);
    check('Unblock: events visible again', seenAgain?.length === 1);

    // Reports
    const { error: r1 } = await rachel.from('reports').insert({ reporter_id: ID.rachel, target_user_id: ID.dev, reason: 'spam', details: 'test' });
    check('Report a person', !r1, errMsg(r1));
    const { error: r2 } = await rachel.from('reports').insert({ reporter_id: ID.rachel, target_event_id: EV.hike, reason: 'safety' });
    check('Report an event', !r2, errMsg(r2));
    const { data: readBack } = await rachel.from('reports').select('id');
    check("Reports can't be read back by users (review happens in the dashboard)", !readBack?.length);
    const { error: badReason } = await rachel.from('reports').insert({ reporter_id: ID.rachel, target_user_id: ID.dev, reason: 'nope' });
    check('Only known reasons are accepted', !!badReason, errMsg(badReason));
    const { error: forgeReport } = await rachel.from('reports').insert({ reporter_id: ID.dev, target_user_id: ID.mei, reason: 'spam' });
    check("Can't report in someone else's name", !!forgeReport, errMsg(forgeReport));
    for (let i = 0; i < 18; i++) await rachel.from('reports').insert({ reporter_id: ID.rachel, target_user_id: ID.dev, reason: 'other' });
    const { error: limit } = await rachel.from('reports').insert({ reporter_id: ID.rachel, target_user_id: ID.dev, reason: 'other' });
    check('At most 20 reports a day per person', /tomorrow/i.test(errMsg(limit)), errMsg(limit));
  }

  // ── Storage ──────────────────────────────────────────────────────────
  section = 'Storage';
  {
    const own = `${ID.rachel}/avatar.jpg`;
    const { error: up } = await rachel.storage.from('avatars').upload(own, JPEG, { contentType: 'image/jpeg', upsert: true });
    check('Rachel uploads her own avatar', !up, errMsg(up));
    const { error: up2 } = await rachel.storage.from('avatars').upload(own, JPEG, { contentType: 'image/jpeg', upsert: true });
    check('…and can replace it (upsert)', !up2, errMsg(up2));
    const { error: other } = await rachel.storage.from('avatars').upload(`${ID.dev}/avatar.jpg`, JPEG, { contentType: 'image/jpeg', upsert: true });
    check("Rachel can't upload into Dev's folder", !!other, errMsg(other));
    const { error: png } = await rachel.storage.from('avatars').upload(`${ID.rachel}/x.png`, JPEG, { contentType: 'image/png' });
    check('Non-JPEG uploads are rejected', !!png, errMsg(png));
    const { data: list } = await dev.storage.from('avatars').list(ID.rachel);
    check("Dev can't list Rachel's files", !list?.length);
    const pub = rachel.storage.from('avatars').getPublicUrl(own).data.publicUrl;
    const res = await fetch(pub);
    check('Avatar loads by public link (how the app shows it)', res.status === 200, String(res.status));
    await rachel.storage.from('avatars').remove([own]);
  }

  // ── Full-branch review fixes (2026-12-04) ───────────────────────────
  section = 'Review fixes';
  {
    // An org can't turn a follower into a "friend" by following back.
    await rachel.rpc('follow_user', { p_target: ID.kopi });
    const { data: kopiBack, error: kopiErr } = await kopi.rpc('follow_user', { p_target: ID.rachel });
    const { data: rel } = await rachel.rpc('get_profile', { p_user: ID.kopi });
    check("An org following a person back doesn't make them friends", !kopiErr && kopiBack === 'requested' && rel?.relation === 'following',
      errMsg(kopiErr) || JSON.stringify({ kopiBack, rel: rel?.relation }));
    await kopi.rpc('unfollow_user', { p_target: ID.rachel });

    // Events attended on a private profile counts only what the viewer is shown.
    await mei.from('users').update({ is_private: true }).eq('id', ID.mei);
    const { data: meiByHall } = await hall.rpc('get_profile', { p_user: ID.mei });
    const { data: hallSees } = await hall.rpc('get_profile_events', { p_user: ID.mei, p_when: 'past', p_limit: 100 });
    check("A private profile's Events attended counts only events you share", meiByHall?.attended_count === (hallSees ?? []).length,
      JSON.stringify({ count: meiByHall?.attended_count, shown: (hallSees ?? []).length }));
    // …and a hidden post isn't counted for others.
    const { data: meiPast } = await mei.rpc('get_profile_events', { p_user: ID.mei, p_when: 'past', p_limit: 100 });
    const hideOne = (meiPast ?? []).find((e) => (hallSees ?? []).some((x) => x.id === e.id)) ?? (meiPast ?? [])[0];
    await mei.from('users').update({ is_private: false }).eq('id', ID.mei);
    const { data: before } = await hall.rpc('get_profile', { p_user: ID.mei });
    if (hideOne) await mei.rpc('save_memory', { p_event: hideOne.id, p_hidden: true, p_photos: null });
    const { data: after } = await hall.rpc('get_profile', { p_user: ID.mei });
    const { data: own } = await mei.rpc('get_profile', { p_user: ID.mei });
    check('A hidden post leaves the Events attended others see (not your own)', !!hideOne
      && after?.attended_count === before?.attended_count - 1 && own?.attended_count >= before?.attended_count,
      JSON.stringify({ before: before?.attended_count, after: after?.attended_count, own: own?.attended_count }));
    if (hideOne) await mei.rpc('save_memory', { p_event: hideOne.id, p_hidden: false, p_photos: null });
  }

  // ── Review fixes 2 (2026-12-14) ─────────────────────────────────────
  section = 'Review fixes 2';
  {
    const day = 86400e3;
    // A guest who blocks the host: the host still sees (and can review) their photos.
    const { data: evId } = await hall.rpc('save_event', {
      p_event: { approve_guests: false, title: 'Block test', status: 'published', visibility: 'public', location: 'Somewhere',
        date_time: new Date(Date.now() + 3 * day).toISOString() },
      p_questions: [],
    });
    await arjun.rpc('set_rsvp', { p_event_id: evId, p_status: 'yes' });
    const url = `${URL}/storage/v1/object/public/event-media/${ID.arjun}/block-test.jpg`;
    const { error: upErr } = await arjun.from('media').insert({ event_id: evId, uploader_id: ID.arjun, type: 'photo', url });
    await arjun.from('blocks').insert({ blocker_id: ID.arjun, blocked_id: ID.hall });
    const { data: hostSees } = await hall.from('media').select('id').eq('event_id', evId);
    const { data: feed } = await hall.rpc('get_home_feed', {});
    check('A guest who blocks the host: the host still sees their photos to review', !upErr && hostSees?.length === 1
      && (feed ?? []).some((f) => f.verb === 'photos' && f.event_id === evId), errMsg(upErr) || JSON.stringify(hostSees));
    const { data: hostDel } = await hall.from('media').delete().eq('event_id', evId).select('id');
    check('…and can remove them', hostDel?.length === 1);
    await arjun.from('blocks').delete().eq('blocker_id', ID.arjun).eq('blocked_id', ID.hall);
    await hall.from('events').delete().eq('id', evId);

    // Friend requests: cancelling doesn't give a request back (50 a day, sent ever).
    let sent = 0, capErr = null;
    for (let i = 0; i < 55; i++) {
      const { error } = await sundown.rpc('follow_user', { p_target: ID.arjun });
      if (error) { capErr = error; break; }
      sent++;
      await sundown.rpc('unfollow_user', { p_target: ID.arjun });
    }
    check('Request → cancel → request still hits the 50-a-day cap', !!capErr && sent <= 50, `${sent} sent ${errMsg(capErr)}`);

    // Orgs to follow: never one you follow, filtered on the server.
    const { data: sugg, error: suggErr } = await rachel.rpc('get_suggested_orgs', { p_limit: 50 });
    const { data: mine } = await rachel.from('follows').select('target_id').eq('follower_id', ID.rachel);
    const followed = new Set((mine ?? []).map((r) => r.target_id));
    check("Orgs to follow leaves out orgs you follow", !suggErr && (sugg ?? []).every((o) => o.account_type === 'org' && !followed.has(o.id)),
      errMsg(suggErr));
  }

  // ── Updates + 20-photo posts (2026-12-14) ───────────────────────────
  section = 'Updates & 20-photo posts';
  {
    const day = 86400e3;
    const { data: evId } = await hall.rpc('save_event', {
      p_event: { approve_guests: false, title: 'Updates test', status: 'published', visibility: 'public', location: 'Somewhere',
        date_time: new Date(Date.now() + 4 * day).toISOString() },
      p_questions: [],
    });
    await dev.rpc('set_rsvp', { p_event_id: evId, p_status: 'yes' });
    const { error: longErr } = await hall.from('announcements').insert({ event_id: evId, posted_by: ID.hall, content: 'x'.repeat(1001) });
    check('An update over 1000 characters is refused by the database', !!longErr, errMsg(longErr));
    const { data: ann, error: postErr } = await hall.from('announcements').insert({ event_id: evId, posted_by: ID.hall, content: 'Room changed' }).select('id').single();
    const { data: devN } = await dev.from('notifications').select('id, type').eq('related_event_id', evId);
    const { data: rachelN } = await rachel.from('notifications').select('id').eq('related_event_id', evId);
    check('Guests going get a notification for a host update (others don\'t)', !postErr && devN?.length === 1 && devN[0].type === 'announcement' && rachelN?.length === 0,
      errMsg(postErr) || JSON.stringify({ devN, rachelN }));
    const { error: forgeErr } = await hall.from('announcements').update({ posted_by: ID.dev }).eq('id', ann?.id);
    check("A host can't change who an update says posted it", !!forgeErr, errMsg(forgeErr));
    const { error: rewriteErr } = await dev.from('notifications').update({ type: 'other' }).eq('related_event_id', evId);
    const { error: readErr } = await dev.from('notifications').update({ read: true }).eq('related_event_id', evId);
    check('People can mark notifications read but not rewrite them', !!rewriteErr && !readErr, errMsg(rewriteErr) + ' ' + errMsg(readErr));
    await hall.from('announcements').delete().eq('id', ann?.id);
    const { data: devN2 } = await dev.from('notifications').select('id').eq('related_event_id', evId);
    check('Deleting the update removes its notifications', devN2?.length === 0, JSON.stringify(devN2));
    const rows = Array.from({ length: 51 }, (_, i) => ({ event_id: evId, posted_by: ID.hall, content: `Update ${i}` }));
    let capErr = null, posted = 0;
    for (const row of rows) {
      const { error } = await hall.from('announcements').insert(row);
      if (error) { capErr = error; break; }
      posted++;
    }
    check('At most 50 updates per event', posted === 50 && !!capErr, `${posted} ${errMsg(capErr)}`);
    await hall.from('events').delete().eq('id', evId);

    // A post shows at most 20 photos; your own photos come first.
    const { data: mem } = await dev.rpc('get_memory', { p_event: EV.past });
    const urls = (mem?.choices ?? []).map((c) => c.url);
    const order = (mem?.choices ?? []).map((c) => (c.source === 'cover' ? 'C' : c.mine ? 'M' : 'O')).join('');
    check('Edit memory lists the cover, then your own photos, then others\'', /^C?M*O*$/.test(order), order);
    if (urls.length > 20) {
      const { error: tooMany } = await dev.rpc('save_memory', { p_event: EV.past, p_hidden: false, p_photos: urls.slice(0, 21) });
      check('A post can show at most 20 photos', !!tooMany, errMsg(tooMany));
    }
    const { data: devPast } = await dev.rpc('get_profile_events', { p_user: ID.dev, p_when: 'past', p_limit: 100 });
    const post = (devPast ?? []).find((e) => e.id === EV.past);
    check("A post never edited shows at most 20 photos", !!post && (post.album?.length ?? 0) + (post.cover_image ? 1 : 0) <= 20,
      JSON.stringify({ album: post?.album?.length, cover: !!post?.cover_image }));
  }

  // ── Host approval (2026-12-14) ──────────────────────────────────────
  section = 'Host approval';
  {
    const day = 86400e3;
    const { data: evId } = await hall.rpc('save_event', {
      p_event: { title: 'Approval test', status: 'published', visibility: 'public', location: 'Somewhere',
        date_time: new Date(Date.now() + 5 * day).toISOString(), capacity: '1' },
      p_questions: [],
    });
    const { data: ev } = await hall.from('events').select('approve_guests').eq('id', evId).single();
    check('New events approve each guest by default', ev?.approve_guests === true, JSON.stringify(ev));
    const { data: soc } = await dev.rpc('get_event_social', { p_event_id: evId });
    const { data: ask } = await dev.rpc('set_rsvp', { p_event_id: evId, p_status: 'yes' });
    const { data: devSoc } = await dev.rpc('get_event_social', { p_event_id: evId });
    check('"Ask to join" makes a request, not a spot', soc?.needs_approval === true && ask?.status === 'requested'
      && devSoc?.going_count === 0, JSON.stringify({ ask, going: devSoc?.going_count }));
    const { data: hostN } = await hall.from('notifications').select('type, read').eq('related_event_id', evId);
    check('The host is told someone asked', hostN?.some((n) => n.type === 'join_requests' && !n.read), JSON.stringify(hostN));
    const { error: notHost } = await rachel.rpc('respond_to_join_request', { p_event: evId, p_user: ID.dev, p_accept: true });
    check('Only the host can answer requests', !!notHost, errMsg(notHost));
    const { error: forced } = await rachel.rpc('set_rsvp', { p_event_id: evId, p_status: 'requested' });
    check("Guests can't set request states themselves", !!forced, errMsg(forced));

    await rachel.rpc('set_rsvp', { p_event_id: evId, p_status: 'yes' });
    await arjun.rpc('set_rsvp', { p_event_id: evId, p_status: 'yes' });
    const { error: accErr } = await hall.rpc('respond_to_join_request', { p_event: evId, p_user: ID.dev, p_accept: true });
    const { data: devAfter } = await dev.rpc('get_event_social', { p_event_id: evId });
    const { data: devN } = await dev.from('notifications').select('type').eq('related_event_id', evId);
    check('Accepting lets them in, and tells them', !accErr && devAfter?.my_status === 'yes' && devAfter?.my_waitlist_rank === 0
      && devN?.some((n) => n.type === 'request_accepted'), errMsg(accErr) || JSON.stringify({ devAfter, devN }));
    await hall.rpc('respond_to_join_request', { p_event: evId, p_user: ID.rachel, p_accept: true });
    const { data: rachelSoc } = await rachel.rpc('get_event_social', { p_event_id: evId });
    check('Accepting when full puts them on the waitlist', rachelSoc?.my_status === 'yes' && rachelSoc?.my_waitlist_rank === 1,
      JSON.stringify(rachelSoc));

    const { error: decErr } = await hall.rpc('respond_to_join_request', { p_event: evId, p_user: ID.arjun, p_accept: false });
    const { error: again } = await arjun.rpc('set_rsvp', { p_event_id: evId, p_status: 'yes' });
    const { data: arjunN } = await arjun.from('notifications').select('type').eq('related_event_id', evId);
    check("Declined: they're told, and can't ask again", !decErr && !!again && arjunN?.some((n) => n.type === 'request_declined'),
      errMsg(decErr) || errMsg(again));
    const { data: hostN2 } = await hall.from('notifications').select('type, read').eq('related_event_id', evId).eq('type', 'join_requests');
    check("The host's request notification is read once none are waiting", hostN2?.every((n) => n.read), JSON.stringify(hostN2));

    // Invited by the host: already in. Turning approval off lets everyone waiting in.
    await hall.from('event_invites').insert({ event_id: evId, invitee_id: ID.mei, invited_by: ID.hall });
    const { data: meiSoc } = await mei.rpc('get_event_social', { p_event_id: evId });
    check('People the host invited skip approval', meiSoc?.needs_approval === false, JSON.stringify(meiSoc));
    // WhatsApp invite rules (2026-12-31): the host's link lets people straight in (Accept /
    // Decline); a guest's own link asks to join when the host approves guests.
    const { data: linkCode } = await hall.rpc('get_invite_code', { p_event: evId });
    const { data: hostLinkStatus } = await sundown.rpc('get_invite_status', { p_code: linkCode });
    const { error: linkErr } = await sundown.rpc('join_event_by_code', { code: linkCode });
    const { data: linkSoc } = await sundown.rpc('get_event_social', { p_event_id: evId });
    const { data: linkAsk } = await sundown.rpc('set_rsvp', { p_event_id: evId, p_status: 'yes' });
    check("The host's invite link lets people straight in (Accept / Decline)", !linkErr && hostLinkStatus?.action === 'accept'
      && linkSoc?.needs_approval === false && linkAsk?.status === 'yes',
      errMsg(linkErr) || JSON.stringify({ hostLinkStatus, linkSoc, linkAsk }));
    await sundown.rpc('set_rsvp', { p_event_id: evId, p_status: null });

    // A guest's own link (Dev is going): a different code, and the host still approves.
    const { data: devLink } = await dev.rpc('get_invite_code', { p_event: evId });
    const { data: devLinkAgain } = await dev.rpc('get_invite_code', { p_event: evId });
    check('Guests get their own invite link (the same one each time)', !!devLink && devLink !== linkCode && devLink === devLinkAgain,
      JSON.stringify({ devLink, devLinkAgain }));
    const { data: guestPreview } = await anon.rpc('get_invite_preview', { code: devLink });
    const { data: hostPreview } = await anon.rpc('get_invite_preview', { code: linkCode });
    check("A guest's link says who shared it; the host's doesn't", guestPreview?.invited_by_name === 'Dev Kumar'
      && hostPreview?.title && hostPreview.invited_by_name === null, JSON.stringify({ guestPreview, hostPreview }));
    const { data: guestLinkStatus } = await kopi.rpc('get_invite_status', { p_code: devLink });
    await kopi.rpc('join_event_by_code', { code: devLink });
    const { data: kopiLinkSoc } = await kopi.rpc('get_event_social', { p_event_id: evId });
    const { data: kopiInvite } = await kopi.from('event_invites').select('invited_by').eq('event_id', evId).eq('invitee_id', ID.kopi);
    check("A guest's link to a public event that approves: Ask to join", guestLinkStatus?.action === 'ask'
      && kopiLinkSoc?.needs_approval === true && kopiInvite?.[0]?.invited_by === ID.dev,
      JSON.stringify({ guestLinkStatus, kopiLinkSoc, kopiInvite }));
    // The host's link afterwards upgrades it: straight in.
    await kopi.rpc('join_event_by_code', { code: linkCode });
    const { data: kopiUpgraded } = await kopi.rpc('get_event_social', { p_event_id: evId });
    check("Opening the host's link after a guest's lets you straight in", kopiUpgraded?.needs_approval === false, JSON.stringify(kopiUpgraded));

    // Private event (guests may invite, approval switched off): a guest's link still asks.
    const { data: privEv } = await hall.rpc('save_event', {
      p_event: { title: 'Private link test', status: 'published', visibility: 'private', location: 'Somewhere',
        date_time: new Date(Date.now() + 5 * day).toISOString(), allow_guest_invites: true, approve_guests: false },
      p_questions: [],
    });
    await hall.from('event_invites').insert({ event_id: privEv, invitee_id: ID.mei, invited_by: ID.hall });
    await mei.rpc('set_rsvp', { p_event_id: privEv, p_status: 'yes' });
    const { data: meiLink } = await mei.rpc('get_invite_code', { p_event: privEv });
    const { data: privStatus } = await arjun.rpc('get_invite_status', { p_code: meiLink });
    await arjun.rpc('join_event_by_code', { code: meiLink });
    const { data: arjunPriv } = await arjun.rpc('get_event_social', { p_event_id: privEv });
    const { data: arjunPrivAsk } = await arjun.rpc('set_rsvp', { p_event_id: privEv, p_status: 'yes' });
    check("Private event: a guest's link always asks to join (even with approval off)", !!meiLink && privStatus?.action === 'ask'
      && arjunPriv?.needs_approval === true && arjunPrivAsk?.status === 'requested',
      JSON.stringify({ meiLink: !!meiLink, privStatus, arjunPriv, arjunPrivAsk }));
    // A guest who leaves: their link stops working.
    await mei.rpc('set_rsvp', { p_event_id: privEv, p_status: 'no' });
    const { error: deadLink } = await dev.rpc('join_event_by_code', { code: meiLink });
    const { data: deadPreview } = await anon.rpc('get_invite_preview', { code: meiLink });
    check("A guest's link stops working once they can't invite", !!deadLink && !deadPreview, errMsg(deadLink) || JSON.stringify(deadPreview));
    await hall.from('events').delete().eq('id', privEv);
    await mei.rpc('join_event_by_code', { code: linkCode });
    const { data: meiSoc2 } = await mei.rpc('get_event_social', { p_event_id: evId });
    check('…but someone the host picked can open the link and still skip it', meiSoc2?.needs_approval === false, JSON.stringify(meiSoc2));
    const { data: ev2 } = await hall.rpc('save_event', {
      p_event: { title: 'Approval test 2', status: 'published', visibility: 'public', location: 'Somewhere',
        date_time: new Date(Date.now() + 5 * day).toISOString() },
      p_questions: [],
    });
    await kopi.rpc('set_rsvp', { p_event_id: ev2, p_status: 'yes' });
    const { data: full2 } = await hall.from('events').select(EVENT_COLS).eq('id', ev2).single();
    await hall.from('events').update({ approve_guests: false }).eq('id', ev2);
    const { data: kopiSoc } = await kopi.rpc('get_event_social', { p_event_id: ev2 });
    check('Turning approval off lets everyone waiting in', !!full2 && kopiSoc?.my_status === 'yes', JSON.stringify(kopiSoc));

    // Raising capacity moves the waitlist up even when the host approves each guest (they were
    // already let in), and whoever moves up is told "You're in!".
    await hall.from('events').update({ capacity: 2 }).eq('id', evId);
    const { data: rachelUp } = await rachel.rpc('get_event_social', { p_event_id: evId });
    check('Approval on: raising capacity moves the waitlist up too', rachelUp?.my_status === 'yes' && rachelUp?.my_waitlist_rank === 0, JSON.stringify(rachelUp));
    const { data: rachelTold } = await rachel.from('notifications').select('id').eq('type', 'request_accepted').eq('related_event_id', evId);
    check('…and whoever moves up is told "You\'re in!"', (rachelTold ?? []).length >= 1, JSON.stringify(rachelTold));
    const { error: notHostLetIn } = await dev.rpc('let_in_from_waitlist', { p_event: evId, p_user: ID.rachel });
    check('Only the host can let someone in from the waitlist', !!notHostLetIn, errMsg(notHostLetIn));

    // Approval off: raising capacity moves the waitlist up by itself.
    const { data: ev3 } = await hall.rpc('save_event', {
      p_event: { approve_guests: false, title: 'Capacity test', status: 'published', visibility: 'public', location: 'Somewhere',
        date_time: new Date(Date.now() + 5 * day).toISOString(), capacity: '1' },
      p_questions: [],
    });
    await kopi.rpc('set_rsvp', { p_event_id: ev3, p_status: 'yes' });
    await mei.rpc('set_rsvp', { p_event_id: ev3, p_status: 'yes' });
    await hall.from('events').update({ capacity: 2 }).eq('id', ev3);
    const { data: meiUp } = await mei.rpc('get_event_social', { p_event_id: ev3 });
    check('Approval off: raising capacity moves the waitlist up', meiUp?.my_status === 'yes' && meiUp?.my_waitlist_rank === 0, JSON.stringify(meiUp));


    // Reset invite link: a new code, the old link stops working. The host resets the event's
    // link; a guest resets only their own.
    const { data: beforeCode } = await hall.rpc('get_invite_code', { p_event: ev3 });
    const before = { invite_code: beforeCode };
    const { data: kopiCode } = await kopi.rpc('get_invite_code', { p_event: ev3 });
    const { data: arjunCode } = await arjun.rpc('get_invite_code', { p_event: ev3 });
    check('Going guests of a public event get the invite code; others don\'t', !!kopiCode && !arjunCode,
      JSON.stringify({ kopiCode: !!kopiCode, arjunCode }));
    const { data: kopiNew, error: kopiResetErr } = await kopi.rpc('reset_invite_code', { p_event: ev3 });
    const { error: kopiOld } = await dev.rpc('join_event_by_code', { code: kopiCode });
    const { error: arjunReset } = await arjun.rpc('reset_invite_code', { p_event: ev3 });
    const { data: hostStill } = await hall.rpc('get_invite_code', { p_event: ev3 });
    check("A guest resets only their own link", !kopiResetErr && !!kopiNew && kopiNew !== kopiCode && !!kopiOld
      && !!arjunReset && hostStill === beforeCode,
      [errMsg(kopiResetErr), errMsg(kopiOld), errMsg(arjunReset)].join(' | '));
    const { data: newCode, error: resetErr } = await hall.rpc('reset_invite_code', { p_event: ev3 });
    const { error: oldJoin } = await rachel.rpc('join_event_by_code', { code: before?.invite_code });
    const { error: newJoin } = await rachel.rpc('join_event_by_code', { code: newCode });
    check('Reset invite link: new code works, old one doesn\'t', !resetErr && !!newCode
      && newCode !== before?.invite_code && !!oldJoin && !newJoin,
      [errMsg(resetErr), errMsg(oldJoin), errMsg(newJoin)].join(' | '));

    // Remind: everyone invited who hasn't replied (Dev, and Rachel who joined by link);
    // repeat reminders replace the old one.
    await hall.from('event_invites').insert([
      { event_id: ev3, invitee_id: ID.dev, invited_by: ID.hall },
      { event_id: ev3, invitee_id: ID.arjun, invited_by: ID.hall },
    ]);
    await arjun.rpc('set_rsvp', { p_event_id: ev3, p_status: 'no' });
    const { error: notHostRemind } = await dev.rpc('remind_pending', { p_event: ev3 });
    const { data: reminded } = await hall.rpc('remind_pending', { p_event: ev3 });
    await hall.rpc('remind_pending', { p_event: ev3 });
    const { data: devRem } = await dev.from('notifications').select('id').eq('related_event_id', ev3).eq('type', 'reminder');
    const { data: arjunRem } = await arjun.from('notifications').select('id').eq('related_event_id', ev3).eq('type', 'reminder');
    check('Remind reaches only people who haven\'t replied, host only, one at a time', !!notHostRemind && reminded === 2
      && devRem?.length === 1 && !arjunRem?.length, JSON.stringify({ reminded, dev: devRem?.length, arjun: arjunRem?.length }));
    // One person at a time: only them, still one unread; not people who replied; host only.
    const { error: oneErr } = await hall.rpc('remind_guest', { p_event: ev3, p_user: ID.dev });
    const { data: devRem2 } = await dev.from('notifications').select('id').eq('related_event_id', ev3).eq('type', 'reminder');
    const { error: repliedErr } = await hall.rpc('remind_guest', { p_event: ev3, p_user: ID.arjun });
    const { error: guestErr } = await dev.rpc('remind_guest', { p_event: ev3, p_user: ID.rachel });
    check('Remind one person: just them, host only, not people who replied', !oneErr && devRem2?.length === 1
      && !!repliedErr && !!guestErr, errMsg(oneErr) || JSON.stringify({ dev: devRem2?.length }));

    // Invite friends → "Suggested": an org sees its followers.
    await rachel.rpc('follow_user', { p_target: ID.hall });
    const { data: hallFollowers, error: fErr } = await hall.from('follows')
      .select('users!follows_follower_id_fkey!inner(id)').eq('target_id', ID.hall).eq('status', 'accepted');
    check('An org can list its followers (Suggested in Invite friends)', !fErr && hallFollowers?.some((r) => r.users.id === ID.rachel),
      errMsg(fErr) || JSON.stringify(hallFollowers));
    // RSVP logic fixes (2027-01-01): a public event, approval off, limit 2, Kopi + Mei going.
    const { data: ev4 } = await hall.rpc('save_event', {
      p_event: { approve_guests: false, title: 'Limit test', status: 'published', visibility: 'public', location: 'Somewhere',
        date_time: new Date(Date.now() + 5 * day).toISOString(), capacity: '2' },
      p_questions: [],
    });
    await kopi.rpc('set_rsvp', { p_event_id: ev4, p_status: 'yes' });
    await mei.rpc('set_rsvp', { p_event_id: ev4, p_status: 'yes' });
    // Lowered limit: nobody moves up while it's at or over the limit.
    await hall.from('events').update({ capacity: 1 }).eq('id', ev4);
    await arjun.rpc('set_rsvp', { p_event_id: ev4, p_status: 'yes' });
    await kopi.rpc('set_rsvp', { p_event_id: ev4, p_status: 'no' });
    const { data: arjunWait } = await arjun.rpc('get_event_social', { p_event_id: ev4 });
    check('Lowered limit: someone leaving doesn\'t move the waitlist up while it\'s still full', arjunWait?.my_waitlist_rank === 1, JSON.stringify(arjunWait));
    // Removed, then let back in by the host (the waitlist if it's full).
    await hall.rpc('remove_guest', { p_event: ev4, p_user: ID.mei });
    const { error: meiBack } = await mei.rpc('set_rsvp', { p_event_id: ev4, p_status: 'yes' });
    const { error: notHostBack } = await dev.rpc('let_back_in', { p_event: ev4, p_user: ID.mei });
    const { error: backErr } = await hall.rpc('let_back_in', { p_event: ev4, p_user: ID.mei });
    const { data: meiAgain } = await mei.rpc('get_event_social', { p_event_id: ev4 });
    check('A removed guest can\'t rejoin by themselves; only the host can let them back in', !!meiBack && !!notHostBack && !backErr
      && meiAgain?.my_status === 'yes', errMsg(backErr) || JSON.stringify(meiAgain));
    // The host inviting by name clears a removal; a second removal + the host's own link doesn't.
    await hall.rpc('remove_guest', { p_event: ev4, p_user: ID.arjun });
    await hall.from('event_invites').insert({ event_id: ev4, invitee_id: ID.arjun, invited_by: ID.hall });
    const { data: arjunCleared } = await arjun.rpc('get_event_social', { p_event_id: ev4 });
    check('The host inviting someone by name clears their decline', arjunCleared?.my_status === null, JSON.stringify(arjunCleared));

    // Private event, started, no RSVP-by: the invite stays on Home until it ends; once it has
    // ended, someone who went can't leave.
    const { data: evLive } = await hall.rpc('save_event', {
      p_event: { title: 'Live private test', status: 'published', visibility: 'private', location: 'Somewhere',
        date_time: new Date(Date.now() + 2 * day).toISOString() },
      p_questions: [],
    });
    await hall.from('event_invites').insert([{ event_id: evLive, invitee_id: ID.dev, invited_by: ID.hall },
      { event_id: evLive, invitee_id: ID.kopi, invited_by: ID.hall }]);
    await kopi.rpc('set_rsvp', { p_event_id: evLive, p_status: 'yes' });
    await hall.from('events').update({ date_time: new Date(Date.now() - 3600e3).toISOString(),
      ends_at: new Date(Date.now() + 3 * 3600e3).toISOString() }).eq('id', evLive);
    const { data: devInvites } = await dev.rpc('get_my_invites');
    check('A started private event\'s invite stays on Home while replies are open', (devInvites ?? []).some((i) => i.event_id === evLive),
      JSON.stringify((devInvites ?? []).map((i) => i.title)));
    await hall.from('events').update({ ends_at: new Date(Date.now() - 60e3).toISOString() }).eq('id', evLive);
    const { error: leaveEnded } = await kopi.rpc('set_rsvp', { p_event_id: evLive, p_status: 'no' });
    const { data: kopiWent } = await kopi.rpc('get_event_social', { p_event_id: evLive });
    const { data: devInvites2 } = await dev.rpc('get_my_invites');
    check('Once it has ended, someone who went can\'t leave (and the invite leaves Home)', !!leaveEnded && kopiWent?.my_status === 'yes'
      && !(devInvites2 ?? []).some((i) => i.event_id === evLive), errMsg(leaveEnded) || JSON.stringify(kopiWent));
    // Add someone to an event that's over. Kopi went; Dev follows Kopi; Mei is a stranger to Kopi.
    const { error: privOff } = await kopi.rpc('add_to_past_event', { p_event: evLive, p_people: [ID.dev] });
    check('A guest can\'t add people to a private event unless the host lets guests invite', !!privOff, errMsg(privOff));
    await hall.from('events').update({ allow_guest_invites: true }).eq('id', evLive);
    const { error: notGoer } = await arjun.rpc('add_to_past_event', { p_event: evLive, p_people: [ID.rachel] });
    const { data: addedN, error: addErr } = await kopi.rpc('add_to_past_event', { p_event: evLive, p_people: [ID.dev, ID.mei] });
    const { data: devAsked } = await dev.rpc('get_past_invite', { p_event: evLive });
    const { data: meiAsked } = await mei.rpc('get_past_invite', { p_event: evLive });
    const { data: againN } = await kopi.rpc('add_to_past_event', { p_event: evLive, p_people: [ID.dev] });
    check('After an event, someone who went can add people they know (not strangers, no repeats); others can\'t', !!notGoer && !addErr
      && addedN === 1 && !!devAsked?.added_by && !meiAsked && againN === 0, errMsg(addErr) || JSON.stringify({ addedN, devAsked, meiAsked, againN }));
    await dev.rpc('answer_past_event', { p_event: evLive, p_went: true });
    const { data: devWent } = await dev.rpc('get_event_social', { p_event_id: evLive });
    const { data: devAskedAfter } = await dev.rpc('get_past_invite', { p_event: evLive });
    check('…and once they say they went, it\'s an event they went to', devWent?.my_status === 'yes' && !devAskedAfter, JSON.stringify(devWent));
    const { error: tooEarly } = await hall.rpc('add_to_past_event', { p_event: ev4, p_people: [ID.dev] });
    check('Nobody can be added that way before the event is over', !!tooEarly, errMsg(tooEarly));
    await hall.from('events').delete().eq('id', evLive);
    await hall.from('events').delete().in('id', [evId, ev2, ev3, ev4]);
  }

  // ── Explore: categories, own tags, cost, For you (2026-12-15) ─────────
  section = 'Explore';
  {
    const day = 86400e3;
    // Earlier sections end the seeded Rachel–Dev friendship (a block): make them friends again.
    await rachel.rpc('follow_user', { p_target: ID.dev });
    await dev.rpc('follow_user', { p_target: ID.rachel });
    const base = { status: 'published', visibility: 'public', location: 'Hall lounge', approve_guests: false,
      date_time: new Date(Date.now() + 3 * day).toISOString() };
    const { data: evId, error: saveErr } = await hall.rpc('save_event', {
      p_event: { ...base, title: 'Open mic night', categories: ['music', 'social'], tags: ['open mic'], cost: '0' },
      p_questions: [],
    });
    const { data: ev } = await rachel.from('events').select('categories, tags, cost').eq('id', evId).single();
    check('Categories, own tags and cost save and read back', !saveErr && ev?.categories?.join() === 'music,social'
      && ev?.tags?.join() === 'open mic' && Number(ev?.cost) === 0, errMsg(saveErr) || JSON.stringify(ev));

    const bad = async (extra) => (await hall.rpc('save_event', { p_event: { ...base, title: 'Bad', ...extra }, p_questions: [] })).error;
    check('Unknown categories are refused', !!(await bad({ categories: ['nightlife'] })));
    check('More than 3 categories are refused', !!(await bad({ categories: ['music', 'social', 'food', 'games'] })));
    check('Tags must be lowercase words (≤ 24 characters)', !!(await bad({ tags: ['Hello!'] })) && !!(await bad({ tags: ['x'.repeat(25)] })));
    check('More than 3 own tags are refused', !!(await bad({ tags: ['a', 'b', 'c', 'd'] })));
    check('A negative cost is refused', !!(await bad({ cost: '-1' })));

    // An older app version (no categories/tags/cost sent) keeps them.
    await hall.rpc('save_event', { p_event: { ...base, id: evId, title: 'Open mic night!' }, p_questions: [] });
    const { data: kept } = await hall.from('events').select('categories, tags, cost').eq('id', evId).single();
    check('Saving without the new fields keeps them', kept?.categories?.length === 2 && kept?.tags?.length === 1 && Number(kept?.cost) === 0,
      JSON.stringify(kept));

    const { data: popular } = await rachel.rpc('get_popular_tags', { p_prefix: 'open' });
    check('Existing tags are suggested while typing', popular?.some((t) => t.tag === 'open mic'), JSON.stringify(popular));

    const ids = (rows) => (rows ?? []).map((r) => r.id);
    const { data: music } = await dev.rpc('get_explore_events', { p_categories: ['music'] });
    const { data: free } = await dev.rpc('get_explore_events', { p_free: true });
    const { data: tagged } = await dev.rpc('get_explore_events', { p_tag: 'open mic' });
    const { data: food } = await dev.rpc('get_explore_events', { p_categories: ['food'] });
    check('Explore filters: category, Free and tag', ids(music).includes(evId) && ids(free).includes(evId) && ids(tagged).includes(evId)
      && !ids(food).includes(evId), JSON.stringify({ music: ids(music).length, free: ids(free).length, tagged: ids(tagged).length }));

    // Rachel (Dev's friend) goes → For you for Dev says so; not for Rachel (she's answered).
    await rachel.rpc('set_rsvp', { p_event_id: evId, p_status: 'yes' });
    const { data: devForYou } = await dev.rpc('get_explore_events', { p_order: 'score' });
    const mine = devForYou?.find((r) => r.id === evId);
    check('For you: a friend going is the reason, with their face', mine?.friends_count === 1 && mine?.friends?.[0]?.id === ID.rachel,
      JSON.stringify(mine));
    const { data: rachelForYou } = await rachel.rpc('get_explore_events', { p_order: 'score' });
    check("For you skips events you've already answered", !ids(rachelForYou).includes(evId));
    const { data: hallForYou } = await hall.rpc('get_explore_events', { p_order: 'score' });
    check('For you skips your own events', !ids(hallForYou).includes(evId));
    const { data: meiSees } = await mei.rpc('get_explore_events', { p_categories: ['music'] });
    const meiRow = meiSees?.find((r) => r.id === evId);
    check("Friends' faces only come from people you follow", meiRow && meiRow.friends_count === 0 && meiRow.going_count === 1,
      JSON.stringify(meiRow));

    const { data: privId } = await hall.rpc('save_event', {
      p_event: { ...base, title: 'Private jam', visibility: 'private', categories: ['music'] }, p_questions: [],
    });
    const { data: devMusic } = await dev.rpc('get_explore_events', { p_categories: ['music'] });
    check('Private events never show in Explore', !ids(devMusic).includes(privId));

    const { data: anonRows, error: anonErr } = await createClient(URL, KEY).rpc('get_explore_events', {});
    check('Explore needs a signed-in account', !!anonErr || !anonRows, errMsg(anonErr));

    // Orgs to follow: Rachel (Dev's friend) follows Hall → "1 friend follows", and what Hall hosts.
    const { data: orgs } = await dev.rpc('get_suggested_orgs', { p_limit: 8 });
    const hallRow = orgs?.find((o) => o.id === ID.hall);
    check('Orgs to follow say how many friends follow and what they host', Number(hallRow?.friends_follow) >= 1
      && hallRow?.top_category === 'music', JSON.stringify(hallRow));

    // For you skips events you've been invited to (they're on Home already).
    const { data: before } = await dev.rpc('get_explore_events', { p_order: 'score' });
    await hall.from('event_invites').insert({ event_id: evId, invitee_id: ID.dev, invited_by: ID.hall });
    const { data: after } = await dev.rpc('get_explore_events', { p_order: 'score' });
    check("For you skips events you're already invited to", ids(before).includes(evId) && !ids(after).includes(evId));
    const { data: devList } = await dev.rpc('get_explore_events', { p_categories: ['music'] });
    const { data: meiList } = await mei.rpc('get_explore_events', { p_categories: ['music'] });
    check('Explore tags it "Invited" for the person invited, and only them', devList?.find((r) => r.id === evId)?.invited === true
      && meiList?.find((r) => r.id === evId)?.invited === false);

    await hall.from('events').delete().in('id', [evId, privId]);
  }

  // ── How to pay (2026-12-15) ─────────────────────────────────────────
  section = 'How to pay';
  {
    const day = 86400e3;
    const base = { status: 'published', visibility: 'public', location: 'Hall lounge',
      date_time: new Date(Date.now() + 4 * day).toISOString() };
    const { data: evId, error: saveErr } = await hall.rpc('save_event', {
      p_event: { ...base, title: 'Paid jam', cost: '5', payment: { details: 'PayNow 9123 4567, your name as ref', qr_path: '' } },
      p_questions: [],
    });
    const { data: hostSees } = await hall.from('event_payments').select('details').eq('event_id', evId);
    check('The host saves how to pay', !saveErr && hostSees?.[0]?.details?.startsWith('PayNow'), errMsg(saveErr) || JSON.stringify(hostSees));
    const { data: pub } = await rachel.from('events').select('cost').eq('id', evId).single();
    check('Everyone sees the amount', Number(pub?.cost) === 5, JSON.stringify(pub));

    await dev.rpc('set_rsvp', { p_event_id: evId, p_status: 'yes' }); // approval on → a request
    const { data: asking } = await dev.from('event_payments').select('details').eq('event_id', evId);
    check("Someone still asking to join can't see how to pay", asking?.length === 0, JSON.stringify(asking));
    const { data: outsider } = await rachel.from('event_payments').select('details').eq('event_id', evId);
    check("Someone not going can't see how to pay", outsider?.length === 0);
    await hall.rpc('respond_to_join_request', { p_event: evId, p_user: ID.dev, p_accept: true });
    const { data: going } = await dev.from('event_payments').select('details').eq('event_id', evId);
    check('Once confirmed going, they see how to pay', going?.length === 1, JSON.stringify(going));
    const { error: forge } = await rachel.from('event_payments').upsert({ event_id: evId, details: 'Pay me instead' });
    check("Only the host can set how to pay", !!forge, errMsg(forge));

    const { error: notGoingPaid } = await rachel.rpc('mark_paid', { p_event: evId, p_paid: true });
    const { error: paidErr } = await dev.rpc('mark_paid', { p_event: evId, p_paid: true });
    const { data: hostRow } = await hall.from('rsvps').select('paid_at').eq('event_id', evId).eq('user_id', ID.dev).single();
    check('"I\'ve paid": guests going can tick it, the host sees it', !paidErr && !!hostRow?.paid_at && !!notGoingPaid,
      errMsg(paidErr) || JSON.stringify(hostRow));
    const { error: guestSets } = await dev.rpc('set_guest_paid', { p_event: evId, p_user: ID.dev, p_paid: false });
    const { error: hostUndo } = await hall.rpc('set_guest_paid', { p_event: evId, p_user: ID.dev, p_paid: false });
    const { data: undone } = await hall.from('rsvps').select('paid_at').eq('event_id', evId).eq('user_id', ID.dev).single();
    check('Only the host can change someone else\'s paid tick', !!guestSets && !hostUndo && undone?.paid_at === null,
      errMsg(hostUndo) || JSON.stringify(undone));

    // QR code: private bucket; the host's own folder; readable by confirmed guests only.
    const qr = `${ID.hall}/${evId}-test.jpg`;
    const { error: upErr } = await hall.storage.from('event-payments').upload(qr, JPEG, { contentType: 'image/jpeg', upsert: true });
    const { error: qrSave } = await hall.rpc('save_event', {
      p_event: { ...base, id: evId, title: 'Paid jam', cost: '5', payment: { details: 'PayNow 9123 4567', qr_path: qr } }, p_questions: [],
    });
    const { data: devUrl } = await dev.storage.from('event-payments').createSignedUrl(qr, 60);
    const { data: rachelUrl } = await rachel.storage.from('event-payments').createSignedUrl(qr, 60);
    const { data: publicUrl } = hall.storage.from('event-payments').getPublicUrl(qr);
    const publicRes = await fetch(publicUrl.publicUrl);
    check('The QR code opens for confirmed guests only (not by public link)', !upErr && !qrSave && !!devUrl?.signedUrl
      && !rachelUrl?.signedUrl && !publicRes.ok, errMsg(upErr) || errMsg(qrSave) || JSON.stringify({ dev: !!devUrl, rachel: !!rachelUrl, pub: publicRes.status }));
    const { error: sneakyUp } = await rachel.storage.from('event-payments').upload(`${ID.hall}/${evId}-x.jpg`, JPEG, { contentType: 'image/jpeg' });
    const { error: sneakyPath } = await hall.rpc('save_event', {
      p_event: { ...base, id: evId, title: 'Paid jam', payment: { details: 'x', qr_path: `${ID.rachel}/a.jpg` } }, p_questions: [],
    });
    check("Nobody can put a QR code in someone else's folder or point at one", !!sneakyUp && !!sneakyPath,
      errMsg(sneakyUp) + ' / ' + errMsg(sneakyPath));

    // Free filter: asking for payment (even without an amount) isn't Free.
    const { data: noAmount } = await hall.rpc('save_event', {
      p_event: { ...base, title: 'Pay what you can', payment: { details: 'PayNow any amount', qr_path: '' } }, p_questions: [],
    });
    const { data: freeList } = await dev.rpc('get_explore_events', { p_free: true });
    const freeIds = (freeList ?? []).map((r) => r.id);
    check('The Free filter leaves out events that ask for payment', !freeIds.includes(evId) && !freeIds.includes(noAmount));

    await hall.storage.from('event-payments').remove([qr]);
    await hall.from('events').delete().in('id', [evId, noAmount]);
  }

  // ── Private event photos (2026-12-16) ───────────────────────────────
  section = 'Private photos';
  {
    const day = 86400e3;
    const anonC = createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const signs = async (who, path) => !!(await who.storage.from('event-media').createSignedUrl(path, 60)).data?.signedUrl;
    const publicUrl = (path) => `${URL}/storage/v1/object/public/event-media/${path}`;

    // Album photo on a PRIVATE event: host + guests can open it; nobody else.
    const { data: evId } = await hall.rpc('save_event', {
      p_event: { title: 'Private photo test', status: 'published', visibility: 'private', location: 'Hall',
        date_time: new Date(Date.now() + 2 * day).toISOString(), approve_guests: false },
      p_questions: [],
    });
    await hall.from('event_invites').insert({ event_id: evId, invitee_id: ID.dev, invited_by: ID.hall });
    await dev.rpc('set_rsvp', { p_event_id: evId, p_status: 'yes' });
    const path = `${ID.dev}/${evId}-private-0.m.jpg`;
    const thumb = `${ID.dev}/${evId}-private-0.t.jpg`;
    const { error: upErr } = await dev.storage.from('event-media').upload(path, JPEG, { contentType: 'image/jpeg' });
    const { error: upThumb } = await dev.storage.from('event-media').upload(thumb, JPEG, { contentType: 'image/jpeg' });
    const { error: rowErr } = await dev.from('media').insert({ event_id: evId, uploader_id: ID.dev, type: 'photo', url: publicUrl(path) });
    check('Guests still upload album photos (and their small copies)', !upErr && !upThumb && !rowErr,
      errMsg(upErr) || errMsg(upThumb) || errMsg(rowErr));
    const pub = await fetch(publicUrl(path));
    check('A public link to an event photo no longer opens', !pub.ok, `status ${pub.status}`);
    check('The uploader and the host can open it (and its small copy)',
      (await signs(dev, path)) && (await signs(hall, path)) && (await signs(hall, thumb)));
    check("Someone not invited can't open it, signed in or not",
      !(await signs(rachel, path)) && !(await signs(rachel, thumb)) && !(await signs(anonC, path)));
    const { data: stored } = await dev.from('media').select('url').eq('event_id', evId);
    check('The stored photo address is unchanged', stored?.[0]?.url === publicUrl(path), JSON.stringify(stored));

    // Album photo on a PUBLIC event: anyone signed in who can see the event.
    await hall.rpc('save_event', {
      p_event: { id: evId, title: 'Private photo test', status: 'published', visibility: 'public', location: 'Hall',
        date_time: new Date(Date.now() + 2 * day).toISOString(), approve_guests: false },
      p_questions: [],
    });
    check('Public event: anyone signed in can open its photos, but not without signing in',
      (await signs(rachel, path)) && !(await signs(anonC, path)));

    // Deleting the photo row closes the file to others (the uploader still has their folder).
    await dev.from('media').delete().eq('event_id', evId);
    check('A removed photo no longer opens for others', !(await signs(rachel, path)) && !(await signs(hall, path)) && (await signs(dev, path)));
    await dev.storage.from('event-media').remove([path, thumb]);
    await hall.from('events').delete().eq('id', evId);

    // A photo only on someone's memory post: whoever sees the post; not when it's hidden.
    const memPath = `${ID.rachel}/${EV.past}-privmem-0.m.jpg`;
    await rachel.storage.from('event-media').upload(memPath, JPEG, { contentType: 'image/jpeg' });
    const { error: memErr } = await rachel.rpc('add_memory_photo', { p_event: EV.past, p_url: publicUrl(memPath) });
    const hallSees = await signs(hall, memPath);
    await rachel.rpc('save_memory', { p_event: EV.past, p_hidden: true, p_photos: null });
    const hallHidden = await signs(hall, memPath);
    const ownHidden = await signs(rachel, memPath);
    await rachel.rpc('save_memory', { p_event: EV.past, p_hidden: false, p_photos: null });
    check('Memory photos open for people shown the post, not once it is hidden (the owner always)',
      !memErr && hallSees && !hallHidden && ownHidden, errMsg(memErr) || JSON.stringify({ hallSees, hallHidden, ownHidden }));
    await rachel.rpc('delete_memory_photo', { p_event: EV.past, p_url: publicUrl(memPath) });
    await rachel.storage.from('event-media').remove([memPath]);

    // Nothing else changed: covers and profile photos are still public.
    const coverPath = `${ID.hall}/privtest-cover.jpg`;
    const avatarPath = `${ID.hall}/privtest-avatar.jpg`;
    await hall.storage.from('event-covers').upload(coverPath, JPEG, { contentType: 'image/jpeg', upsert: true });
    await hall.storage.from('avatars').upload(avatarPath, JPEG, { contentType: 'image/jpeg', upsert: true });
    const coverRes = await fetch(hall.storage.from('event-covers').getPublicUrl(coverPath).data.publicUrl);
    const avatarRes = await fetch(hall.storage.from('avatars').getPublicUrl(avatarPath).data.publicUrl);
    check('Covers and profile photos still open by public link', coverRes.ok && avatarRes.ok,
      `cover ${coverRes.status}, avatar ${avatarRes.status}`);
    await hall.storage.from('event-covers').remove([coverPath]);
    await hall.storage.from('avatars').remove([avatarPath]);
  }

  // ── "Please update" version check (2026-12-16) ──────────────────────
  section = 'App version';
  {
    const anonC = createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: cfg, error: cfgErr } = await anonC.from('app_config').select('min_version').maybeSingle();
    check('Anyone can read the minimum app version', !cfgErr && /^\d+\.\d+\.\d+$/.test(cfg?.min_version ?? ''),
      errMsg(cfgErr) || JSON.stringify(cfg));
    const { error: bump } = await rachel.from('app_config').update({ min_version: '99.0.0' }).eq('id', true).select().single();
    const { data: after } = await anonC.from('app_config').select('min_version').maybeSingle();
    check("Nobody can change it through the app", !!bump && after?.min_version === cfg?.min_version, errMsg(bump));
  }

  // ── Explore chip order (2026-12-18) ─────────────────────────────────
  section = 'Chip order';
  {
    const day = 86400e3;
    const { data: evId, error: saveErr } = await hall.rpc('save_event', {
      p_event: { title: 'Chip order test hike', status: 'published', visibility: 'public', location: 'MacRitchie',
        date_time: new Date(Date.now() + 5 * day).toISOString(), approve_guests: false, categories: ['outdoors'] },
      p_questions: [],
    });
    await dev.rpc('set_rsvp', { p_event_id: evId, p_status: 'yes' }); // Dev is Rachel's friend
    const { data: order, error: oErr } = await rachel.rpc('get_category_order');
    const outdoors = (order ?? []).find((c) => c.category === 'outdoors');
    check("A category with a friend going is in Rachel's chip order", !saveErr && !oErr && (outdoors?.friends_going ?? 0) >= 1,
      errMsg(saveErr) || errMsg(oErr) || JSON.stringify(order));
    check('…sorted by friends going', (order ?? []).every((c, i, a) => i === 0 || a[i - 1].friends_going >= c.friends_going));
    const { data: hallOrder } = await hall.rpc('get_category_order');
    const own = (hallOrder ?? []).find((c) => c.category === 'outdoors');
    check("The host's own event counts as recent, not as friends going", !!own?.last_at && own.friends_going === 0, JSON.stringify(own));
    const anonC = createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const { error: anonErr } = await anonC.rpc('get_category_order');
    check("It isn't callable signed out", !!anonErr);
    await hall.from('events').delete().eq('id', evId);
  }

  // ── Host told when an invite is accepted (2026-12-15) ───────────────
  section = 'Invite accepted';
  {
    const day = 86400e3;
    const { data: evId } = await hall.rpc('save_event', {
      p_event: { title: 'Invite accept test', status: 'published', visibility: 'public', location: 'Hall',
        date_time: new Date(Date.now() + 6 * day).toISOString(), capacity: '1', approve_guests: false },
      p_questions: [],
    });
    await hall.from('event_invites').insert([
      { event_id: evId, invitee_id: ID.dev, invited_by: ID.hall },
      { event_id: evId, invitee_id: ID.mei, invited_by: ID.hall },
    ]);
    const accepted = async () => (await hall.from('notifications').select('actor_id, read')
      .eq('related_event_id', evId).eq('type', 'invite_accepted')).data ?? [];
    await rachel.rpc('set_rsvp', { p_event_id: evId, p_status: 'yes' }); // not invited: takes the only spot
    check('No "accepted your invite" for someone who wasn\'t invited', (await accepted()).length === 0);
    await dev.rpc('set_rsvp', { p_event_id: evId, p_status: 'yes' }); // invited, but full → waitlist
    check('…nor while the invitee is only on the waitlist', (await accepted()).length === 0);
    await rachel.rpc('set_rsvp', { p_event_id: evId, p_status: null }); // Rachel leaves → Dev moves up
    const afterMoveUp = await accepted();
    check('The host is told when an invitee gets their spot (off the waitlist too)',
      afterMoveUp.length === 1 && afterMoveUp[0].actor_id === ID.dev, JSON.stringify(afterMoveUp));
    const { data: devSees } = await dev.from('notifications').select('id').eq('related_event_id', evId).eq('type', 'invite_accepted');
    check('Only the host gets it', !devSees?.length);
    // Invited people see who's going before they reply; people not invited still don't.
    const { data: meiGoing } = await mei.rpc('get_event_participants', { p_event_id: evId });
    const { data: arjunGoing } = await arjun.rpc('get_event_participants', { p_event_id: evId });
    // Inviting others: only once you're confirmed going (Mei is only invited; Dev is going).
    const { error: meiInv } = await mei.from('event_invites').insert({ event_id: evId, invitee_id: ID.arjun, invited_by: ID.mei });
    const { data: meiCode } = await mei.rpc('get_invite_code', { p_event: evId });
    const { error: devInv } = await dev.from('event_invites').insert({ event_id: evId, invitee_id: ID.arjun, invited_by: ID.dev });
    check("Guests can invite only once they're going (not while just invited)", !!meiInv && !meiCode && !devInv,
      errMsg(devInv) || JSON.stringify({ meiInv: errMsg(meiInv), meiCode }));
    check("Invited people see who's going before replying (others don't)", meiGoing?.some((p) => p.id === ID.dev)
      && Array.isArray(arjunGoing) && arjunGoing.length === 0, JSON.stringify({ mei: meiGoing, arjun: arjunGoing }));
    await hall.from('events').delete().eq('id', evId);
  }

  // ── Log in with a username (Edge Function sign-in-username, 2026-12-18) ──
  section = 'Username log-in';
  {
    const call = (body) => fetch(`${URL}/functions/v1/sign-in-username`, {
      method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    }).then(async (r) => ({ status: r.status, body: await r.json() }));
    const ok = await call({ username: '@RachelTan', password: PW });
    check('Username + password logs in (any case, with or without @)', ok.status === 200 && !!ok.body.access_token, JSON.stringify(ok.body).slice(0, 80));
    const wrong = await call({ username: 'racheltan', password: 'not-it' });
    const nobody = await call({ username: 'no_such_user_x', password: 'not-it' });
    check('Wrong password and unknown username get the same answer', wrong.status === 400 && nobody.status === 400
      && wrong.body.error === nobody.body.error, JSON.stringify([wrong.body, nobody.body]));
    check("The reply never contains the account's email", !JSON.stringify([ok.body, wrong.body]).includes('@example.com'));
    const { error: readAttempts } = await rachel.from('login_attempts').select('id').limit(1);
    const { data: rows } = await rachel.from('login_attempts').select('id').limit(1);
    check("Nobody can read the login-attempts table", !!readAttempts || !rows?.length, errMsg(readAttempts));
  }

  // ── Private orgs, friends of private profiles, verified orgs (2026-12-18) ──
  section = 'Private orgs & verified';
  {
    const { data: sugg } = await arjun.rpc('get_suggested_orgs', { p_limit: 50 });
    const suggIds = (sugg ?? []).map((o) => o.id);
    check('Orgs to follow lists only verified orgs (not Kopi Club)', !suggIds.includes(ID.kopi), JSON.stringify(suggIds));
    const { error: selfVerify } = await kopi.from('users').update({ verified_at: new Date().toISOString() }).eq('id', ID.kopi).select().single();
    const { data: kp } = await arjun.rpc('get_profile', { p_user: ID.kopi });
    check("An org can't verify itself", !!selfVerify && kp?.verified === false, errMsg(selfVerify));
    const { data: hp } = await arjun.rpc('get_profile', { p_user: ID.hall });
    check('A verified org says so on its profile', hp?.verified === true);

    // Kopi Club goes private: following it becomes a request.
    await kopi.from('users').update({ is_private: true }).eq('id', ID.kopi);
    await arjun.rpc('unfollow_user', { p_target: ID.kopi });
    const { data: asked, error: askErr } = await arjun.rpc('follow_user', { p_target: ID.kopi });
    check('Following a private org is a request', asked === 'requested', String(asked) + ' ' + errMsg(askErr));
    const { data: kpOut } = await arjun.rpc('get_profile', { p_user: ID.kopi });
    check('…and until accepted, the profile is limited', kpOut?.sees_all === false);
    const { data: acc, error: accErr } = await kopi.rpc('respond_to_request', { p_requester: ID.arjun, p_accept: true });
    const { data: rel } = await arjun.rpc('get_profile', { p_user: ID.kopi });
    check('The org accepts → Arjun follows it', !accErr && rel?.relation === 'following', errMsg(accErr) || JSON.stringify(rel?.relation));
    const { data: back } = await kopi.from('follows').select('id').eq('follower_id', ID.kopi).eq('target_id', ID.arjun);
    check("…one way: the org doesn't follow Arjun back", !back?.length);
    check('…and an accepted follower sees everything', rel?.sees_all === true);
    const { data: allF } = await arjun.rpc('get_followers', { p_user: ID.kopi, p_limit: 200 });
    check('…including the full followers list', (allF ?? []).length === Number(rel?.followers_count), `${allF?.length} of ${rel?.followers_count}`);

    // Removing a follower (org only).
    const { error: notOrg } = await arjun.rpc('remove_follower', { p_follower: ID.rachel });
    check("People can't use remove_follower", !!notOrg, errMsg(notOrg));
    const { error: anonRem } = await anon.rpc('remove_follower', { p_follower: ID.arjun });
    check('…nor can signed-out callers', !!anonRem, errMsg(anonRem));
    const { error: remErr } = await kopi.rpc('remove_follower', { p_follower: ID.arjun });
    const { data: relOut } = await arjun.rpc('get_profile', { p_user: ID.kopi });
    check('A private org can remove a follower, who then sees only the limited profile',
      !remErr && relOut?.relation === 'none' && relOut?.sees_all === false, errMsg(remErr) || JSON.stringify(relOut?.relation));

    // Declining: Mei asks, Kopi declines → no follow.
    await mei.rpc('unfollow_user', { p_target: ID.kopi });
    await mei.rpc('follow_user', { p_target: ID.kopi });
    await kopi.rpc('respond_to_request', { p_requester: ID.mei, p_accept: false });
    const { data: meiRel } = await mei.rpc('get_profile', { p_user: ID.kopi });
    check('A private org can decline', meiRel?.relation === 'none', meiRel?.relation);

    // Going public lets waiting requests in.
    await mei.rpc('follow_user', { p_target: ID.kopi });
    await kopi.from('users').update({ is_private: false }).eq('id', ID.kopi);
    const { data: meiRel2 } = await mei.rpc('get_profile', { p_user: ID.kopi });
    check('When the org goes public, waiting requests are accepted', meiRel2?.relation === 'following', meiRel2?.relation);

    // A private person: friends see everything, others only what they share.
    await dev.from('users').update({ is_private: true }).eq('id', ID.dev);
    const { data: asFriend } = await rachel.rpc('get_profile', { p_user: ID.dev }); // Rachel and Dev are friends
    const { data: asOther } = await arjun.rpc('get_profile', { p_user: ID.dev });
    check('Private person: a friend sees everything, others don\'t', asFriend?.sees_all === true && asOther?.sees_all === false);
    const { data: fF } = await rachel.rpc('get_followers', { p_user: ID.dev, p_limit: 200 });
    check("…the friend gets Dev's full friends list", (fF ?? []).length === Number(asFriend?.followers_count), `${fF?.length} of ${asFriend?.followers_count}`);
    await dev.from('users').update({ is_private: false }).eq('id', ID.dev);
  }

  // ── Delete account (last: Arjun is gone afterwards; data is reseeded) ──
  section = 'Delete account';
  {
    const { error: anonDel } = await anon.rpc('delete_my_account');
    check('Signed-out callers cannot delete anything', !!anonDel, errMsg(anonDel));
    // Someone reported Arjun: that mustn't stop him deleting his account.
    await mei.from('reports').insert({ reporter_id: ID.mei, target_user_id: ID.arjun, reason: 'spam' });
    const { error: noTarget } = await mei.from('reports').insert({ reporter_id: ID.mei, reason: 'spam' });
    check('A report needs a person or event', !!noTarget, errMsg(noTarget));
    const day = 86400e3;
    const { data: fullId } = await hall.rpc('save_event', {
      p_event: { approve_guests: false, title: 'Capacity 1', status: 'published', visibility: 'public', location: 'Somewhere',
        date_time: new Date(Date.now() + 5 * day).toISOString(), capacity: '1' },
      p_questions: [],
    });
    await arjun.rpc('set_rsvp', { p_event_id: fullId, p_status: 'yes' });
    await dev.rpc('set_rsvp', { p_event_id: fullId, p_status: 'yes' });
    const { data: devBefore } = await dev.rpc('get_event_social', { p_event_id: fullId });
    const { error: delErr } = await arjun.rpc('delete_my_account');
    check('Arjun deletes his own account (even though he was reported)', !delErr, errMsg(delErr));
    const { data: devAfter } = await dev.rpc('get_event_social', { p_event_id: fullId });
    check('…and his spot at a full event goes to the next on the waitlist', devBefore?.my_waitlist_rank === 1 && devAfter?.my_waitlist_rank === 0,
      JSON.stringify({ before: devBefore?.my_waitlist_rank, after: devAfter?.my_waitlist_rank }));
    await hall.from('events').delete().eq('id', fullId);
    const { data: gone } = await rachel.rpc('get_profile', { p_user: ID.arjun });
    check('…his profile is gone', gone === null);
    const { data: draft } = await rachel.from('events').select('id').eq('host_id', ID.arjun);
    const { data: hisFollows } = await rachel.from('follows').select('id').eq('follower_id', ID.arjun);
    check('…with his events and follows', !draft?.length && !hisFollows?.length);
    const { error: relogin } = await createClient(URL, KEY, { auth: { persistSession: false } })
      .auth.signInWithPassword({ email: 'arjunrao@example.com', password: PW });
    check("…and he can't sign in any more", !!relogin, errMsg(relogin));
    const { data: rachelStill } = await rachel.rpc('get_profile', { p_user: ID.rachel });
    check('Nobody else is affected', rachelStill?.is_me === true);
  }

  // ── Planner ──────────────────────────────────────────────────────────
  section = 'Planner';
  {
    const range = { p_from: new Date(Date.now() - 60 * 86400e3).toISOString(), p_to: new Date(Date.now() + 60 * 86400e3).toISOString() };
    const plan = async (who) => ((await who.rpc('get_planner', range)).data ?? []);
    const statusOf = (list, id) => list.find((e) => e.id === id)?.status;
    const rachelPlan = await plan(rachel);
    const meiPlan = await plan(mei);
    check("Your planner has events you're going to (past and upcoming)",
      statusOf(rachelPlan, EV.past) === 'going' && statusOf(rachelPlan, EV.fiveK) === 'going', JSON.stringify(rachelPlan.map((e) => [e.title, e.status])));
    check('…and the ones you host', statusOf(meiPlan, EV.past) === 'hosting');
    const { data: hallInvites } = await hall.from('event_invites').select('event_id').eq('invitee_id', ID.hall);
    const hallPlan = await plan(hall);
    const { data: hallRsvps } = await hall.from('rsvps').select('event_id, status').eq('user_id', ID.hall);
    const mineIds = new Set([...(hallInvites ?? []).map((i) => i.event_id), ...(hallRsvps ?? []).map((r) => r.event_id)]);
    check("Nobody else's events show up in your planner", hallPlan.every((e) => mineIds.has(e.id) || e.status === 'hosting'),
      JSON.stringify(hallPlan.map((e) => e.title)));
    check('Declined events are left out', hallPlan.every((e) => !(hallRsvps ?? []).some((r) => r.event_id === e.id && r.status === 'no')));

    // Map spots: saved with the event, returned to the planner; both or neither.
    check('Planner events carry their map spot', rachelPlan.find((e) => e.id === EV.past)?.lat > 1);
    const { data: spotId, error: spotErr } = await hall.rpc('save_event', {
      p_event: { approve_guests: false, title: 'Map test', status: 'published', visibility: 'public', location: 'Bishan Stadium',
        date_time: new Date(Date.now() + 86400e3).toISOString(), location_lat: '1.3554', location_lng: '103.8516' },
      p_questions: [],
    });
    const { data: spot } = await hall.from('events').select('location_lat, location_lng').eq('id', spotId).single();
    check('An event saves its exact spot', !spotErr && spot?.location_lat === 1.3554 && spot?.location_lng === 103.8516, errMsg(spotErr));
    const { error: halfErr } = await hall.from('events').update({ location_lat: 1.3, location_lng: null }).eq('id', spotId);
    check('A spot needs both latitude and longitude', !!halfErr, errMsg(halfErr));
    await hall.from('events').delete().eq('id', spotId);
  }

  // ── Where: place / online / to be confirmed ──────────────────────────
  section = 'Where: place, online, TBC';
  {
    const soon = new Date(Date.now() + 3 * 86400e3).toISOString();
    const save = (who, ev) => who.rpc('save_event', { p_event: { approve_guests: false, status: 'published', visibility: 'public', date_time: soon, ...ev }, p_questions: [] });

    const { data: tbcId, error: tbcErr } = await save(hall, { title: 'TBC test', location_type: 'place', location: 'TBC' });
    check('An event can be published with the place as "TBC"', !tbcErr, errMsg(tbcErr));
    const { error: noPlace } = await save(hall, { title: 'No place', location_type: 'place' });
    check('…but not with no place at all (unless it is online)', !!noPlace, errMsg(noPlace));
    const { error: oldTbc } = await save(hall, { title: 'Old TBC', location_type: 'tbc' });
    check('"To be confirmed" is no longer a separate option', !!oldTbc, errMsg(oldTbc));

    const link = 'https://zoom.us/j/123456789';
    const { data: onId, error: onErr } = await save(hall, { title: 'Online test', location_type: 'online', location: 'Online', online_link: link });
    check('An online event saves its link', !onErr, errMsg(onErr));
    const updatedAt = async (eid) => (await hall.from('events').select('location_updated_at').eq('id', eid).single()).data?.location_updated_at;
    check("A brand-new online event doesn't show as 'Updated'", (await updatedAt(onId)) === null);
    const linkFor = async (who) => (await who.from('event_links').select('url').eq('event_id', onId)).data?.[0]?.url;
    check('The host sees the link', (await linkFor(hall)) === link);
    check("Someone who isn't going can't see the link", (await linkFor(rachel)) === undefined);
    const { error: goErr } = await rachel.rpc('set_rsvp', { p_event_id: onId, p_status: 'yes' });
    check('…once going, they can', !goErr && (await linkFor(rachel)) === link, errMsg(goErr));
    const { error: badLink } = await save(hall, { id: onId, title: 'Online test', location_type: 'online', location: 'Online', online_link: 'javascript:alert(1)' });
    check('A link must be a real https:// link', !!badLink, errMsg(badLink));
    const { error: guestLink } = await rachel.from('event_links').update({ url: 'https://evil.example' }).eq('event_id', onId);
    const { data: still } = await hall.from('event_links').select('url').eq('event_id', onId).single();
    check("Guests can't change the link", still?.url === link, errMsg(guestLink));
    await save(hall, { id: onId, title: 'Online test', location_type: 'online', location: 'Online', online_link: 'https://meet.google.com/abc-defg-hij' });
    check('Changing the link of a published event marks it updated', (await updatedAt(onId)) !== null);

    // "Place updated": only for published events, when the place actually changes.
    const { data: before } = await hall.from('events').select('location_updated_at').eq('id', tbcId).single();
    await save(hall, { id: tbcId, title: 'TBC test', location_type: 'place', location: 'TBC' });
    const { data: same } = await hall.from('events').select('location_updated_at').eq('id', tbcId).single();
    await save(hall, { id: tbcId, title: 'TBC test', location_type: 'place', location: 'UTown Green' });
    const { data: after } = await hall.from('events').select('location_updated_at').eq('id', tbcId).single();
    check('Changing the place marks it updated (saving it unchanged does not)',
      before?.location_updated_at === null && same?.location_updated_at === null && !!after?.location_updated_at);
    const range = { p_from: new Date(Date.now() - 86400e3).toISOString(), p_to: new Date(Date.now() + 7 * 86400e3).toISOString() };
    const { data: rPlan } = await rachel.rpc('get_planner', range);
    check('The planner knows an event is online', rPlan?.find((e) => e.id === onId)?.location_type === 'online');
    await hall.from('events').delete().in('id', [tbcId, onId]);
  }

  // ── Photo review (host is told about guests' photos) ─────────────────
  section = 'Photo review';
  {
    const fileOf = (uploader, name) => `${URL}/storage/v1/object/public/event-media/${uploader}/${name}.jpg`;
    await mei.rpc('keep_event_photos', { p_event: EV.past, p_ids: null });
    const { error: upErr } = await rachel.from('media')
      .insert({ event_id: EV.past, uploader_id: ID.rachel, type: 'photo', url: fileOf(ID.rachel, 'review'), reviewed_at: new Date().toISOString() });
    const { data: row } = await mei.from('media').select('id, reviewed_at').eq('url', fileOf(ID.rachel, 'review')).single();
    check("A guest's photo waits for the host's review (guests can't mark it reviewed)", !upErr && row?.reviewed_at === null,
      errMsg(upErr) || JSON.stringify(row));
    const { data: feed } = await mei.rpc('get_home_feed', {});
    const item = feed?.find((f) => f.verb === 'photos' && f.event_id === EV.past);
    check("The host's Home feed shows it first: \"Rachel added a photo to …\"", item?.actor_id === ID.rachel && item.count === 1
      && feed[0].verb !== 'photos' ? feed.findIndex((f) => f.verb === 'photos') < feed.findIndex((f) => f.verb !== 'request' && f.verb !== 'photos') : true,
      JSON.stringify(item));
    const { data: notes } = await mei.from('notifications').select('type, read').eq('related_event_id', EV.past).eq('type', 'photos_added');
    check('…and gets a notification record (for push later)', notes?.some((n) => !n.read));
    const { data: devFeed } = await dev.rpc('get_home_feed', {});
    check('Guests are not told', !devFeed?.some((f) => f.verb === 'photos'));
    const { error: guestKeep } = await dev.rpc('keep_event_photos', { p_event: EV.past, p_ids: null });
    check("Only the host can review", !!guestKeep, errMsg(guestKeep));
    const { error: keepErr } = await mei.rpc('keep_event_photos', { p_event: EV.past, p_ids: [row.id] });
    const { data: feed2 } = await mei.rpc('get_home_feed', {});
    const { data: notes2 } = await mei.from('notifications').select('read').eq('related_event_id', EV.past).eq('type', 'photos_added');
    check('Keeping it clears the feed item and the notification', !keepErr && !feed2?.some((f) => f.verb === 'photos' && f.event_id === EV.past)
      && notes2?.every((n) => n.read), errMsg(keepErr));
    const { error: hostUp } = await mei.from('media').insert({ event_id: EV.past, uploader_id: ID.mei, type: 'photo', url: fileOf(ID.mei, 'own') });
    const { data: own } = await mei.from('media').select('reviewed_at').eq('url', fileOf(ID.mei, 'own')).single();
    check("The host's own photos need no review", !hostUp && own?.reviewed_at !== null, errMsg(hostUp));
    await mei.from('media').delete().in('url', [fileOf(ID.mei, 'own'), fileOf(ID.rachel, 'review')]);
  }

  // ── Archive & photo rules (late: changes RSVPs and archives) ─────────
  section = 'Archive & photo rules';
  {
    const pastIds = async (who, owner) =>
      ((await who.rpc('get_profile_events', { p_user: owner, p_when: 'past', p_limit: 100 })).data ?? []).map((e) => e.id);
    const fileOf = (uploader, name) => `${URL}/storage/v1/object/public/event-media/${uploader}/${name}.jpg`;

    // Paging.
    const all = await pastIds(rachel, ID.rachel);
    const { data: p1 } = await rachel.rpc('get_profile_events', { p_user: ID.rachel, p_when: 'past', p_limit: 1, p_offset: 0 });
    const { data: p2 } = await rachel.rpc('get_profile_events', { p_user: ID.rachel, p_when: 'past', p_limit: 100, p_offset: 1 });
    check('Archive pages join up into the whole list', JSON.stringify([...(p1 ?? []), ...(p2 ?? [])].map((e) => e.id)) === JSON.stringify(all),
      JSON.stringify({ all: all.length, p1: p1?.length, p2: p2?.length }));

    // Combined limit: album uploads + post-only photos ≤ 50 per person per event.
    const { data: startCount } = await dev.rpc('my_event_photo_count', { p_event: EV.past });
    let added = 0;
    for (let i = 0; i < 52; i++) {
      const { error } = await dev.rpc('add_memory_photo', { p_event: EV.past, p_url: fileOf(ID.dev, `lim-${i}`) });
      if (error) break;
      added++;
    }
    const { error: overAlbum } = await dev.from('media').insert({ event_id: EV.past, uploader_id: ID.dev, type: 'photo', url: fileOf(ID.dev, 'over') });
    check('At most 50 photos per person per event, post-only and album together', added + startCount === 50 && !!overAlbum,
      `${startCount} + ${added} ${errMsg(overAlbum)}`);

    // Remove one of your post-only photos.
    const { error: notMine } = await rachel.rpc('delete_memory_photo', { p_event: EV.past, p_url: fileOf(ID.dev, 'lim-0') });
    check("Can't remove someone else's post-only photo", !!notMine, errMsg(notMine));
    const { error: rmErr } = await dev.rpc('delete_memory_photo', { p_event: EV.past, p_url: fileOf(ID.dev, 'lim-0') });
    const { data: devMem } = await dev.rpc('get_memory', { p_event: EV.past });
    check('You can remove your own post-only photo', !rmErr && !devMem?.choices?.some((c) => c.url === fileOf(ID.dev, 'lim-0')), errMsg(rmErr));

    // Delete for yourself.
    const { data: hostDel } = await mei.from('events').delete().eq('id', EV.past).select('id');
    check("A host can't delete an event for everyone once it has started", !hostDel?.length);
    const later = new Date(Date.now() + 30 * 86400e3).toISOString();
    const { error: moveErr } = await mei.from('events').update({ date_time: later }).eq('id', EV.past);
    check("…nor move its start into the future to get round that", !!moveErr, errMsg(moveErr));
    const { error: draftErr } = await mei.from('events').update({ status: 'draft' }).eq('id', EV.past);
    check('…nor turn it back into a draft', !!draftErr, errMsg(draftErr));
    // A minute ago, not "now": the laptop's clock can run a few seconds ahead of the server's.
    const { error: endErr } = await mei.from('events').update({ ends_at: new Date(Date.now() - 60e3).toISOString() }).eq('id', EV.past);
    check('…but its end time can still change', !endErr, errMsg(endErr));
    const { error: early } = await rachel.rpc('delete_from_archive', { p_event: EV.fiveK });
    check("…and \"delete for me\" waits until it has started", !!early, errMsg(early));
    const { data: before } = await rachel.rpc('get_profile', { p_user: ID.rachel });
    const keepUrl = `${URL}/storage/v1/object/public/event-media/${ID.rachel}/${EV.past}-keep-0.jpg`;
    await rachel.rpc('add_memory_photo', { p_event: EV.past, p_url: keepUrl });
    const { error: delErr } = await rachel.rpc('delete_from_archive', { p_event: EV.past });
    const { data: after } = await rachel.rpc('get_profile', { p_user: ID.rachel });
    check('Deleting from your archive removes it for you (and from your counts)', !delErr
      && !(await pastIds(rachel, ID.rachel)).includes(EV.past) && !(await pastIds(hall, ID.rachel)).includes(EV.past)
      && after?.attended_count === before?.attended_count - 1, errMsg(delErr));
    const { data: stillThere } = await dev.from('events').select('id').eq('id', EV.past);
    check('…but the event stays for everyone else', stillThere?.length === 1 && (await pastIds(dev, ID.dev)).includes(EV.past)
      && (await pastIds(mei, ID.mei)).includes(EV.past));
    const { data: allMine } = await rachel.rpc('get_my_all_events', { p_limit: 100 });
    const listed = (allMine ?? []).find((e) => e.id === EV.past);
    const { error: restoreErr } = await rachel.rpc('restore_to_archive', { p_event: EV.past });
    check('A deleted event is still listed under Your events, and can be restored', listed?.deleted === true && !restoreErr
      && (await pastIds(rachel, ID.rachel)).includes(EV.past), errMsg(restoreErr) || JSON.stringify(listed));
    const { data: restored } = await rachel.rpc('get_memory', { p_event: EV.past });
    check('…with the photos that were only on your post', !!restored?.choices?.some((c) => c.url === keepUrl && c.source === 'post'),
      JSON.stringify(restored?.choices));
    await rachel.rpc('delete_from_archive', { p_event: EV.past });

    // Leaving (here: the host removes the guest) removes their album photos.
    const { error: addErr } = await dev.from('media').delete().eq('uploader_id', ID.dev).eq('event_id', EV.past);
    await dev.rpc('delete_memory_photo', { p_event: EV.past, p_url: fileOf(ID.dev, 'lim-1') });
    const { error: upErr } = await dev.from('media').insert({ event_id: EV.past, uploader_id: ID.dev, type: 'photo', url: fileOf(ID.dev, 'leave') });
    const { error: kickErr } = await mei.from('rsvps').delete().eq('event_id', EV.past).eq('user_id', ID.dev);
    const { data: left } = await mei.from('media').select('id').eq('event_id', EV.past).eq('uploader_id', ID.dev);
    check('When a guest stops going, the photos they added to the event go too', !addErr && !upErr && !kickErr && !left?.length,
      errMsg(upErr) || errMsg(kickErr) || JSON.stringify(left));

    // Reports: inappropriate photo (events).
    const { error: photoReport } = await hall.from('reports').insert({ reporter_id: ID.hall, target_event_id: EV.past, reason: 'photo' });
    check('Events can be reported for an inappropriate photo', !photoReport, errMsg(photoReport));
  }

  section = 'Remove guest & my data';
  {
    const day = 24 * 60 * 60 * 1000;
    const { data: evR, error: mkErr } = await hall.rpc('save_event', {
      p_event: { approve_guests: false, title: 'Remove test', status: 'published', visibility: 'public', location: 'Somewhere',
        date_time: new Date(Date.now() + 5 * day).toISOString(), capacity: '1' },
      p_questions: [],
    });
    await kopi.rpc('set_rsvp', { p_event_id: evR, p_status: 'yes' });
    await mei.rpc('set_rsvp', { p_event_id: evR, p_status: 'yes' });
    const { error: notHost } = await mei.rpc('remove_guest', { p_event: evR, p_user: ID.kopi });
    check('Only the host can remove a guest', !mkErr && !!notHost, errMsg(mkErr) || 'guest was allowed');
    const { error: rmErr } = await hall.rpc('remove_guest', { p_event: evR, p_user: ID.kopi });
    const { data: kopiView } = await kopi.rpc('get_event_social', { p_event_id: evR });
    const { data: meiView } = await mei.rpc('get_event_social', { p_event_id: evR });
    check('The host removes a going guest; they see "removed"', !rmErr && kopiView?.my_status === 'removed', errMsg(rmErr) || JSON.stringify(kopiView));
    check('…and the first on the waitlist moves up', meiView?.my_status === 'yes' && meiView?.my_waitlist_rank === 0, JSON.stringify(meiView));
    const { error: rejoin } = await kopi.rpc('set_rsvp', { p_event_id: evR, p_status: 'yes' });
    check("…and the removed guest can't join again", !!rejoin, 'rejoined');
    const { data: note } = await kopi.from('notifications').select('type').eq('related_event_id', evR);
    check('…and gets a notification', (note ?? []).some((n) => n.type === 'removed_from_event'), JSON.stringify(note));
    const { error: again } = await hall.rpc('remove_guest', { p_event: evR, p_user: ID.kopi });
    check('Removing someone not on the guest list is refused', !!again, 'allowed');

    const { data: mine, error: exErr } = await mei.rpc('export_my_data');
    const text = JSON.stringify(mine ?? {});
    check('Download my data returns your own account and replies', !exErr && mine?.account?.id === ID.mei
      && (mine?.replies ?? []).some((r) => r.event === 'Remove test'), errMsg(exErr));
    // Push tokens: save your own, nobody can read them, junk is refused, only you remove yours.
    const tok = 'ExponentPushToken[personaTestToken0001]';
    const { error: regErr } = await mei.rpc('register_push_token', { p_token: tok, p_platform: 'ios' });
    const { data: peek, error: peekErr } = await hall.from('push_tokens').select('token');
    const { data: ownPeek } = await mei.from('push_tokens').select('token');
    check('A phone saves its push token; nobody can read tokens', !regErr && !(peek ?? []).length && !(ownPeek ?? []).length,
      errMsg(regErr) || errMsg(peekErr) || JSON.stringify(peek));
    const { error: junk } = await mei.rpc('register_push_token', { p_token: 'not-a-token', p_platform: 'ios' });
    check('…anything that isn\'t an Expo token is refused', !!junk, 'accepted');
    await hall.rpc('unregister_push_token', { p_token: tok });
    const { error: takeErr } = await mei.rpc('register_push_token', { p_token: tok, p_platform: 'ios' });
    const { error: offErr } = await mei.rpc('unregister_push_token', { p_token: tok });
    check('…and only the owner removes it', !takeErr && !offErr, errMsg(takeErr) || errMsg(offErr));
    check("…and nobody else's email", !text.includes('kopiclub@example.com') && !text.includes('hallensemble@example.com') && !text.includes('invite_code'));
  }

  // ── Back office: staff, report queue, ban, log ───────────────────────
  section = 'Back office';
  {
    const day = 86400e3;
    const publicUrl = (p) => `${URL}/storage/v1/object/public/event-media/${p}`;
    const signs = async (who, p) => !!(await who.storage.from('event-media').createSignedUrl(p, 60)).data?.signedUrl;
    // Staff are set in the SQL editor only: Hall Ensemble = admin, Kopi Club = moderator.
    sql(`insert into public.staff (user_id, role) values ('${ID.hall}', 'admin'), ('${ID.kopi}', 'moderator');`);

    const { data: noRole } = await rachel.rpc('my_staff_role');
    const { data: adminRole } = await hall.rpc('my_staff_role');
    const { data: modRole } = await kopi.rpc('my_staff_role');
    check('Staff roles: admin and moderator; everyone else none', noRole === null && adminRole === 'admin' && modRole === 'moderator',
      JSON.stringify([noRole, adminRole, modRole]));
    const { error: nq } = await rachel.rpc('staff_get_reports', { p_status: 'open' });
    const { error: aq } = await anon.rpc('staff_get_reports', { p_status: 'open' });
    const { error: nb } = await rachel.rpc('staff_ban', { p_user: ID.dev, p_reason: 'x' });
    const { error: nl } = await rachel.rpc('staff_get_log', {});
    check('Non-staff and signed-out visitors are refused everything', !!nq && !!aq && !!nb && !!nl, 'allowed');
    const tables = await Promise.all(['staff', 'bans', 'staff_log'].map((t) => hall.from(t).select('*').limit(1)));
    const { error: selfStaff } = await rachel.from('staff').insert({ user_id: ID.rachel, role: 'admin' });
    const { error: logWrite } = await hall.from('staff_log').insert({ action: 'fake' });
    check("Nobody reads or writes the staff, ban or log tables directly (not even staff)",
      tables.every((t) => t.error || !(t.data ?? []).length) && !!selfStaff && !!logWrite, 'readable or writable');

    // Content to report: Dev's photo in the album of a private event Kopi isn't part of.
    // (Arjun deleted his account earlier in this run, so Mei does the reporting.)
    const { data: evP } = await hall.rpc('save_event', {
      p_event: { title: 'Staff photo test', status: 'published', visibility: 'private', location: 'Hall',
        date_time: new Date(Date.now() + 3 * day).toISOString(), approve_guests: false },
      p_questions: [],
    });
    await hall.from('event_invites').insert([{ event_id: evP, invitee_id: ID.dev, invited_by: ID.hall },
      { event_id: evP, invitee_id: ID.mei, invited_by: ID.hall }]);
    await dev.rpc('set_rsvp', { p_event_id: evP, p_status: 'yes' });
    await mei.rpc('set_rsvp', { p_event_id: evP, p_status: 'yes' });
    const file = `${ID.dev}/${evP}-staff-0.m.jpg`;
    await dev.storage.from('event-media').upload(file, JPEG, { contentType: 'image/jpeg' });
    const { error: mErr } = await dev.from('media').insert({ event_id: evP, uploader_id: ID.dev, type: 'photo', url: publicUrl(file) });
    const before = await signs(kopi, file);

    // Dev hosts a public event (to check a ban hides it).
    const { data: evD } = await dev.rpc('save_event', {
      p_event: { title: 'Dev ban test', status: 'published', visibility: 'public', location: 'Somewhere',
        date_time: new Date(Date.now() + 4 * day).toISOString(), approve_guests: false },
      p_questions: [],
    });
    const { data: codeD } = await dev.rpc('get_invite_code', { p_event: evD });
    await sundown.from('users').update({ bio: 'Runs every week' }).eq('id', ID.sundown);

    const rep = async (who, row) => (await who.from('reports').insert({ reason: 'inappropriate', ...row })).error;
    const repErrs = [
      await rep(mei, { target_event_id: evP, target_user_id: ID.dev, target_photo: publicUrl(file) }),
      await rep(mei, { target_user_id: ID.rachel, target_event_id: EV.past }),
      await rep(mei, { target_user_id: ID.sundown, details: 'Rude bio' }),
      await rep(mei, { target_event_id: evD }),
    ].filter(Boolean);
    check('Test reports are filed (photo, post, profile, event)', !mErr && !repErrs.length && !!evP && !!evD,
      errMsg(mErr) || repErrs.map(errMsg).join('; '));

    const { data: queue, error: qErr } = await kopi.rpc('staff_get_reports', { p_status: 'open' });
    const find = (q, kind, pred) => (q ?? []).find((r) => r.kind === kind && pred(r));
    const rPhoto = find(queue, 'photo', (r) => r.photo === publicUrl(file));
    const rPost = find(queue, 'post', (r) => r.person?.id === ID.rachel && r.event?.id === EV.past);
    const rProfile = find(queue, 'profile', (r) => r.person?.id === ID.sundown);
    const rEvent = find(queue, 'event', (r) => r.event?.id === evD);
    check('A moderator sees the queue with each kind of report', !qErr && rPhoto && rPost && rProfile && rEvent,
      errMsg(qErr) || JSON.stringify((queue ?? []).slice(0, 3)));
    check('…with what was reported beside it (the post\'s photos, the profile, the event and its host)',
      (rPost?.post?.photos ?? []).length > 0 && rProfile?.person?.bio === 'Runs every week'
      && rEvent?.event?.host?.id === ID.dev && rPhoto?.photo_exists === true && rPhoto?.reporter?.id === ID.mei,
      JSON.stringify({ post: rPost?.post, bio: rProfile?.person?.bio }));
    check("Staff can open a reported photo they couldn't see before; others still can't",
      !before && (await signs(kopi, file)) && !(await signs(rachel, file)));

    const { error: modBan } = await kopi.rpc('staff_ban', { p_user: ID.dev, p_reason: 'test' });
    const { error: modLog } = await kopi.rpc('staff_get_log', {});
    const { error: modEvent } = rEvent ? await kopi.rpc('staff_delete_content', { p_report: rEvent.id }) : { error: null };
    check("A moderator can't ban, read the log or delete a whole event", !!modBan && !!modLog && !!modEvent, 'allowed');

    const del = async (who, r) => (r ? (await who.rpc('staff_delete_content', { p_report: r.id })).error : new Error('no report'));
    const ePhoto = await del(kopi, rPhoto);
    const { data: gone } = await hall.from('media').select('id').eq('url', publicUrl(file));
    check('Delete photo removes it from the album', !ePhoto && !(gone ?? []).length, errMsg(ePhoto));
    const ePost = await del(kopi, rPost);
    const eProfile = await del(kopi, rProfile);
    const { data: sun } = await rachel.from('users').select('name, bio').eq('id', ID.sundown).single();
    check('Delete post hides it; delete profile clears the bio but keeps the name',
      !ePost && !eProfile && sun?.bio === null && sun?.name === 'Sundown Runners', errMsg(ePost) || errMsg(eProfile) || JSON.stringify(sun));
    const { error: stErr } = rEvent ? await kopi.rpc('staff_set_report_status', { p_report: rEvent.id, p_status: 'reviewed' }) : {};
    const { data: actioned } = await kopi.rpc('staff_get_reports', { p_status: 'actioned' });
    const { data: reviewed } = await kopi.rpc('staff_get_reports', { p_status: 'reviewed' });
    const postNow = (actioned ?? []).find((r) => r.id === rPost?.id);
    check('Reports move to actioned / reviewed', !stErr && postNow?.post?.hidden === true
      && (actioned ?? []).some((r) => r.id === rPhoto?.id) && (reviewed ?? []).some((r) => r.id === rEvent?.id),
      errMsg(stErr) || JSON.stringify(postNow));

    // Ban Dev: can't sign in or use the API; profile, events and photos hidden for everyone.
    const seesProfile = async () => ((await rachel.from('users').select('id').eq('id', ID.dev)).data ?? []).length === 1;
    const seesEvent = async () => ((await rachel.from('events').select('id').eq('id', evD)).data ?? []).length === 1;
    const file2 = `${ID.dev}/${evP}-staff-1.m.jpg`;
    await dev.from('media').insert({ event_id: evP, uploader_id: ID.dev, type: 'photo', url: publicUrl(file2) });
    const seesPhotos = async () => ((await mei.from('media').select('id').eq('event_id', evP).eq('uploader_id', ID.dev)).data ?? []).length > 0;
    const seesPreview = async () => !!(await anon.rpc('get_invite_preview', { code: codeD })).data?.title;
    const searchDev = async () => ((await mei.from('users').select('id').ilike('username', 'devkumar')).data ?? []).length === 1;
    const visible = async () => [await seesProfile(), await seesEvent(), await seesPhotos(), await seesPreview(), await searchDev()];
    const pre = await visible();
    check('Before a ban: Dev\'s profile, event, photos, invite link and search result show', pre.every(Boolean), JSON.stringify(pre));

    const { error: banErr } = await hall.rpc('staff_ban', { p_user: ID.dev, p_reason: 'Persona test ban' });
    check('An admin bans an account (with a reason)', !banErr, errMsg(banErr));
    const during = await visible();
    check('While banned, all of it is hidden from everyone', during.every((v) => !v), JSON.stringify(during));
    const { error: apiErr } = await dev.rpc('get_my_profile');
    const { error: writeErr } = await dev.from('users').update({ bio: 'still here' }).eq('id', ID.dev);
    check("…their log-in that hadn't run out can't use the API", /suspended/i.test(errMsg(apiErr)) && !!writeErr, errMsg(apiErr));
    const relog = createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const { error: loginErr } = await relog.auth.signInWithPassword({ email: 'devkumar@example.com', password: PW });
    const viaName = await relog.functions.invoke('sign-in-username', { body: { username: 'devkumar', password: PW } });
    let nameMsg = '';
    try { nameMsg = (await viaName.error?.context?.json())?.error ?? ''; } catch (_) { /* no body */ }
    check('…and they can\'t sign in, by email or username, and are told the account is suspended',
      loginErr?.code === 'user_banned' && /suspended/i.test(nameMsg), `${loginErr?.code} / ${nameMsg}`);
    const { data: bans } = await kopi.rpc('staff_get_bans');
    const { error: twice } = await hall.rpc('staff_ban', { p_user: ID.dev, p_reason: 'again' });
    const { error: banStaff } = await hall.rpc('staff_ban', { p_user: ID.kopi, p_reason: 'x' });
    const { error: banSelf } = await hall.rpc('staff_ban', { p_user: ID.hall, p_reason: 'x' });
    const { error: modUnban } = await kopi.rpc('staff_unban', { p_user: ID.dev });
    check('Staff see the ban list; no double bans, no banning staff or yourself; moderators can\'t lift a ban',
      (bans ?? []).some((b) => b.user?.id === ID.dev && b.reason === 'Persona test ban') && !!twice && !!banStaff && !!banSelf && !!modUnban,
      JSON.stringify(bans));

    const { error: unErr } = await hall.rpc('staff_unban', { p_user: ID.dev });
    const after = await visible();
    check('Lifting the ban brings everything back', !unErr && after.every(Boolean), errMsg(unErr) || JSON.stringify(after));
    const back = createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const { error: backErr } = await back.auth.signInWithPassword({ email: 'devkumar@example.com', password: PW });
    const { data: meBack } = await back.rpc('get_my_profile').single();
    check('…and they can sign in and use the app again', !backErr && meBack?.id === ID.dev, errMsg(backErr));

    // Several actions on one report, applied together (all or nothing).
    await back.from('users').update({ bio: 'Back again' }).eq('id', ID.dev);
    await rep(mei, { target_event_id: evP, target_user_id: ID.dev, target_photo: publicUrl(file2) });
    const { data: q2 } = await hall.rpc('staff_get_reports', { p_status: 'open' });
    const r2 = (q2 ?? []).find((r) => r.photo === publicUrl(file2));
    const all3 = { p_report: r2?.id, p_delete: true, p_clear_profile: true, p_ban: true, p_ban_reason: 'Combined test' };
    const { error: modAll } = await kopi.rpc('staff_act_on_report', all3);
    const stillThere = ((await mei.from('media').select('id').eq('url', publicUrl(file2))).data ?? []).length === 1;
    const bioKept = (await rachel.from('users').select('bio').eq('id', ID.dev).single()).data?.bio === 'Back again';
    check('A moderator ticking Ban with other actions is refused, and nothing is done', !!modAll && stillThere && bioKept,
      JSON.stringify({ allowed: !modAll, stillThere, bioKept }));
    const { error: noneErr } = await hall.rpc('staff_act_on_report', { p_report: r2?.id });
    const { error: allErr } = await hall.rpc('staff_act_on_report', all3);
    const { data: bans2 } = await hall.rpc('staff_get_bans');
    const { data: acted } = await hall.rpc('staff_get_reports', { p_status: 'actioned' });
    const photoGone = ((await hall.from('media').select('id').eq('url', publicUrl(file2))).data ?? []).length === 0;
    await hall.rpc('staff_unban', { p_user: ID.dev });
    const bioNow = (await rachel.from('users').select('bio').eq('id', ID.dev).single()).data;
    check('An admin deletes the photo, clears the profile and bans in one go; the report is actioned',
      !!noneErr && !allErr && photoGone && bioNow && bioNow.bio === null
      && (bans2 ?? []).some((b) => b.user?.id === ID.dev && b.reason === 'Combined test')
      && (acted ?? []).some((r) => r.id === r2?.id),
      errMsg(allErr) || JSON.stringify({ photoGone, bioNow }));

    const { data: log, error: logErr } = await hall.rpc('staff_get_log', { p_limit: 100 });
    const actions = new Set((log ?? []).filter((l) => l.staff === 'kopiclub' || l.staff === 'hallensemble').map((l) => l.action));
    const want = ['view_reports', 'delete_photo', 'delete_post', 'delete_profile', 'report_status', 'ban', 'unban'];
    check('Every staff action and look at the queue is in the log', !logErr && want.every((a) => actions.has(a)),
      errMsg(logErr) || [...actions].join(', '));
    const banRow = (log ?? []).find((l) => l.action === 'ban' && l.details?.reason === 'Persona test ban');
    check('…saying who did it, to whom and why', banRow?.staff === 'hallensemble' && banRow?.person === 'devkumar'
      && banRow?.details?.reason === 'Persona test ban', JSON.stringify(banRow));
  }

  // ── Report ───────────────────────────────────────────────────────────
  let last = '';
  for (const r of results) {
    if (r.section !== last) { console.log(`\n${r.section}`); last = r.section; }
    console.log(`  ${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.ok ? '' : `  — ${r.detail}`}`);
  }
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exitCode = results.some((r) => !r.ok) ? 1 : 0;
})()
  .catch((e) => {
    console.error('CRASH', e);
    process.exitCode = 1;
  })
  .finally(() => {
    console.log('Resetting fake data…');
    reseed();
  });
