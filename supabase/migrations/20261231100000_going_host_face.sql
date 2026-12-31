-- Home "You're going" cards show the organiser's face first (2026-12-31): add the host's id and
-- profile photo. Same rows and rules as before; only two fields added (the result is json, so
-- older apps simply ignore them). host avatar_url is already readable by everyone (users grants).

create or replace function public.get_my_going()
returns json
language sql
stable
security definer
set search_path = ''
as $$
  with friends as materialized (
    select f.target_id as id
    from public.follows f
    where f.follower_id = (select auth.uid()) and f.status = 'accepted'
      and private.activity_visible(f.target_id)
  )
  select coalesce(json_agg(x order by x.date_time nulls last), '[]'::json)
  from (
    select e.id as event_id, e.title, e.date_time, e.ends_at, e.location, e.cover_image,
           h.id as host_id, h.name as host_name, h.username as host_username, h.avatar_url as host_avatar_url,
           r.waitlist_position is not null as waitlisted,
           (select count(*) from public.rsvps g
            where g.event_id = e.id and g.status = 'yes' and g.waitlist_position is null) as going_count,
           (select count(*) from public.rsvps g
            join friends fr on fr.id = g.user_id
            where g.event_id = e.id and g.status = 'yes' and g.waitlist_position is null) as friends_going,
           coalesce((
             select json_agg(json_build_object('id', p.id, 'name', p.name, 'avatar_url', p.avatar_url))
             from (
               select fu.id, fu.name, fu.avatar_url
               from public.rsvps g
               join friends fr on fr.id = g.user_id
               join public.users fu on fu.id = g.user_id
               where g.event_id = e.id and g.status = 'yes' and g.waitlist_position is null
               order by g.updated_at desc
               limit 3
             ) p), '[]'::json) as friends_going_people
    from public.rsvps r
    join public.events e on e.id = r.event_id
    join public.users h on h.id = e.host_id
    where r.user_id = (select auth.uid())
      and r.status = 'yes'
      and e.status = 'published'
      and (coalesce(e.ends_at, e.date_time) is null or coalesce(e.ends_at, e.date_time) > now())
  ) x;
$$;
