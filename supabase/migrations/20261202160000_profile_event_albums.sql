-- Profile events carry their album (event photos from media, oldest first,
-- up to 30) so Archive cards can swipe through them after the cover.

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
           ), '[]'::json))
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
