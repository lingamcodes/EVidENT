-- Sample data for the App Store reviewer's account.
--
-- Run in the Supabase SQL editor of the PRODUCTION project (paste the whole file, Run).
-- First create both accounts through the app (or the website) and finish onboarding:
--   • the reviewer:   username appreview  (the log-in you give Apple)
--   • the demo host:  username evloredemo (a second account that invites the reviewer)
-- Safe to run again (e.g. before each submission): it deletes and remakes ONLY the events
-- hosted by these two accounts, so the dates stay in the future. Everything is PRIVATE,
-- so real users never see it in Explore or search results. Touches no one else.

do $$
declare
  reviewer_name constant text := 'appreview';
  demo_name constant text := 'evloredemo';
  reviewer uuid;
  demo uuid;
  e_welcome uuid := gen_random_uuid();
  e_picnic uuid := gen_random_uuid();
  e_walk uuid := gen_random_uuid();
  e_study uuid := gen_random_uuid();
  e_draft uuid := gen_random_uuid();
  q uuid;
  r uuid;
  day constant date := (now() at time zone 'Asia/Singapore')::date;
  -- A time of day in Singapore, n days from today.
  at_sgt text := 'Asia/Singapore';
begin
  select id into reviewer from public.users where username = reviewer_name;
  select id into demo from public.users where username = demo_name;
  if reviewer is null or demo is null then
    raise exception 'Create both accounts in the app first (usernames % and %)', reviewer_name, demo_name;
  end if;
  if (select count(*) from public.events where host_id in (reviewer, demo)) > 20 then
    raise exception 'These accounts host more than 20 events. Check the usernames before running this.';
  end if;

  -- Start clean: only events hosted by the two review accounts.
  delete from public.events where host_id in (reviewer, demo);

  update public.users set bio = 'Demo club for trying Evlore.', city = 'Singapore' where id = demo;

  -- Friends (asking someone who asked you accepts it).
  delete from public.follows where (follower_id, target_id) in ((reviewer, demo), (demo, reviewer));
  insert into public.follows (follower_id, target_id) values (demo, reviewer);
  insert into public.follows (follower_id, target_id) values (reviewer, demo);

  insert into public.events (id, host_id, title, description, date_time, ends_at, rsvp_by, location,
                             cover_image, capacity, visibility, status, approve_guests, cost) values
    -- Invited, not replied yet, with a questionnaire: try replying.
    (e_welcome, demo, 'Welcome drinks',
     'Meet the club before term starts. Drinks and snacks on us.',
     ((day + 3) + time '19:00') at time zone at_sgt, ((day + 3) + time '21:30') at time zone at_sgt,
     ((day + 2) + time '23:00') at time zone at_sgt, 'Tiong Bahru Community Centre',
     'https://picsum.photos/seed/evlore-review-welcome/1000/1000', 40, 'private', 'published', false, null),
    -- Going, with How to pay and a host update.
    (e_picnic, demo, 'Weekend picnic',
     'Bring a mat. We will share food, so bring something small if you can.',
     ((day + 6) + time '10:00') at time zone at_sgt, ((day + 6) + time '13:00') at time zone at_sgt,
     null, 'Botanic Gardens, Palm Valley',
     'https://picsum.photos/seed/evlore-review-picnic/1000/1000', null, 'private', 'published', false, 10),
    -- Went last week: shows in the Archive.
    (e_walk, demo, 'Night walk',
     'A slow walk along the river, then supper.',
     ((day - 7) + time '20:00') at time zone at_sgt, ((day - 7) + time '22:00') at time zone at_sgt,
     null, 'Clarke Quay',
     'https://picsum.photos/seed/evlore-review-walk/1000/1000', null, 'private', 'published', false, null),
    -- Hosted by the reviewer: the guest list, answers and host tools.
    (e_study, reviewer, 'Study group',
     'Revision for finals. Bring your notes.',
     ((day + 4) + time '14:00') at time zone at_sgt, ((day + 4) + time '17:00') at time zone at_sgt,
     null, 'Central Library, Level 3',
     'https://picsum.photos/seed/evlore-review-study/1000/1000', 12, 'private', 'published', true, null),
    -- A draft only the reviewer sees.
    (e_draft, reviewer, 'Movie night', null,
     ((day + 9) + time '20:00') at time zone at_sgt, null, null, null,
     null, null, 'private', 'draft', true, null);

  -- Questionnaires
  insert into public.event_questions (event_id, position, text, type) values (e_welcome, 0, 'Any dietary needs?', 'check') returning id into q;
  insert into public.event_question_options (question_id, position, label)
    values (q, 0, 'Vegetarian'), (q, 1, 'Halal'), (q, 2, 'Allergies'), (q, 3, 'None');
  insert into public.event_questions (event_id, position, text, type) values (e_welcome, 1, 'Which year are you in?', 'short');

  insert into public.event_questions (event_id, position, text, type) values (e_study, 0, 'Which module are you revising?', 'short') returning id into q;

  -- How to pay (details only; no QR photo).
  insert into public.event_payments (event_id, details)
    values (e_picnic, 'PayNow $10 to the demo club (sample details for review, nothing is charged).');

  -- Invites and replies
  insert into public.event_invites (event_id, invitee_id, invited_by) values
    (e_welcome, reviewer, demo), (e_picnic, reviewer, demo), (e_walk, reviewer, demo), (e_study, demo, reviewer);
  insert into public.rsvps (event_id, user_id, status) values
    (e_picnic, reviewer, 'yes'), (e_walk, reviewer, 'yes');
  insert into public.rsvps (event_id, user_id, status) values (e_study, demo, 'yes') returning id into r;
  insert into public.rsvp_answers (rsvp_id, question_id, text_answer) values (r, q, 'Statistics');

  -- A host update on the picnic (the reviewer gets it as a notification).
  insert into public.announcements (event_id, posted_by, content)
    values (e_picnic, demo, 'We are by the big rain tree near the lake. Look for the orange mat!');
end $$;
