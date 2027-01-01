-- Extra open invites for screenshots (App Store).
--
-- Run in the Supabase SQL editor of the PRODUCTION project (paste the whole file, Run).
-- Needs the two review accounts (appreview and evloredemo, see review-data.sql).
-- Gives `invitee_name` five invites it hasn't replied to yet, from the other review account.
-- To put them on the other account instead, swap the two names below.
-- Everything is PRIVATE, so real users never see it. Safe to run again: it first deletes
-- only these five events (by title) hosted by the inviting account. Touches no one else.
-- review-data.sql removes them too (it remakes every event these two accounts host).

do $$
declare
  invitee_name constant text := 'evloredemo';
  host_name constant text := 'appreview';
  invitee uuid;
  host uuid;
  titles constant text[] := array['Board games night', 'Sunrise hike', 'Pottery workshop',
                                  'Beach clean-up', 'Karaoke after exams'];
  day constant date := (now() at time zone 'Asia/Singapore')::date;
  sgt constant text := 'Asia/Singapore';
  e uuid;
  q uuid;
begin
  select id into invitee from public.users where username = invitee_name;
  select id into host from public.users where username = host_name;
  if invitee is null or host is null then
    raise exception 'Create both accounts in the app first (usernames % and %)', invitee_name, host_name;
  end if;
  if (select count(*) from public.events where host_id = host) > 20 then
    raise exception 'The host account has more than 20 events. Check the usernames before running this.';
  end if;

  delete from public.events where host_id = host and title = any (titles);

  -- 1. Board games, RSVPs close tomorrow night.
  insert into public.events (host_id, title, description, date_time, ends_at, rsvp_by, location,
                             cover_image, capacity, visibility, status, approve_guests)
  values (host, titles[1], 'Catan, Codenames and snacks. Beginners welcome.',
          ((day + 2) + time '19:30') at time zone sgt, ((day + 2) + time '23:00') at time zone sgt,
          ((day + 1) + time '22:00') at time zone sgt, 'Hall 5 Common Room',
          'https://picsum.photos/seed/evlore-review-games/1000/1000', 16, 'private', 'published', false)
  returning id into e;
  insert into public.event_invites (event_id, invitee_id, invited_by) values (e, invitee, host);

  -- 2. Sunrise hike, with a question.
  insert into public.events (host_id, title, description, date_time, ends_at, rsvp_by, location,
                             cover_image, capacity, visibility, status, approve_guests)
  values (host, titles[2], 'An easy climb to catch the sunrise, then breakfast nearby.',
          ((day + 5) + time '06:00') at time zone sgt, ((day + 5) + time '09:00') at time zone sgt,
          null, 'Bukit Timah Nature Reserve',
          'https://picsum.photos/seed/evlore-review-hike/1000/1000', 20, 'private', 'published', false)
  returning id into e;
  insert into public.event_invites (event_id, invitee_id, invited_by) values (e, invitee, host);
  insert into public.event_questions (event_id, position, text, type)
    values (e, 0, 'Do you need a ride to the start?', 'mc') returning id into q;
  insert into public.event_question_options (question_id, position, label)
    values (q, 0, 'Yes please'), (q, 1, 'No, I''ll make my own way');

  -- 3. Pottery, with a price (How to pay shows to guests going).
  insert into public.events (host_id, title, description, date_time, ends_at, rsvp_by, location,
                             cover_image, capacity, visibility, status, approve_guests, cost)
  values (host, titles[3], 'Make your own cup. Clay and firing included.',
          ((day + 8) + time '14:00') at time zone sgt, ((day + 8) + time '16:30') at time zone sgt,
          ((day + 6) + time '23:00') at time zone sgt, 'Tanjong Pagar Studio',
          'https://picsum.photos/seed/evlore-review-pottery/1000/1000', 10, 'private', 'published', false, 25)
  returning id into e;
  insert into public.event_invites (event_id, invitee_id, invited_by) values (e, invitee, host);
  insert into public.event_payments (event_id, details)
    values (e, 'PayNow $25 to the host (sample details for review, nothing is charged).');

  -- 4. Beach clean-up.
  insert into public.events (host_id, title, description, date_time, ends_at, rsvp_by, location,
                             cover_image, capacity, visibility, status, approve_guests)
  values (host, titles[4], 'Gloves and bags provided. Lunch after.',
          ((day + 11) + time '09:00') at time zone sgt, ((day + 11) + time '12:00') at time zone sgt,
          null, 'East Coast Park, Area C',
          'https://picsum.photos/seed/evlore-review-beach/1000/1000', null, 'private', 'published', false)
  returning id into e;
  insert into public.event_invites (event_id, invitee_id, invited_by) values (e, invitee, host);

  -- 5. Karaoke.
  insert into public.events (host_id, title, description, date_time, ends_at, rsvp_by, location,
                             cover_image, capacity, visibility, status, approve_guests)
  values (host, titles[5], 'Three hours booked. Come for one song or all of them.',
          ((day + 14) + time '20:00') at time zone sgt, ((day + 14) + time '23:00') at time zone sgt,
          null, 'Teo Heng KTV, Bugis',
          'https://picsum.photos/seed/evlore-review-karaoke/1000/1000', 12, 'private', 'published', false)
  returning id into e;
  insert into public.event_invites (event_id, invitee_id, invited_by) values (e, invitee, host);
end $$;
