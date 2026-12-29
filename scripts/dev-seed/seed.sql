-- DEV ONLY — fake accounts + events for testing Home, RSVPs, invites and the feed.
-- Run:   npm run db:seed-dev     (the CLI is linked to evident-dev only)
-- Undo:  npm run db:unseed-dev
-- Never run against prod.
--
-- All fake logins: <username>@example.com / TestPass123!
-- example.com is reserved for testing, so no real email is ever sent.
-- Real accounts already on dev (sign up in the app first) get friends, invites and a past
-- event with the fake ones; Isaac's account gets the fullest set.

do $$
declare
  me uuid := (select id from auth.users where email = 'serjanling03@gmail.com');
  -- Other real accounts on dev (e.g. a cofounder): they get the basics too (see below).
  other uuid;
  pw text := extensions.crypt('TestPass123!', extensions.gen_salt('bf'));

  sundown uuid := 'f0000000-0000-4000-8000-000000000001';
  kopi    uuid := 'f0000000-0000-4000-8000-000000000002';
  hall    uuid := 'f0000000-0000-4000-8000-000000000003';
  rachel  uuid := 'f0000000-0000-4000-8000-000000000004';
  dev     uuid := 'f0000000-0000-4000-8000-000000000005';
  mei     uuid := 'f0000000-0000-4000-8000-000000000006';
  arjun   uuid := 'f0000000-0000-4000-8000-000000000007';

  e_5k      uuid := 'fe000000-0000-4000-8000-000000000001';
  e_kallang uuid := 'fe000000-0000-4000-8000-000000000002';
  e_kopi    uuid := 'fe000000-0000-4000-8000-000000000003';
  e_concert uuid := 'fe000000-0000-4000-8000-000000000004';
  e_supper  uuid := 'fe000000-0000-4000-8000-000000000005';
  e_hike    uuid := 'fe000000-0000-4000-8000-000000000006';
  e_draft   uuid := 'fe000000-0000-4000-8000-000000000007';
  e_past    uuid := 'fe000000-0000-4000-8000-000000000008';
  -- Extra events that only exist to invite the real account
  e_pottery uuid := 'fe000000-0000-4000-8000-000000000009';
  e_hawker  uuid := 'fe000000-0000-4000-8000-00000000000a';
  e_cleanup uuid := 'fe000000-0000-4000-8000-00000000000b';
  e_quiz    uuid := 'fe000000-0000-4000-8000-00000000000c';
  -- Archive: past events for the real accounts' profiles (posts, albums, who went)
  a_swim    uuid := 'fe000000-0000-4000-8000-00000000000d';
  a_kopi    uuid := 'fe000000-0000-4000-8000-00000000000e';
  a_mooncake uuid := 'fe000000-0000-4000-8000-00000000000f';
  a_camp    uuid := 'fe000000-0000-4000-8000-000000000010';
  a_isaac   uuid := 'fe000000-0000-4000-8000-000000000011';
  a_other   uuid := 'fe000000-0000-4000-8000-000000000012';
  first_other uuid := (select u.id from public.users u
                       where u.id::text not like 'f0000000-0000-4000-8000-%'
                         and u.id is distinct from (select id from auth.users where email = 'serjanling03@gmail.com')
                         and u.onboarded_at is not null
                       order by u.created_at limit 1);

  q uuid;
  my_event uuid;
  f record;
begin
  -- Start clean: deleting the fake auth users cascades to everything they made, and
  -- seeded events hosted by real accounts (archive) go too.
  -- Reports and staff log rows made by the tests (fake accounts / events only).
  delete from public.reports where reporter_id::text like 'f0000000-0000-4000-8000-%'
    or target_user_id::text like 'f0000000-0000-4000-8000-%' or target_event_id::text like 'fe000000-0000-4000-8000-%';
  delete from public.staff_log where staff_id::text like 'f0000000-0000-4000-8000-%';
  delete from auth.users where id::text like 'f0000000-0000-4000-8000-%';
  delete from public.events where id::text like 'fe000000-0000-4000-8000-%';

  -- ── Accounts (trigger creates public.users rows) ──────────────────────
  for f in
    select * from (values
      (sundown, 'sundownrunners', 'Sundown Runners',        'org',        'We run 5k and eat 10k. Everyone finishes last at least once.'),
      (kopi,    'kopiclub',       'Tiong Bahru Kopi Club',  'org',        'Kopi, cards and long afternoons. Free, always.'),
      (hall,    'hallensemble',   'NUS Hall Ensemble',      'org',        'Strings, brass and a lot of instant noodles.'),
      (rachel,  'racheltan',      'Rachel Tan',             'individual', 'Sunrise runs and supper runs, in that order.'),
      (dev,     'devkumar',       'Dev Kumar',              'individual', 'Will organise anything involving kopi.'),
      (mei,     'meiling',        'Mei Ling',               'individual', 'Track nights, night markets, one badly-organised picnic a month.'),
      (arjun,   'arjunrao',       'Arjun Rao',              'individual', 'Board games and 10ks. Mostly board games.')
    ) as t(id, username, name, account_type, bio)
  loop
    insert into auth.users (
      id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change
    ) values (
      f.id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
      f.username || '@example.com', pw, now(),
      '{"provider":"email","providers":["email"]}', jsonb_build_object('name', f.name),
      now() - interval '30 days', now(), '', '', '', ''
    );
    insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
    values (
      gen_random_uuid(), f.id, f.id::text, 'email',
      jsonb_build_object('sub', f.id::text, 'email', f.username || '@example.com', 'email_verified', true),
      now(), now(), now()
    );
    update public.users
      set username = f.username, bio = f.bio, city = 'Singapore',
          account_type = f.account_type::public.account_type, onboarded_at = now() - interval '30 days',
          terms_accepted_at = now()
      where id = f.id;
  end loop;
  -- Verified orgs (shown in Explore's "Orgs to follow"); Kopi Club stays unverified.
  update public.users set verified_at = now() where id in (sundown, hall);

  -- ── Profile photos: Rachel and Dev have one ──────────────────────────
  update public.users set avatar_url = 'https://picsum.photos/seed/evident-rachel-3/512/512',
      instagram = 'rachel.runs', linkedin = 'https://www.linkedin.com/in/rachel-tan-example'
    where id = rachel;
  update public.users set avatar_url = 'https://picsum.photos/seed/evident-dev-1/512/512' where id = dev;

  -- ── Events ─────────────────────────────────────────────────────────────
  insert into public.events (id, host_id, title, description, date_time, ends_at, location, map_link,
                             cover_image, capacity, visibility, status, created_at) values
    (e_5k, sundown, 'Golden hour 5k + laksa',
     'Bring a water bottle. We start easy and regroup at the 2k mark, so come even if you haven''t run in months. Laksa after is optional but strongly encouraged.',
     date_trunc('day', now()) + interval '2 days 18 hours 45 minutes', date_trunc('day', now()) + interval '2 days 21 hours 30 minutes',
     'East Coast Park Carpark C4', null, 'https://picsum.photos/seed/evident-5k/1000/1000', null, 'public', 'published', now() - interval '3 hours'),
    (e_kallang, sundown, 'Kallang night loop', 'Small group, steady pace. Capped so nobody gets left behind.',
     date_trunc('day', now()) + interval '5 days 20 hours', null,
     'Sports Hub', null, 'https://picsum.photos/seed/evident-kallang/1000/1000', 2, 'public', 'published', now() - interval '1 day'),
    (e_kopi, kopi, 'Kopi + cards night', 'Kopi, cards and nothing else planned. Bring a deck if you have one.',
     date_trunc('day', now()) + interval '6 days 16 hours', null,
     'Tiong Bahru', null, 'https://picsum.photos/seed/evident-kopi/1000/1000', null, 'private', 'published', now() - interval '1 hour'),
    (e_concert, hall, 'Hall concert: autumn set', 'An hour of strings and brass, then snacks. Free entry.',
     date_trunc('day', now()) + interval '10 days 19 hours 30 minutes', date_trunc('day', now()) + interval '10 days 21 hours',
     'UCC Theatre', null, 'https://picsum.photos/seed/evident-concert/1000/1000', 120, 'public', 'published', now() - interval '2 days'),
    (e_supper, rachel, 'Supper run + prata', 'Easy 5k to Jalan Kayu, prata at the end. Midnight-ish.',
     date_trunc('day', now()) + interval '3 days 23 hours', null,
     'Jalan Kayu', null, 'https://picsum.photos/seed/evident-supper/1000/1000', null, 'private', 'published', now() - interval '5 hours'),
    (e_hike, dev, 'Southern Ridges hike', 'Kent Ridge to HortPark. Wear proper shoes.',
     date_trunc('day', now()) + interval '8 days 7 hours 30 minutes', null,
     'Kent Ridge Park', null, 'https://picsum.photos/seed/evident-hike/1000/1000', null, 'public', 'published', now() - interval '6 hours'),
    (e_draft, arjun, 'Board games at mine', null, null, null, null, null, null, null, 'public', 'draft', now() - interval '1 day'),
    (e_past, mei, 'Bishan track night', '400m repeats, then bubble tea.',
     date_trunc('day', now()) - interval '7 days' + interval '19 hours', null,
     'Bishan Stadium', null, 'https://picsum.photos/seed/evident-track/1000/1000', null, 'public', 'published', now() - interval '9 days');

  -- Questionnaires
  insert into public.event_questions (event_id, position, text, type) values (e_5k, 0, 'Staying for laksa?', 'mc') returning id into q;
  insert into public.event_question_options (question_id, position, label) values (q, 0, 'Yes'), (q, 1, 'No'), (q, 2, 'Maybe');
  insert into public.event_questions (event_id, position, text, type) values (e_5k, 1, 'What''s your usual 5k pace?', 'short');

  insert into public.event_questions (event_id, position, text, type) values (e_kopi, 0, 'Dietary restrictions', 'check') returning id into q;
  insert into public.event_question_options (question_id, position, label)
    values (q, 0, 'Vegetarian'), (q, 1, 'Halal'), (q, 2, 'Allergies'), (q, 3, 'Nil');

  -- ── Follows (fakes among themselves) ──────────────────────────────────
  insert into public.follows (follower_id, target_id, created_at) values
    (rachel, sundown, now() - interval '20 days'),
    (arjun, sundown, now() - interval '2 days'),
    (dev, kopi, now() - interval '10 days'),
    (mei, hall, now() - interval '1 day'),
    -- Rachel asks Dev, Dev asks back = accepted: they're friends
    (rachel, dev, now() - interval '4 hours'),
    (dev, rachel, now() - interval '4 hours');

  -- Explore: categories, own tags and cost (Free / an amount) on the public events
  update public.events set categories = '{sports,food}', tags = '{sunset run}', cost = 0 where id = e_5k;
  update public.events set categories = '{sports}', tags = '{night run}' where id = e_kallang;
  update public.events set categories = '{food,games,social}', cost = 0 where id = e_kopi;
  update public.events set categories = '{music}', cost = 0 where id = e_concert;
  update public.events set categories = '{food,social}', cost = 8 where id = e_supper;
  update public.events set categories = '{outdoors,sports}' where id = e_hike;

  -- ── RSVPs ──────────────────────────────────────────────────────────────
  insert into public.rsvps (event_id, user_id, status, waitlist_position, created_at, updated_at) values
    (e_5k, rachel, 'yes', null, now() - interval '12 minutes', now() - interval '12 minutes'),
    (e_5k, dev,    'yes', null, now() - interval '2 hours',    now() - interval '2 hours'),
    (e_5k, arjun,  'yes', null, now() - interval '1 day',      now() - interval '1 day'),
    (e_5k, mei,    'no',  null, now() - interval '3 hours',  now() - interval '3 hours'),
    -- Kallang: capacity 2 → full, Mei waitlisted
    (e_kallang, rachel, 'yes', null, now() - interval '20 hours', now() - interval '20 hours'),
    (e_kallang, arjun,  'yes', null, now() - interval '19 hours', now() - interval '19 hours'),
    (e_kallang, mei,    'yes', 1,    now() - interval '5 hours',  now() - interval '5 hours'),
    (e_kopi, dev, 'yes', null, now() - interval '50 minutes', now() - interval '50 minutes'),
    (e_concert, mei, 'yes', null, now() - interval '1 day', now() - interval '1 day'),
    (e_supper, dev, 'yes', null, now() - interval '4 hours', now() - interval '4 hours'),
    (e_supper, mei, 'yes', null, now() - interval '3 hours', now() - interval '3 hours'),
    (e_hike, rachel, 'yes', null, now() - interval '5 hours', now() - interval '5 hours'),
    -- Last week's track night (past): Rachel and Dev went
    (e_past, rachel, 'yes', null, now() - interval '9 days', now() - interval '9 days'),
    (e_past, dev,    'yes', null, now() - interval '8 days', now() - interval '8 days');

  -- Track night album (Archive cards swipe through these after the cover)
  insert into public.media (event_id, uploader_id, type, url, created_at) values
    (e_past, mei,    'photo', 'https://picsum.photos/seed/evident-track-1/1080/1080', now() - interval '7 days'),
    (e_past, rachel, 'photo', 'https://picsum.photos/seed/evident-track-2/1080/1080', now() - interval '7 days' + interval '1 minute'),
    (e_past, rachel, 'photo', 'https://picsum.photos/seed/evident-track-3/1080/1080', now() - interval '7 days' + interval '2 minutes'),
    (e_past, dev,    'photo', 'https://picsum.photos/seed/evident-track-4/1080/1080', now() - interval '7 days' + interval '3 minutes');
  insert into public.event_invites (event_id, invitee_id, invited_by) values
    (e_kopi, dev, kopi), (e_supper, dev, rachel), (e_supper, mei, rachel);

  -- Guests going to events with questionnaires have answered them (required to RSVP).
  insert into public.rsvp_answers (rsvp_id, question_id, option_id, text_answer)
  select r.id, qq.id, o.id, null
  from public.rsvps r
  join public.event_questions qq on qq.event_id = r.event_id and qq.type = 'mc'
  join public.event_question_options o on o.question_id = qq.id and o.label = 'Yes'
  where r.event_id = e_5k and r.status = 'yes';
  insert into public.rsvp_answers (rsvp_id, question_id, option_id, text_answer)
  select r.id, qq.id, null, '6:30/km, getting faster'
  from public.rsvps r
  join public.event_questions qq on qq.event_id = r.event_id and qq.type = 'short'
  where r.event_id = e_5k and r.status = 'yes';
  insert into public.rsvp_answers (rsvp_id, question_id, option_id, text_answer)
  select r.id, qq.id, o.id, null
  from public.rsvps r
  join public.event_questions qq on qq.event_id = r.event_id
  join public.event_question_options o on o.question_id = qq.id and o.label = 'Nil'
  where r.event_id = e_kopi and r.status = 'yes';

  -- ── Involving the real account (skipped if it doesn't exist) ──────────
  if me is not null then
    insert into public.follows (follower_id, target_id, created_at) values
      (me, sundown, now() - interval '7 days'),
      (me, kopi, now() - interval '7 days'),
      (me, rachel, now() - interval '6 days'),
      (me, dev, now() - interval '6 days'),
      (me, mei, now() - interval '5 days'),
      (rachel, me, now() - interval '6 days'),
      (dev, me, now() - interval '5 days'),
      -- Arjun has asked you to be friends (Home → Friends: Accept / Decline);
      -- your request to Mei (above) is still waiting on her.
      (arjun, me, now() - interval '1 hour')
    on conflict do nothing;

    -- RSVP deadlines for the invite-card banner: the concert closes in ~20 hours
    -- (urgent), the 5k in ~1.5 days.
    update public.events set rsvp_by = now() + interval '20 hours' where id = e_concert;
    update public.events set rsvp_by = now() + interval '36 hours' where id = e_5k;

    -- Invites waiting on Home → Invites
    insert into public.event_invites (event_id, invitee_id, invited_by) values
      (e_kopi, me, kopi),
      (e_supper, me, rachel),
      (e_concert, me, hall),
      -- Invited by a guest, not the host: Rachel is going to Sundown's 5k
      (e_5k, me, rachel),
      -- Dev's hike, passed on by Rachel (a guest who's going)
      (e_hike, me, rachel),
      -- Kallang is full: accepting puts you on the waitlist
      (e_kallang, me, arjun)
    on conflict do nothing;

    -- More invites, each showing something different on the invite card
    insert into public.events (id, host_id, title, description, date_time, ends_at, rsvp_by, location,
                               cover_image, capacity, visibility, status, created_at) values
      -- private, RSVP closes in 3 days, no friends going
      (e_pottery, mei, 'Pottery taster', 'Two hours on the wheel. Clay and aprons provided; you keep one piece.',
       date_trunc('day', now()) + interval '7 days 14 hours', date_trunc('day', now()) + interval '7 days 16 hours',
       now() + interval '3 days', 'Tiong Bahru Clay Studio',
       'https://picsum.photos/seed/evident-pottery/1000/1000', 8, 'private', 'published', now() - interval '30 minutes'),
      -- public, several friends going, invited by a guest
      (e_hawker, rachel, 'Hawker crawl: Old Airport Road', 'Six stalls, one stomach. Bring cash and an appetite.',
       date_trunc('day', now()) + interval '4 days 18 hours', null, null, 'Old Airport Road Food Centre',
       'https://picsum.photos/seed/evident-hawker/1000/1000', null, 'public', 'published', now() - interval '2 hours'),
      -- org event with a questionnaire, RSVP closes in ~10 hours (red banner)
      (e_cleanup, sundown, 'Beach cleanup + breakfast', 'We bring bags and grabbers. Breakfast on us after.',
       date_trunc('day', now()) + interval '3 days 7 hours', date_trunc('day', now()) + interval '3 days 10 hours',
       now() + interval '10 hours', 'East Coast Park Area D',
       'https://picsum.photos/seed/evident-cleanup/1000/1000', 30, 'public', 'published', now() - interval '45 minutes'),
      -- RSVP-by already passed (card shows "RSVPs have closed")
      (e_quiz, hall, 'Hall quiz night', 'Teams of four. Prizes for first place and best team name.',
       date_trunc('day', now()) + interval '2 days 20 hours', null,
       now() - interval '2 hours', 'Hall common lounge',
       'https://picsum.photos/seed/evident-quiz/1000/1000', null, 'public', 'published', now() - interval '3 days');

    insert into public.event_questions (event_id, position, text, type, important)
      values (e_cleanup, 0, 'Any allergies or medical conditions we should know about?', 'short', true);
    insert into public.event_questions (event_id, position, text, type) values (e_cleanup, 1, 'Staying for breakfast?', 'mc') returning id into q;
    insert into public.event_question_options (question_id, position, label) values (q, 0, 'Yes'), (q, 1, 'No');

    insert into public.rsvps (event_id, user_id, status, created_at, updated_at) values
      (e_hawker, dev, 'yes', now() - interval '90 minutes', now() - interval '90 minutes'),
      (e_hawker, mei, 'yes', now() - interval '80 minutes', now() - interval '80 minutes'),
      (e_hawker, arjun, 'yes', now() - interval '70 minutes', now() - interval '70 minutes'),
      (e_quiz, mei, 'yes', now() - interval '2 days', now() - interval '2 days'),
      -- You went to last week's track night too (shows in your Archive with its album)
      (e_past, me, 'yes', now() - interval '8 days', now() - interval '8 days');

    insert into public.event_invites (event_id, invitee_id, invited_by, created_at) values
      (e_pottery, me, mei, now() - interval '25 minutes'),
      (e_hawker, me, dev, now() - interval '60 minutes'),
      (e_cleanup, me, sundown, now() - interval '40 minutes'),
      (e_quiz, me, hall, now() - interval '3 days')
    on conflict do nothing;

    -- Fake guests on the real account's newest published event
    select id into my_event from public.events
      where host_id = me and status = 'published' order by created_at desc limit 1;
    if my_event is not null then
      insert into public.rsvps (event_id, user_id, status, created_at, updated_at) values
        (my_event, rachel, 'yes',   now() - interval '1 hour',  now() - interval '1 hour'),
        (my_event, arjun,  'yes',   now() - interval '2 hours', now() - interval '2 hours'),
        (my_event, dev,    'no',    now() - interval '3 hours', now() - interval '3 hours')
      on conflict do nothing;
      insert into public.event_invites (event_id, invitee_id, invited_by)
        values (my_event, mei, me), (my_event, rachel, me)
      on conflict do nothing;

      -- Their questionnaire answers, so the host's Responses screen has data:
      -- Rachel picks an allergy option if there is one (detail "Peanuts"), else the
      -- first option; Arjun picks the last option. Diet/allergy questions are marked
      -- important so the "Needs attention" flag shows.
      update public.event_questions set important = true
        where event_id = my_event and text ~* 'diet|allerg';
      insert into public.rsvp_answers (rsvp_id, question_id, option_id, text_answer)
      select r.id, q.id, o.id, case when o.label ~* 'allerg' then 'Peanuts' end
      from public.rsvps r
      join public.event_questions q on q.event_id = r.event_id and q.type in ('mc', 'check')
      join lateral (
        select oo.id, oo.label from public.event_question_options oo
        where oo.question_id = q.id
        order by case when r.user_id = rachel then (oo.label ~* 'allerg')::int else 0 end desc,
                 case when r.user_id = rachel then oo.position else -oo.position end
        limit 1
      ) o on true
      where r.event_id = my_event and r.status = 'yes';
      insert into public.rsvp_answers (rsvp_id, question_id, option_id, text_answer)
      select r.id, q.id, null, case when r.user_id = rachel then 'Can bring a speaker' else 'Nil' end
      from public.rsvps r
      join public.event_questions q on q.event_id = r.event_id and q.type = 'short'
      where r.event_id = my_event and r.status = 'yes';
    end if;
  end if;

  -- ── Every other real account (e.g. a cofounder): friends, follows, a pending
  --    request and a few invites, so their Home isn't empty. Real↔real friendships
  --    are left as they are (fake accounts are the only ones deleted above).
  for other in
    select id from public.users
    where id::text not like 'f0000000-0000-4000-8000-%' and id is distinct from me and onboarded_at is not null
  loop
    insert into public.follows (follower_id, target_id, created_at) values
      (other, sundown, now() - interval '7 days'),
      (other, kopi, now() - interval '7 days'),
      (other, rachel, now() - interval '6 days'),
      (other, mei, now() - interval '6 days'),
      (rachel, other, now() - interval '6 days'),
      (mei, other, now() - interval '5 days'),
      -- Dev has asked them to be friends (Home → Friends: Accept / Decline)
      (dev, other, now() - interval '2 hours')
    on conflict do nothing;
    insert into public.event_invites (event_id, invitee_id, invited_by)
    select v.event_id, other, v.invited_by
    from (values (e_kopi, kopi), (e_supper, rachel), (e_concert, hall), (e_5k, rachel),
                 (e_hike, rachel), (e_kallang, arjun), (e_pottery, mei), (e_hawker, dev),
                 (e_cleanup, sundown), (e_quiz, hall)) v(event_id, invited_by)
    where exists (select 1 from public.events e where e.id = v.event_id)
    on conflict do nothing;
    insert into public.rsvps (event_id, user_id, status, created_at, updated_at)
    values (e_past, other, 'yes', now() - interval '8 days', now() - interval '8 days')
    on conflict do nothing;
  end loop;

  -- ── Archive: past events (posts with albums + who went) for real accounts ──
  -- Hosted by test accounts; you (and the cofounder) went. (Rachel stays off Hall's events:
  -- the tests need Hall to share nothing with her.) Plus one hosted by each
  -- of you, whose guests' photos wait for your review.
  insert into public.events (id, host_id, title, description, date_time, ends_at, location, location_lat, location_lng,
                             cover_image, capacity, visibility, status, created_at) values
    (a_swim, sundown, 'Sentosa sunset swim', 'Easy 1 km swim, then satay by the beach.',
     date_trunc('day', now()) - interval '20 days' + interval '18 hours', date_trunc('day', now()) - interval '20 days' + interval '21 hours',
     'Siloso Beach', 1.2557, 103.8128, 'https://picsum.photos/seed/evident-swim/1000/1000', null, 'public', 'published', now() - interval '30 days'),
    (a_kopi, kopi, 'Kopi cupping at Tiong Bahru', 'Six kopi, one verdict.',
     date_trunc('day', now()) - interval '13 days' + interval '15 hours', null,
     'Tiong Bahru Market', 1.2853, 103.8320, 'https://picsum.photos/seed/evident-cupping/1000/1000', 12, 'public', 'published', now() - interval '20 days'),
    (a_mooncake, hall, 'Hall mooncake night', 'Lanterns, mooncakes and a very long game of charades.',
     date_trunc('day', now()) - interval '45 days' + interval '19 hours', null,
     'Hall common lounge', 1.2966, 103.7764, 'https://picsum.photos/seed/evident-mooncake/1000/1000', null, 'public', 'published', now() - interval '55 days'),
    (a_camp, hall, 'Orientation camp', 'Two days of games, a night walk and far too little sleep.',
     date_trunc('day', now()) - interval '62 days' + interval '9 hours', date_trunc('day', now()) - interval '61 days' + interval '17 hours',
     'NUS University Town', 1.3043, 103.7735, 'https://picsum.photos/seed/evident-camp/1000/1000', 80, 'public', 'published', now() - interval '80 days');

  insert into public.rsvps (event_id, user_id, status, created_at, updated_at)
  select v.e, v.u, 'yes', now() - interval '60 days', now() - interval '60 days'
  from (values (a_swim, rachel), (a_swim, dev), (a_kopi, arjun), (a_kopi, mei), (a_mooncake, mei),
               (a_mooncake, arjun), (a_camp, mei), (a_camp, dev), (a_camp, arjun)) v(e, u)
  on conflict do nothing;
  insert into public.media (event_id, uploader_id, type, url, created_at)
  select v.e, v.u, 'photo', 'https://picsum.photos/seed/evident-' || v.k || '/1080/1080', now() - interval '10 days'
  from (values (a_swim, sundown, 'swim-1'), (a_swim, rachel, 'swim-2'), (a_swim, dev, 'swim-3'), (a_swim, rachel, 'swim-4'),
               (a_kopi, kopi, 'cupping-1'), (a_kopi, mei, 'cupping-2'), (a_kopi, arjun, 'cupping-3'),
               (a_mooncake, hall, 'mooncake-1'), (a_mooncake, mei, 'mooncake-2'),
               (a_camp, hall, 'camp-1'), (a_camp, mei, 'camp-2'), (a_camp, dev, 'camp-3'), (a_camp, arjun, 'camp-4'),
               (a_camp, mei, 'camp-5')) v(e, u, k);
  -- Hosts have already looked at these.
  update public.media set reviewed_at = created_at where event_id in (a_swim, a_kopi, a_mooncake, a_camp);

  -- Real accounts went to all four.
  insert into public.rsvps (event_id, user_id, status, created_at, updated_at)
  select e.id, u.id, 'yes', now() - interval '60 days', now() - interval '60 days'
  from (values (a_swim), (a_kopi), (a_mooncake), (a_camp)) e(id)
  cross join (select id from public.users where id::text not like 'f0000000-0000-4000-8000-%' and onboarded_at is not null) u
  on conflict do nothing;

  -- One past event hosted by Isaac, and one by the cofounder (each with the other going).
  if me is not null then
    insert into public.events (id, host_id, title, description, date_time, ends_at, location, location_lat, location_lng,
                               cover_image, capacity, visibility, status, created_at) values
      (a_isaac, me, 'MacRitchie treetop walk', 'Treetop bridge, then prata at Thomson.',
       date_trunc('day', now()) - interval '9 days' + interval '8 hours', date_trunc('day', now()) - interval '9 days' + interval '12 hours',
       'MacRitchie Reservoir', 1.3448, 103.8238, 'https://picsum.photos/seed/evident-treetop/1000/1000', 15, 'public', 'published', now() - interval '15 days');
    insert into public.rsvps (event_id, user_id, status, created_at, updated_at)
    select a_isaac, v.u, 'yes', now() - interval '12 days', now() - interval '12 days'
    from (values (rachel), (dev), (first_other)) v(u) where v.u is not null
    on conflict do nothing;
    -- Guests' photos waiting for Isaac's review (Home → Friends: "added photos to …").
    insert into public.media (event_id, uploader_id, type, url, created_at) values
      (a_isaac, me, 'photo', 'https://picsum.photos/seed/evident-treetop-1/1080/1080', now() - interval '8 days'),
      (a_isaac, rachel, 'photo', 'https://picsum.photos/seed/evident-treetop-2/1080/1080', now() - interval '3 hours'),
      (a_isaac, dev, 'photo', 'https://picsum.photos/seed/evident-treetop-3/1080/1080', now() - interval '2 hours');
  end if;
  if first_other is not null then
    insert into public.events (id, host_id, title, description, date_time, ends_at, location, location_lat, location_lng,
                               cover_image, capacity, visibility, status, created_at) values
      (a_other, first_other, 'Board games night', 'Catan, Codenames and whoever loses buys bubble tea.',
       date_trunc('day', now()) - interval '5 days' + interval '19 hours', date_trunc('day', now()) - interval '5 days' + interval '23 hours',
       'The Mind Cafe, Bugis', 1.2990, 103.8559, 'https://picsum.photos/seed/evident-boardgames/1000/1000', 8, 'private', 'published', now() - interval '12 days');
    insert into public.event_invites (event_id, invitee_id, invited_by)
    select a_other, v.u, first_other from (values (me), (mei), (arjun)) v(u) where v.u is not null
    on conflict do nothing;
    insert into public.rsvps (event_id, user_id, status, created_at, updated_at)
    select a_other, v.u, 'yes', now() - interval '8 days', now() - interval '8 days'
    from (values (me), (mei), (arjun)) v(u) where v.u is not null
    on conflict do nothing;
    insert into public.media (event_id, uploader_id, type, url, created_at) values
      (a_other, first_other, 'photo', 'https://picsum.photos/seed/evident-boardgames-1/1080/1080', now() - interval '4 days'),
      (a_other, mei, 'photo', 'https://picsum.photos/seed/evident-boardgames-2/1080/1080', now() - interval '90 minutes'),
      (a_other, arjun, 'photo', 'https://picsum.photos/seed/evident-boardgames-3/1080/1080', now() - interval '1 hour');
  end if;

  -- ── Map spots for the Planner map (approximate real places) ───────────
  update public.events e set location_lat = v.lat, location_lng = v.lng
  from (values
    (e_5k, 1.3013, 103.9126), (e_kallang, 1.3043, 103.8746), (e_kopi, 1.2847, 103.8270),
    (e_concert, 1.3016, 103.7716), (e_supper, 1.3962, 103.8742), (e_hike, 1.2843, 103.7909),
    (e_past, 1.3554, 103.8516), (e_pottery, 1.2849, 103.8318), (e_hawker, 1.3077, 103.8853),
    (e_cleanup, 1.3048, 103.9312), (e_quiz, 1.2966, 103.7764)
  ) v(id, lat, lng)
  where e.id = v.id;

  -- Test events join straight away (host approval is tested on its own).
  update public.events set approve_guests = false where id::text like 'fe000000-%';
end $$;

select json_build_object(
  'fake_accounts', (select count(*) from public.users where id::text like 'f0000000-0000-4000-8000-%'),
  'fake_events', (select count(*) from public.events where id::text like 'fe000000-0000-4000-8000-%'),
  'rsvps', (select count(*) from public.rsvps r where r.user_id::text like 'f0000000-0000-4000-8000-%'),
  'invites_to_you', (select count(*) from public.event_invites i join auth.users u on u.id = i.invitee_id where u.email = 'serjanling03@gmail.com')
) as result;
