-- Archive posts show who went: overlapping faces + a count, like event cards.
-- "Went" = the host + guests confirmed going. Faces follow the event-page rule:
-- if you were there (host or confirmed going) you see everyone; otherwise only
-- people you follow / are friends with (and whose activity you may see, so a
-- private account's appearance shows only to people it follows back), plus the
-- host (shown on every event page anyway). Blocked pairs are always left out.
-- The count is everyone, like get_event_social's going_count.

create function private.event_went(p_event uuid)
returns json
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select (select auth.uid()) as id),
  went as (
    select e.host_id as user_id, true as is_host, e.created_at as at
    from public.events e where e.id = p_event
    union
    select r.user_id, false, r.created_at
    from public.rsvps r join public.events e on e.id = r.event_id
    where r.event_id = p_event and r.status = 'yes' and r.waitlist_position is null
      and r.user_id <> e.host_id
  ),
  i_was_there as (select exists (select 1 from went, me where went.user_id = me.id) as yes)
  select json_build_object(
    'count', (select count(*) from went),
    'faces', coalesce((
      select json_agg(json_build_object('id', x.id, 'name', x.name, 'avatar_url', x.avatar_url))
      from (
        select u.id, u.name, u.avatar_url
        from went w
        join public.users u on u.id = w.user_id
        cross join me
        cross join i_was_there t
        left join public.follows f on f.follower_id = me.id and f.target_id = u.id and f.status = 'accepted'
        where not public.is_blocked_between(me.id, u.id)
          and (t.yes or w.is_host or u.id = me.id
               or (f.id is not null and private.activity_visible(u.id)))
        -- Friends you follow first, then the host, then everyone else; oldest RSVP first.
        order by (f.id is null), (not w.is_host), w.at
        limit 5
      ) x), '[]'::json)
  );
$$;
revoke execute on function private.event_went(uuid) from public, anon, authenticated;

create or replace function public.get_profile_events(p_user uuid, p_when text, p_limit integer default 60)
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(json_agg(json_build_object(
           'id', x.id, 'title', x.title, 'date_time', x.date_time, 'ends_at', x.ends_at,
           'location', x.location, 'cover_image', x.cover_image, 'hosting', x.hosting,
           'album', coalesce((
             select json_agg(m.url order by m.created_at)
             from (select url, created_at from public.media
                   where event_id = x.id and type = 'photo'
                   order by created_at limit 30) m
           ), '[]'::json),
           'went', case when p_when = 'upcoming' then null else private.event_went(x.id) end)
         order by case when p_when = 'upcoming' then x.date_time end asc,
                  case when p_when <> 'upcoming' then x.date_time end desc), '[]'::json)
  from (
    select e.id, e.title, e.date_time, e.ends_at, e.location, e.cover_image, pe.hosting
    from private.profile_events(p_user) pe
    join public.events e on e.id = pe.event_id
    -- Ongoing events (started, not ended) count as upcoming.
    where case when p_when = 'upcoming'
               then coalesce(e.ends_at, e.date_time) >= now()
               else coalesce(e.ends_at, e.date_time) < now() end
    order by case when p_when = 'upcoming' then e.date_time end asc,
             case when p_when <> 'upcoming' then e.date_time end desc
    limit least(greatest(p_limit, 1), 100)
  ) x;
$$;
