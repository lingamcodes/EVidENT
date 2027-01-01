-- Public sample events for Explore screenshots (App Store).
--
-- Run in the Supabase SQL editor of the PRODUCTION project (paste the whole file, Run).
-- Needs the two review accounts (see review-data.sql).
-- ⚠ These are PUBLIC: every signed-in person sees them in Explore and search while they exist.
--   Take the screenshots, then run remove-explore-events.sql to take them down.
-- Hosted by `host_name`, so for `viewer_name` they show under "For you" (a friend hosts them).
-- Safe to run again: it first deletes only these events (by title) hosted by `host_name`.

do $$
declare
  viewer_name constant text := 'evloredemo';
  host_name constant text := 'appreview';
  viewer uuid;
  host uuid;
  day constant date := (now() at time zone 'Asia/Singapore')::date;
  -- The coming Saturday (today if it is Saturday).
  sat constant date := day + ((6 - extract(dow from day)::int + 7) % 7);
  sgt constant text := 'Asia/Singapore';
  titles constant text[] := array['Sunset frisbee', 'Hawker crawl', 'Open mic night', 'Bouldering for beginners',
                                  'Pottery taster', 'CV clinic', 'Dragon boat try-out', 'Lantern walk'];
  e uuid;
begin
  select id into viewer from public.users where username = viewer_name;
  select id into host from public.users where username = host_name;
  if viewer is null or host is null then
    raise exception 'Create both accounts in the app first (usernames % and %)', viewer_name, host_name;
  end if;
  if (select count(*) from public.events where host_id = host) > 30 then
    raise exception 'The host account has more than 30 events. Check the usernames before running this.';
  end if;

  delete from public.events where host_id = host and title = any (titles);

  insert into public.events (host_id, title, description, date_time, ends_at, location, cover_image,
                             capacity, visibility, status, approve_guests, categories, tags, cost) values
    (host, titles[1], 'Casual ultimate frisbee as the sun goes down. All levels, discs provided.',
     (sat + time '17:30') at time zone sgt, (sat + time '19:30') at time zone sgt, 'Marina Barrage lawn',
     'https://picsum.photos/seed/evlore-explore-frisbee/1000/1000', 30, 'public', 'published', false,
     array['sports', 'outdoors'], array['beginner friendly'], null),
    (host, titles[2], 'Five stalls, one evening. We split every dish so you can try them all.',
     (day + 2 + time '18:30') at time zone sgt, (day + 2 + time '21:00') at time zone sgt, 'Maxwell Food Centre',
     'https://picsum.photos/seed/evlore-explore-hawker/1000/1000', 12, 'public', 'published', false,
     array['food', 'social'], array['makan'], 15),
    (host, titles[3], 'Sing, play or read something you wrote. Sign up on the night.',
     (day + 4 + time '20:00') at time zone sgt, (day + 4 + time '23:00') at time zone sgt, 'The Projector, Golden Mile',
     'https://picsum.photos/seed/evlore-explore-openmic/1000/1000', null, 'public', 'published', false,
     array['music', 'arts'], array['open mic'], null),
    (host, titles[4], 'Shoes and chalk included. An instructor shows you the basics first.',
     (sat + 1 + time '10:00') at time zone sgt, (sat + 1 + time '12:00') at time zone sgt, 'Boulder Planet, Sembawang',
     'https://picsum.photos/seed/evlore-explore-boulder/1000/1000', 10, 'public', 'published', false,
     array['sports'], array['beginner friendly'], 20),
    (host, titles[5], 'Two hours on the wheel. Take home what you make.',
     (day + 6 + time '14:00') at time zone sgt, (day + 6 + time '16:00') at time zone sgt, 'Tanjong Pagar Studio',
     'https://picsum.photos/seed/evlore-explore-pottery/1000/1000', 8, 'public', 'published', false,
     array['arts'], array['workshop'], 35),
    (host, titles[6], 'Bring your CV. Seniors and alumni give feedback one to one.',
     (day + 3 + time '19:00') at time zone sgt, (day + 3 + time '21:00') at time zone sgt, 'NUS Central Library, Level 4',
     'https://picsum.photos/seed/evlore-explore-cv/1000/1000', 25, 'public', 'published', false,
     array['career', 'study'], array['internships'], null),
    (host, titles[7], 'Try paddling with the team. No experience needed, just be able to swim.',
     (day + 9 + time '08:00') at time zone sgt, (day + 9 + time '10:30') at time zone sgt, 'Kallang Water Sports Centre',
     'https://picsum.photos/seed/evlore-explore-dragonboat/1000/1000', 20, 'public', 'published', false,
     array['sports', 'outdoors'], array['try-out'], null),
    (host, titles[8], 'A slow walk through the lantern displays, then dessert.',
     (day + 12 + time '19:30') at time zone sgt, (day + 12 + time '21:30') at time zone sgt, 'Gardens by the Bay',
     'https://picsum.photos/seed/evlore-explore-lantern/1000/1000', null, 'public', 'published', false,
     array['culture', 'outdoors'], array['festival'], null);
end $$;
