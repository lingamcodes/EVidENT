-- Approved 2026-12-14 (second round):
-- A3. Photo order is the event cover first, then your own photos (newest first), then
--     everyone else's (newest first). A post never edited shows the first 20.
-- Updates notify only guests confirmed going (not the waitlist).
-- "Your events" (Settings): every event you hosted or went to, including ones you
--     deleted from your archive, which you can restore. (Photos that were only on your
--     post were deleted with it and don't come back.)

-- A3 ──
create or replace function private.memory_choices(p_user uuid, p_event uuid)
returns table (url text, ord bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select c.url, row_number() over (order by c.grp, c.at desc)
  from (
    select e.cover_image as url, 0 as grp, e.created_at as at
    from public.events e where e.id = p_event and e.cover_image is not null
    union all
    -- Your own: photos only on your post, and what you added to the album.
    select mp.url, 1, mp.created_at from public.memory_photos mp
    where mp.user_id = p_user and mp.event_id = p_event
    union all
    select md.url, 1, md.created_at from public.media md
    where md.event_id = p_event and md.type = 'photo' and md.uploader_id = p_user
    union all
    select md.url, 2, md.created_at from public.media md
    where md.event_id = p_event and md.type = 'photo' and md.uploader_id <> p_user
      and not exists (select 1 from public.blocks b
                      where (b.blocker_id = p_user and b.blocked_id = md.uploader_id)
                         or (b.blocker_id = md.uploader_id and b.blocked_id = p_user))
  ) c;
$$;

create or replace function public.get_profile_events(p_user uuid, p_when text, p_limit integer default 30, p_offset integer default 0)
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(json_agg(json_build_object(
           'id', x.id, 'title', x.title, 'date_time', x.date_time, 'ends_at', x.ends_at,
           'location', x.location, 'hosting', x.hosting, 'hidden', x.hidden,
           -- Chosen photos: the first is the cover. Default: the event's own cover (or
           -- none: the app draws the title), then the rest.
           'cover_image', case when x.chosen is not null then x.chosen[1] else x.cover_image end,
           'album', coalesce(to_json(case when x.chosen is not null then x.chosen[2:20]
                                          when x.cover_image is not null then x.dflt[2:]
                                          else x.dflt end), '[]'::json),
           'went', private.event_went(x.id),
           'host', (select json_build_object('id', h.id, 'name', h.name, 'avatar_url', h.avatar_url)
                    from public.users h where h.id = x.host_id))
         order by case when p_when = 'upcoming' then x.date_time end asc,
                  case when p_when <> 'upcoming' then x.date_time end desc), '[]'::json)
  from (
    select e.id, e.title, e.date_time, e.ends_at, e.location, e.cover_image, e.host_id, pe.hosting,
           coalesce(mem.hidden, false) as hidden,
           -- Chosen photos that are still valid, in the owner's order.
           (select array_agg(c.url order by k.ord)
            from unnest(mem.photos) with ordinality k(url, ord)
            join private.memory_choices(p_user, e.id) c on c.url = k.url) as chosen,
           -- Default: the first 20 choices (the cover, your own photos, then the rest).
           -- No cover: the app draws the title cover first.
           (select array_agg(c.url order by c.ord)
            from private.memory_choices(p_user, e.id) c where c.ord <= 20) as dflt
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
    offset greatest(p_offset, 0)
  ) x;
$$;

drop function private.has_own_photos(uuid, uuid);

-- Updates → only guests confirmed going ──
create or replace function private.after_announcement()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.notifications (user_id, type, related_event_id, announcement_id)
  select r.user_id, 'announcement', new.event_id, new.id
  from public.rsvps r
  where r.event_id = new.event_id
    and r.status = 'yes' and r.waitlist_position is null
    and r.user_id <> new.posted_by
    and not exists (select 1 from public.blocks b
                    where (b.blocker_id = r.user_id and b.blocked_id = new.posted_by)
                       or (b.blocker_id = new.posted_by and b.blocked_id = r.user_id));
  return null;
end;
$$;

-- Your events ──
-- Everything you hosted (published) or are/were going to, newest first, with whether
-- you deleted it from your archive.
create function public.get_my_all_events(p_limit integer default 30, p_offset integer default 0)
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(json_agg(json_build_object(
           'id', x.id, 'title', x.title, 'date_time', x.date_time, 'ends_at', x.ends_at,
           'cover_image', x.cover_image, 'hosting', x.hosting, 'deleted', x.deleted)
         order by x.date_time desc nulls last, x.id), '[]'::json)
  from (
    select e.id, e.title, e.date_time, e.ends_at, e.cover_image, e.host_id = me.id as hosting,
           exists (select 1 from public.memories m
                   where m.user_id = me.id and m.event_id = e.id and m.deleted) as deleted
    from public.events e, (select (select auth.uid()) as id) me
    where me.id is not null and e.status = 'published'
      and (e.host_id = me.id
           or exists (select 1 from public.rsvps r
                      where r.event_id = e.id and r.user_id = me.id
                        and r.status = 'yes' and r.waitlist_position is null))
    order by e.date_time desc nulls last, e.id
    limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0)
  ) x;
$$;
revoke execute on function public.get_my_all_events(integer, integer) from public, anon;
grant execute on function public.get_my_all_events(integer, integer) to authenticated;

-- Put an event you deleted back on your profile and Archive.
create function public.restore_to_archive(p_event uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.memories set deleted = false, updated_at = now()
  where user_id = (select auth.uid()) and event_id = p_event and deleted;
  if not found then raise exception 'That event isn''t deleted from your archive'; end if;
end;
$$;
revoke execute on function public.restore_to_archive(uuid) from public, anon;
grant execute on function public.restore_to_archive(uuid) to authenticated;
