-- Explore "For you", step 2 of 2 (step 1: 20261229120000_explore_faster). It was slow at scale: with 800 events, 1000 people and 12,000 RSVPs (the
-- scale test, scripts/dev-seed/scale-test.sql) it took about 2.8 s. Two causes:
--  1. "friends going" checked private.activity_visible() for every guest of every candidate
--     event (thousands of calls) before checking whether the guest was a friend. Now your
--     visible friends are worked out once (the `friends` list) and guests are matched to it.
--  2. The "past" list (your recent events, for "because you went to …") was worked out again
--     for every candidate event; MATERIALIZED makes it run once.
-- Same results as before: a friend counts when you follow them (accepted) and their activity
-- is visible to you.

create or replace function public.get_explore_events(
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
  friends as materialized (
    select f.target_id as id
    from public.follows f, me
    where f.follower_id = me.id and f.status = 'accepted' and private.activity_visible(f.target_id)
  ),
  past as materialized (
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
      and (not coalesce(p_free, false) or (coalesce(e.cost, 0) = 0
        and not exists (select 1 from public.event_payments p where p.event_id = e.id)))
      and (p_order <> 'score' or (
        e.host_id <> me.id
        and not exists (select 1 from public.rsvps r where r.event_id = e.id and r.user_id = me.id)
        -- Already invited: it's on Home under your invites, so don't suggest it again.
        and not exists (select 1 from public.event_invites i where i.event_id = e.id and i.invitee_id = me.id)))
    order by e.date_time
    limit 300
  ),
  scored as (
    select b.*,
      (select count(*) from public.rsvps r
        where r.event_id = b.id and r.status = 'yes' and r.waitlist_position is null) as going_count,
      (select count(*) from public.rsvps r
        join friends fr on fr.id = r.user_id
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
        join friends fr on fr.id = r.user_id
        join public.users u on u.id = r.user_id
        where r.event_id = o.id and r.status = 'yes' and r.waitlist_position is null
        order by r.updated_at desc
        limit 3
      ) x), '[]'::json),
    'host_followed', o.host_followed,
    -- Invited and not answered yet: Explore tags it "Invited".
    'invited', exists (select 1 from public.event_invites i
                       where i.event_id = o.id and i.invitee_id = (select id from me))
               and not exists (select 1 from public.rsvps r
                               where r.event_id = o.id and r.user_id = (select id from me)),
    'because', o.because
  ) order by o.rn), '[]'::json)
  from ordered o
  where o.rn <= least(greatest(coalesce(p_limit, 40), 1), 100);
$$;
