-- Explore: categories (fixed 12), hosts' own tags, cost to join, and the Explore queries.
--
-- categories: up to 3 of the fixed keys. The app ticks them from words in the title,
--   notes and place (src/lib/categories.ts); the host can change them.
-- tags: up to 3 of the host's own, lowercase, 1–24 characters.
-- cost: null = the host didn't say; 0 = Free; otherwise the amount in SGD. Information
--   only: nothing is collected in the app (PayNow was scrapped on 2026-12-15).
-- "For you" is rules-based (friends going, orgs you follow, categories of events you
--   went to), never AI, and only ever shows PUBLIC published events.

alter table public.events
  add column categories text[] not null default '{}',
  add column tags text[] not null default '{}',
  add column cost numeric(7, 2);

alter table public.events
  add constraint events_categories_check check (
    cardinality(categories) <= 3
    and categories <@ array['sports', 'food', 'outdoors', 'social', 'music', 'games', 'arts',
                            'study', 'volunteering', 'career', 'culture', 'faith']::text[]),
  add constraint events_tags_check check (
    cardinality(tags) <= 3
    and array_position(tags, null) is null
    and (cardinality(tags) = 0 or array_to_string(tags, '|')
         ~ '^[a-z0-9][a-z0-9 &+''-]{0,23}(\|[a-z0-9][a-z0-9 &+''-]{0,23})*$')),
  add constraint events_cost_check check (cost is null or (cost >= 0 and cost < 100000));

create index events_categories_idx on public.events using gin (categories);
create index events_tags_idx on public.events using gin (tags);

-- NOTE: column grants — new events columns must be added to these grants explicitly.
grant select (categories, tags, cost) on public.events to anon, authenticated;

-- Existing events: tag them once from their title and place (same word lists as the app;
-- notes aren't used here, to stay on the safe side). Up to 3, in the list's order.
with words(key, alt) as (values
    ('sports', 'sport|run|running|runner|jog|jogging|5k|10k|21k|marathon|gym|workout|fitness|yoga|pilates|hiit|football|soccer|futsal|basketball|badminton|volleyball|tennis|pickleball|frisbee|swim|swimming|cycling|bike|biking|climbing|bouldering|dodgeball|netball|rugby|hockey|table tennis|squash|dragon boat|kayak|kayaking|rowing|stadium|training'),
    ('food', 'food|dinner|lunch|breakfast|brunch|supper|makan|potluck|bbq|barbecue|kopi|coffee|cafe|prata|hawker|buffet|steamboat|hotpot|mookata|bake|baking|cook|cooking|snack|dessert|bubble tea|boba|pizza|sushi|ramen|ice cream|food court'),
    ('outdoors', 'outdoor|outdoors|hike|hiking|trek|trekking|trail|park|beach|picnic|camping|camp|nature|garden|botanic|reservoir|macritchie|east coast|sentosa|pulau ubin|sunrise|sunset|stargazing'),
    ('social', 'social|mixer|hangout|hang out|chill|meetup|meet up|party|gathering|icebreaker|bonding|welcome|orientation|freshmen|freshie|farewell|birthday|karaoke|ktv|drinks|catch up'),
    ('music', 'music|jam|concert|gig|band|choir|acapella|a cappella|orchestra|ensemble|open mic|dj|guitar|piano|string|singing|recital|jazz'),
    ('games', 'game|board game|boardgame|card|mahjong|poker|chess|quiz|trivia|esports|gaming|werewolf|escape room|bingo'),
    ('arts', 'art|craft|crafting|drawing|painting|sketch|sketching|pottery|ceramics|photography|photo walk|crochet|knitting|calligraphy|origami|design|dance|dancing'),
    ('study', 'study|talk|lecture|seminar|workshop|revision|exam|tutorial|book club|reading|panel|sharing session|webinar|coding|hackathon|debate|forum|class'),
    ('volunteering', 'volunteer|volunteering|charity|community service|cip|fundraiser|fundraising|donation|donate|cleanup|clean up|befriending|elderly|outreach'),
    ('career', 'career|internship|networking|resume|cv|interview|recruitment|job|industry|startup|founder|linkedin|career fair|mentorship|mentoring|alumni'),
    ('culture', 'culture|cultural|heritage|festival|deepavali|diwali|hari raya|chinese new year|cny|mid autumn|mooncake|christmas|lantern|language exchange|museum|exhibition|theatre|theater|movie night|film screening|international'),
    ('faith', 'faith|church|worship|prayer|pray|bible|fellowship|mosque|temple|christian|muslim|buddhist|hindu|catholic|mass|ramadan|iftar|cell group')
),
picked as (
  select e.id, (array_agg(w.key order by w.ord))[1:3] as cats
  from public.events e
  cross join lateral (
    select w.key, w.ord from (select key, alt, row_number() over () as ord from words) w
    where (' ' || trim(regexp_replace(lower(e.title || ' ' || coalesce(e.location, '')), '[^a-z0-9]+', ' ', 'g')) || ' ')
          ~ (' (' || w.alt || ')s? ')
  ) w
  group by e.id
)
update public.events e set categories = p.cats from picked p where p.id = e.id and e.categories = '{}';

create or replace function public.save_event(p_event jsonb, p_questions jsonb default '[]'::jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_event_id uuid := nullif(p_event ->> 'id', '')::uuid;
  question jsonb;
  v_question_id uuid;
  opt jsonb;
  v_option_id uuid;
  kept_questions uuid[] := '{}';
  -- "Place updated" for a changed link: only on events that were published before this save.
  v_was_published boolean := false;
  v_old_link text;
  v_new_link text := case when coalesce(p_event ->> 'location_type', 'place') = 'online'
                          then nullif(p_event ->> 'online_link', '') end;
  kept_options uuid[];
  q_pos integer := 0;
  o_pos integer;
begin
  if (select auth.uid()) is null then
    raise exception 'Sign in to save events';
  end if;

  if v_event_id is null then
    insert into public.events (
      host_id, title, description, date_time, ends_at, rsvp_by, location, map_link,
      location_lat, location_lng, location_type,
      cover_image, capacity, visibility, status, allow_guest_invites, approve_guests,
      categories, tags, cost
    ) values (
      (select auth.uid()),
      p_event ->> 'title',
      nullif(p_event ->> 'description', ''),
      nullif(p_event ->> 'date_time', '')::timestamptz,
      nullif(p_event ->> 'ends_at', '')::timestamptz,
      nullif(p_event ->> 'rsvp_by', '')::timestamptz,
      nullif(p_event ->> 'location', ''),
      nullif(p_event ->> 'map_link', ''),
      nullif(p_event ->> 'location_lat', '')::double precision,
      nullif(p_event ->> 'location_lng', '')::double precision,
      coalesce(nullif(p_event ->> 'location_type', ''), 'place'),
      nullif(p_event ->> 'cover_image', ''),
      nullif(p_event ->> 'capacity', '')::integer,
      coalesce(nullif(p_event ->> 'visibility', ''), 'public')::public.event_visibility,
      coalesce(nullif(p_event ->> 'status', ''), 'draft'),
      coalesce((p_event ->> 'allow_guest_invites')::boolean, false),
      coalesce((p_event ->> 'approve_guests')::boolean, true),
      coalesce((select array_agg(c) from jsonb_array_elements_text(p_event -> 'categories') c), '{}'),
      coalesce((select array_agg(t) from jsonb_array_elements_text(p_event -> 'tags') t), '{}'),
      nullif(p_event ->> 'cost', '')::numeric
    )
    returning id into v_event_id;
  else
    select status = 'published' into v_was_published
    from public.events where id = v_event_id and host_id = (select auth.uid());
    update public.events set
      title = p_event ->> 'title',
      description = nullif(p_event ->> 'description', ''),
      date_time = nullif(p_event ->> 'date_time', '')::timestamptz,
      ends_at = nullif(p_event ->> 'ends_at', '')::timestamptz,
      rsvp_by = nullif(p_event ->> 'rsvp_by', '')::timestamptz,
      location = nullif(p_event ->> 'location', ''),
      map_link = nullif(p_event ->> 'map_link', ''),
      location_lat = nullif(p_event ->> 'location_lat', '')::double precision,
      location_lng = nullif(p_event ->> 'location_lng', '')::double precision,
      location_type = coalesce(nullif(p_event ->> 'location_type', ''), 'place'),
      cover_image = nullif(p_event ->> 'cover_image', ''),
      capacity = nullif(p_event ->> 'capacity', '')::integer,
      visibility = coalesce(nullif(p_event ->> 'visibility', ''), 'public')::public.event_visibility,
      status = coalesce(nullif(p_event ->> 'status', ''), 'draft'),
      allow_guest_invites = coalesce((p_event ->> 'allow_guest_invites')::boolean, false),
      -- Not sent by older app versions: keep what it was.
      approve_guests = coalesce((p_event ->> 'approve_guests')::boolean, approve_guests),
      -- Older app versions don't send these: keep what they were.
      categories = case when p_event ? 'categories'
        then coalesce((select array_agg(c) from jsonb_array_elements_text(p_event -> 'categories') c), '{}')
        else categories end,
      tags = case when p_event ? 'tags'
        then coalesce((select array_agg(t) from jsonb_array_elements_text(p_event -> 'tags') t), '{}')
        else tags end,
      cost = case when p_event ? 'cost' then nullif(p_event ->> 'cost', '')::numeric else cost end,
      updated_at = now()
    where id = v_event_id and host_id = (select auth.uid());
    if not found then
      raise exception 'Event not found, or you are not its host';
    end if;
  end if;

  select url into v_old_link from public.event_links where event_id = v_event_id;
  if v_new_link is not null then
    insert into public.event_links (event_id, url) values (v_event_id, v_new_link)
    on conflict (event_id) do update set url = excluded.url, updated_at = now()
    where event_links.url is distinct from excluded.url;
  else
    delete from public.event_links where event_id = v_event_id;
  end if;
  if coalesce(v_was_published, false) and v_old_link is distinct from v_new_link then
    update public.events set location_updated_at = now() where id = v_event_id;
  end if;

  for question in select * from jsonb_array_elements(coalesce(p_questions, '[]'::jsonb)) loop
    v_question_id := null;
    if coalesce(question ->> 'id', '') ~ '^[0-9a-f-]{36}$' then
      update public.event_questions set
        position = q_pos,
        text = question ->> 'text',
        type = (question ->> 'type')::public.question_type,
        image_url = nullif(question ->> 'image_url', ''),
        important = coalesce((question ->> 'important')::boolean, false)
      where id = (question ->> 'id')::uuid and event_questions.event_id = v_event_id
      returning id into v_question_id;
    end if;
    if v_question_id is null then
      insert into public.event_questions (event_id, position, text, type, image_url, important)
      values (
        v_event_id, q_pos, question ->> 'text',
        (question ->> 'type')::public.question_type, nullif(question ->> 'image_url', ''),
        coalesce((question ->> 'important')::boolean, false)
      )
      returning id into v_question_id;
    end if;
    kept_questions := kept_questions || v_question_id;

    kept_options := '{}';
    o_pos := 0;
    for opt in select * from jsonb_array_elements(coalesce(question -> 'options', '[]'::jsonb)) loop
      v_option_id := null;
      if coalesce(opt ->> 'id', '') ~ '^[0-9a-f-]{36}$' then
        update public.event_question_options set position = o_pos, label = opt ->> 'label'
        where id = (opt ->> 'id')::uuid and event_question_options.question_id = v_question_id
        returning id into v_option_id;
      end if;
      if v_option_id is null then
        insert into public.event_question_options (question_id, position, label)
        values (v_question_id, o_pos, opt ->> 'label')
        returning id into v_option_id;
      end if;
      kept_options := kept_options || v_option_id;
      o_pos := o_pos + 1;
    end loop;
    delete from public.event_question_options
      where event_question_options.question_id = v_question_id
        and not (id = any (kept_options));

    q_pos := q_pos + 1;
  end loop;

  delete from public.event_questions
    where event_questions.event_id = v_event_id and not (id = any (kept_questions));

  return v_event_id;
end;
$$;

-- Tags already used on public events that start with what's typed (most used first).
create function public.get_popular_tags(p_prefix text, p_limit integer default 6)
returns table (tag text, uses bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select t, count(*)
  from public.events e, unnest(e.tags) t
  where e.status = 'published' and e.visibility = 'public'
    and length(trim(coalesce(p_prefix, ''))) > 0
    and starts_with(t, lower(trim(p_prefix)))
  group by t
  order by count(*) desc, t
  limit least(greatest(p_limit, 1), 20);
$$;
revoke execute on function public.get_popular_tags(text, integer) from public, anon;
grant execute on function public.get_popular_tags(text, integer) to authenticated;

-- Explore events: upcoming PUBLIC published events, filtered, with why each might suit you.
--   p_order: 'date' (soonest first), 'friends' (friends going / hosts you follow first),
--            'score' ("For you": only events with a reason, best first; skips your own
--            and ones you've already answered).
--   Each row: the event's card fields + going_count, friends_count, friends (≤ 3 faces of
--   people you follow who are going — same rule as get_event_social), host_followed, and
--   because (title of a past event you went to or hosted that shares a category).
create function public.get_explore_events(
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_categories text[] default '{}',
  p_tag text default null,
  p_free boolean default false,
  p_order text default 'date',
  p_limit integer default 40
)
returns json
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select (select auth.uid()) as id),
  past as (
    select e.title, e.categories, e.date_time
    from public.events e, me
    where me.id is not null and e.status = 'published' and e.date_time < now()
      and cardinality(e.categories) > 0
      and (e.host_id = me.id or exists (
        select 1 from public.rsvps r
        where r.event_id = e.id and r.user_id = me.id and r.status = 'yes' and r.waitlist_position is null))
      and not exists (
        select 1 from public.memories m where m.user_id = me.id and m.event_id = e.id and m.deleted)
    order by e.date_time desc
    limit 30
  ),
  base as (
    select e.id, e.title, e.date_time, e.ends_at, e.location, e.location_type, e.cover_image,
           e.categories, e.tags, e.cost, e.host_id
    from public.events e, me
    where me.id is not null
      and e.status = 'published' and e.visibility = 'public'
      and e.date_time >= greatest(coalesce(p_from, now()), now())
      and (p_to is null or e.date_time < p_to)
      and not public.is_blocked_between(me.id, e.host_id)
      and (coalesce(cardinality(p_categories), 0) = 0 or e.categories && p_categories)
      and (p_tag is null or lower(trim(p_tag)) = any (e.tags))
      and (not coalesce(p_free, false) or e.cost = 0)
      and (p_order <> 'score' or (
        e.host_id <> me.id
        and not exists (select 1 from public.rsvps r where r.event_id = e.id and r.user_id = me.id)))
    order by e.date_time
    limit 300
  ),
  scored as (
    select b.*,
      (select count(*) from public.rsvps r
        where r.event_id = b.id and r.status = 'yes' and r.waitlist_position is null) as going_count,
      (select count(*) from public.rsvps r
        join public.follows f on f.target_id = r.user_id and f.follower_id = (select id from me)
          and f.status = 'accepted' and private.activity_visible(r.user_id)
        where r.event_id = b.id and r.status = 'yes' and r.waitlist_position is null) as friends_count,
      exists (select 1 from public.follows f
        where f.follower_id = (select id from me) and f.target_id = b.host_id and f.status = 'accepted') as host_followed,
      (select p.title from past p where p.categories && b.categories order by p.date_time desc limit 1) as because
    from base b
  ),
  ranked as (
    select s.*,
      s.friends_count * 3 + case when s.host_followed then 4 else 0 end
        + case when s.because is not null then 2 else 0 end
        + least(s.going_count, 20) * 0.1 as score
    from scored s
  ),
  ordered as (
    select r.*, row_number() over (order by
      case when p_order = 'score' then r.score end desc nulls last,
      case when p_order = 'friends' then r.friends_count end desc nulls last,
      case when p_order = 'friends' then r.host_followed::int end desc nulls last,
      r.date_time, r.id) as rn
    from ranked r
    where p_order <> 'score' or r.score >= 1
  )
  select coalesce(json_agg(json_build_object(
    'id', o.id, 'title', o.title, 'date_time', o.date_time, 'ends_at', o.ends_at,
    'location', o.location, 'location_type', o.location_type, 'cover_image', o.cover_image,
    'categories', o.categories, 'tags', o.tags, 'cost', o.cost,
    'host', (select json_build_object('id', u.id, 'name', u.name, 'avatar_url', u.avatar_url)
             from public.users u where u.id = o.host_id),
    'going_count', o.going_count,
    'friends_count', o.friends_count,
    'friends', coalesce((
      select json_agg(json_build_object('id', x.id, 'name', x.name, 'avatar_url', x.avatar_url))
      from (
        select u.id, u.name, u.avatar_url
        from public.rsvps r
        join public.follows f on f.target_id = r.user_id and f.follower_id = (select id from me)
          and f.status = 'accepted' and private.activity_visible(r.user_id)
        join public.users u on u.id = r.user_id
        where r.event_id = o.id and r.status = 'yes' and r.waitlist_position is null
        order by r.updated_at desc
        limit 3
      ) x), '[]'::json),
    'host_followed', o.host_followed,
    'because', o.because
  ) order by o.rn), '[]'::json)
  from ordered o
  where o.rn <= least(greatest(coalesce(p_limit, 40), 1), 100);
$$;
revoke execute on function public.get_explore_events(timestamptz, timestamptz, text[], text, boolean, text, integer) from public, anon;
grant execute on function public.get_explore_events(timestamptz, timestamptz, text[], text, boolean, text, integer) to authenticated;

-- Orgs to follow, now with why: how many of your friends follow them, and what they
-- mostly host. Friends of yours who follow an org first, then newest.
drop function public.get_suggested_orgs(integer);
create function public.get_suggested_orgs(p_limit integer default 8)
returns table (id uuid, name text, username text, avatar_url text, bio text,
               account_type public.account_type, friends_follow bigint, top_category text)
language sql
stable
security definer
set search_path = ''
as $$
  select u.id, u.name, u.username, u.avatar_url, u.bio, u.account_type,
    (select count(*) from public.follows f
      join public.follows mine on mine.target_id = f.follower_id and mine.follower_id = (select auth.uid())
        and mine.status = 'accepted'
      join public.users fu on fu.id = f.follower_id and fu.account_type = 'individual'
      where f.target_id = u.id and f.status = 'accepted') as friends_follow,
    (select c from public.events e, unnest(e.categories) c
      where e.host_id = u.id and e.status = 'published' and e.visibility = 'public'
      group by c order by count(*) desc, c limit 1) as top_category
  from public.users u
  where (select auth.uid()) is not null
    and u.account_type = 'org'
    and u.onboarded_at is not null
    and u.id <> (select auth.uid())
    and not public.is_blocked_between((select auth.uid()), u.id)
    and not exists (
      select 1 from public.follows f
      where f.follower_id = (select auth.uid()) and f.target_id = u.id
    )
  order by friends_follow desc, u.created_at desc
  limit least(greatest(p_limit, 1), 50);
$$;
revoke execute on function public.get_suggested_orgs(integer) from public, anon;
grant execute on function public.get_suggested_orgs(integer) to authenticated;
