-- Upcoming profile cards look like invitation cards: "By <host>" and the faces of
-- who's going. So every row now carries its host, and 'went' (same visibility
-- rules: everyone if you're going/hosting, else your friends/follows + the host)
-- is filled for upcoming events too, meaning "going".

create or replace function public.get_profile_events(p_user uuid, p_when text, p_limit integer default 60)
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(json_agg(json_build_object(
           'id', x.id, 'title', x.title, 'date_time', x.date_time, 'ends_at', x.ends_at,
           'location', x.location, 'hosting', x.hosting, 'hidden', x.hidden,
           'cover_image', coalesce(x.photos[1], x.cover_image),
           'album', coalesce(to_json(x.photos[2:]), '[]'::json),
           'went', private.event_went(x.id),
           'host', (select json_build_object('id', h.id, 'name', h.name, 'avatar_url', h.avatar_url)
                    from public.users h where h.id = x.host_id))
         order by case when p_when = 'upcoming' then x.date_time end asc,
                  case when p_when <> 'upcoming' then x.date_time end desc), '[]'::json)
  from (
    select e.id, e.title, e.date_time, e.ends_at, e.location, e.cover_image, e.host_id, pe.hosting,
           coalesce(mem.hidden, false) as hidden,
           coalesce(
             -- Chosen photos that are still valid, in the owner's order…
             (select array_agg(c.url order by k.ord)
              from unnest(mem.photos) with ordinality k(url, ord)
              join private.memory_choices(p_user, e.id) c on c.url = k.url),
             -- …or the default (up to 30).
             (select array_agg(c.url order by c.ord)
              from private.memory_choices(p_user, e.id) c where c.ord <= 30)
           ) as photos
    from private.profile_events(p_user) pe
    join public.events e on e.id = pe.event_id
    left join public.memories mem on mem.user_id = p_user and mem.event_id = e.id
    -- Ongoing events (started, not ended) count as upcoming.
    where case when p_when = 'upcoming'
               then coalesce(e.ends_at, e.date_time) >= now()
               else coalesce(e.ends_at, e.date_time) < now() end
      and (not coalesce(mem.hidden, false) or p_user = (select auth.uid()))
    order by case when p_when = 'upcoming' then e.date_time end asc,
             case when p_when <> 'upcoming' then e.date_time end desc
    limit least(greatest(p_limit, 1), 100)
  ) x;
$$;
