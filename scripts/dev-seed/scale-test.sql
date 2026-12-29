-- DEV ONLY — light scale test. Run: npm run test:scale-dev
--
-- Makes a few thousand fake people, events, RSVPs, friendships and photo rows, then times
-- the main screens' database calls as one of those people, and then UNDOES EVERYTHING:
-- the whole run is one transaction that ends by raising an error carrying the results, so
-- nothing it made is ever saved and no real or test account is touched. (No files are
-- uploaded: photo rows point at example.com.)
--
-- The numbers it reports are database time only (no network), in milliseconds, best of 3.
-- It runs ANALYZE on the new rows so plans look like a real database's (the row-count
-- estimates it leaves behind settle at the next automatic analyze).

do $$
declare
  n_people  constant int := 1000;   -- people (individuals)
  n_orgs    constant int := 50;     -- org accounts
  n_events  constant int := 800;
  guests    constant int := 15;     -- RSVPs per event
  friends_k constant int := 4;      -- each person is friends with the next k people (so ~2k friends)

  me uuid;
  big_event uuid;
  started timestamptz := clock_timestamp();
  t timestamptz;
  best numeric;
  ms numeric;
  out text := '';
  calls text[] := array[
    'public.get_home_feed(30)',
    'public.get_my_invites()',
    'public.get_my_going()',
    'public.get_planner(now(), now() + interval ''30 days'')',
    'public.get_explore_events(now(), now() + interval ''7 days'', ''{}''::text[], null, false, ''date'', 40)',
    'public.get_explore_events(now(), null, ''{}''::text[], null, false, ''score'', 40)',
    'public.get_suggested_orgs(10)',
    'public.get_category_order()',
    'public.get_profile(%ME%)',
    'public.get_profile_events(%ME%, ''upcoming'', 20, 0)',
    'public.get_profile_events(%ME%, ''past'', 20, 0)',
    'public.get_followers(%ME%, 50, 0)',
    'public.get_event_social(%EV%)',
    'public.get_event_participants(%EV%)'
  ];
  c text;
  sql text;
begin
  set local statement_timeout = '15min';

  -- ── People and orgs ────────────────────────────────────────────────────
  create temp table s_people on commit drop as
    select i, gen_random_uuid() as id, (i <= n_orgs) as is_org
    from generate_series(1, n_people + n_orgs) i;

  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                          confirmation_token, recovery_token, email_change_token_new, email_change)
  select id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
         'scale' || i || '@scale.example.com', '', now(),
         '{"provider":"email","providers":["email"]}', jsonb_build_object('name', 'Scale Person ' || i),
         now() - interval '60 days', now(), '', '', '', ''
  from s_people;

  update public.users u
    set username = 'scale' || p.i,
        account_type = (case when p.is_org then 'org' else 'individual' end)::public.account_type,
        bio = 'Scale test account', city = 'Singapore',
        terms_accepted_at = now(), onboarded_at = now() - interval '60 days'
  from s_people p where u.id = p.id;

  -- ── Friendships (request, then the other side asks back = accepted) ────
  create temp table s_pairs on commit drop as
    select a.id as a, b.id as b
    from s_people a
    join generate_series(1, friends_k) k on true
    join s_people b on b.i = n_orgs + 1 + ((a.i - n_orgs - 1 + k) % n_people)
    where not a.is_org;
  insert into public.follows (follower_id, target_id) select a, b from s_pairs;
  insert into public.follows (follower_id, target_id) select b, a from s_pairs;

  -- Everyone follows 5 orgs.
  insert into public.follows (follower_id, target_id)
  select p.id, o.id
  from s_people p
  join generate_series(0, 4) k on true
  join s_people o on o.i = 1 + ((p.i * 7 + k * 13) % n_orgs)
  where not p.is_org
  on conflict do nothing;

  -- ── Events: 70% public, spread over the last and next 30 days ─────────
  create temp table s_events on commit drop as
    select e, gen_random_uuid() as id,
           (select id from s_people where i = 1 + (e * 37 % (n_people + n_orgs))) as host,
           (e % 10 < 7) as is_public,
           date_trunc('hour', now()) + ((e % 60) - 30) * interval '1 day' + (e % 12) * interval '1 hour' as at
    from generate_series(1, n_events) e;

  insert into public.events (id, host_id, title, description, date_time, ends_at, location,
                             visibility, status, approve_guests, created_at)
  select id, host, 'Scale event ' || e, 'Made by the scale test.', at, at + interval '2 hours',
         'Somewhere in Singapore ' || e,
         (case when is_public then 'public' else 'private' end)::public.event_visibility,
         'published', false, at - interval '7 days'
  from s_events;

  -- Guests: 15 per event (going), private events also get invites.
  create temp table s_guests on commit drop as
    select ev.id as event_id, p.id as user_id, ev.host
    from s_events ev
    join generate_series(0, guests - 1) j on true
    join s_people p on p.i = n_orgs + 1 + ((ev.e * 7 + j * 131) % n_people)
    where p.id <> ev.host;
  insert into public.event_invites (event_id, invitee_id, invited_by)
  select g.event_id, g.user_id, g.host from s_guests g join s_events ev on ev.id = g.event_id
  where not ev.is_public
  on conflict do nothing;
  insert into public.rsvps (event_id, user_id, status)
  select event_id, user_id, 'yes' from s_guests
  on conflict do nothing;

  -- Photo rows on past events: 5 per event, by guests (no real files).
  insert into public.media (event_id, uploader_id, type, url)
  select g.event_id, g.user_id, 'photo',
         'https://example.com/storage/v1/object/public/event-media/' || g.user_id || '/' || g.event_id || '.m.jpg'
  from (select g.*, row_number() over (partition by g.event_id order by g.user_id) rn from s_guests g) g
  join s_events ev on ev.id = g.event_id
  where ev.at < now() and g.rn <= 5;

  out := format('Made %s people, %s orgs, %s events, %s friendships, %s RSVPs, %s photo rows in %s s.',
                n_people, n_orgs, n_events,
                (select count(*) from s_pairs),
                (select count(*) from public.rsvps r join s_events ev on ev.id = r.event_id),
                (select count(*) from public.media m join s_events ev on ev.id = m.event_id),
                round(extract(epoch from clock_timestamp() - started)::numeric, 1));

  -- The person we time as: an individual with friends, events going and hosting.
  select p.id into me from s_people p where p.i = n_orgs + 1;
  insert into public.rsvps (event_id, user_id, status)
  select id, me, 'yes' from s_events where is_public and at > now() and host <> me order by e limit 10
  on conflict do nothing;
  select ev.id into big_event from s_events ev where ev.at > now() and ev.is_public order by e limit 1;

  -- Give the planner statistics for the new rows, as a real database would have.
  analyze public.users, public.follows, public.events, public.rsvps, public.event_invites, public.media;

  -- ── Time each call as that person (best of 3) ─────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', me, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  foreach c in array calls loop
    sql := 'select * from ' || replace(replace(c, '%ME%', quote_literal(me) || '::uuid'),
                                       '%EV%', quote_literal(big_event) || '::uuid');
    best := null;
    for k in 1..3 loop
      t := clock_timestamp();
      execute 'select count(*) from (' || sql || ') x';
      ms := round(extract(epoch from clock_timestamp() - t)::numeric * 1000, 1);
      best := least(coalesce(best, ms), ms);
    end loop;
    out := out || E'\n' || lpad(best::text, 8) || ' ms  ' || regexp_replace(c, '^public\.', '');
  end loop;

  -- Explore search (the app queries the tables directly)
  best := null;
  for k in 1..3 loop
    t := clock_timestamp();
    perform count(*) from (select id from public.users where name ilike '%person 1%' or username ilike '%person 1%' limit 20) x;
    perform count(*) from (select id from public.events where title ilike '%event 1%' or location ilike '%event 1%' limit 20) x;
    ms := round(extract(epoch from clock_timestamp() - t)::numeric * 1000, 1);
    best := least(coalesce(best, ms), ms);
  end loop;
  out := out || E'\n' || lpad(best::text, 8) || ' ms  search people + events ("1")';
  execute 'reset role';

  raise exception E'SCALE TEST RESULTS (everything above has been undone)\n%', out;
end $$;
