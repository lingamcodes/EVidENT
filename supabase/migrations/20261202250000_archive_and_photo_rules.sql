-- Archive & photo rules (2026-12-02 review):
-- 1. Delete for yourself: once an event has started it can't be deleted for
--    everyone. "Delete" (host in Edit event, anyone in ··· on their Archive post)
--    sets memories.deleted: the event leaves YOUR profile/Archive/counts and your
--    post-only photos go; the event, its album and others' memories stay.
-- 2. Leaving an event (no longer confirmed going, incl. removed by the host or
--    blocked) removes the photos you added to its album.
-- 3. At most 50 photos per person per event: album uploads + post-only photos.
-- 4. Remove one of your post-only photos (delete_memory_photo).
-- 5. Reports: "Inappropriate photo" reason (for events).
-- 6. get_profile_events pages (p_offset); posts without a chosen first photo keep
--    the event's own cover (none = the app draws the title), never a guest's photo.

alter table public.memories add column deleted boolean not null default false;

-- ── 1. Delete for yourself ────────────────────────────────────────────────
drop policy "Hosts delete their events" on public.events;
create policy "Hosts delete their events before they start" on public.events
  for delete to authenticated
  using (host_id = (select auth.uid()) and (status = 'draft' or date_time is null or date_time > now()));

-- Returns the URLs of your post-only photos it removed, so the app can delete the files.
create function public.delete_from_archive(p_event uuid)
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_urls text[];
begin
  if v_me is null or not private.went_to(v_me, p_event) then
    raise exception 'Only people who went can delete this from their archive';
  end if;
  if not exists (select 1 from public.events where id = p_event and date_time <= now()) then
    raise exception 'This event has not started yet';
  end if;
  with gone as (
    delete from public.memory_photos where user_id = v_me and event_id = p_event returning url
  ) select coalesce(array_agg(url), '{}') into v_urls from gone;
  insert into public.memories (user_id, event_id, deleted, photos)
  values (v_me, p_event, true, null)
  on conflict (user_id, event_id) do update set deleted = true, photos = null, updated_at = now();
  return v_urls;
end;
$$;
revoke execute on function public.delete_from_archive(uuid) from public, anon;
grant execute on function public.delete_from_archive(uuid) to authenticated;

create or replace function private.profile_events(p_user uuid)
returns table (event_id uuid, hosting boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select (select auth.uid()) as id),
  owner as (select u.id, u.is_private from public.users u where u.id = p_user),
  involved as (
    select e.id, e.visibility, true as hosting
    from public.events e
    where e.host_id = p_user and e.status = 'published'
    union
    select e.id, e.visibility, false
    from public.rsvps r
    join public.events e on e.id = r.event_id
    where r.user_id = p_user and r.status = 'yes' and r.waitlist_position is null
      and e.status = 'published' and e.host_id <> p_user
  )
  select i.id, i.hosting
  from involved i, me, owner o
  where me.id is not null
    and not public.is_blocked_between(me.id, p_user)
    and (
      o.id = me.id
      or (
        public.can_view_event(i.id)
        and (
          exists (select 1 from public.events e where e.id = i.id and e.host_id = me.id)
          or exists (select 1 from public.rsvps r
                     where r.event_id = i.id and r.user_id = me.id and r.status = 'yes' and r.waitlist_position is null)
          or (i.hosting and exists (select 1 from public.event_invites v where v.event_id = i.id and v.invitee_id = me.id))
          or (not o.is_private and (i.hosting or i.visibility = 'public'))
        )
      )
    )
    -- Deleted from their archive: gone for everyone, them included.
    and not exists (select 1 from public.memories m where m.user_id = p_user and m.event_id = i.id and m.deleted);
$$;

create or replace function public.get_profile(p_user uuid)
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select json_build_object(
    'id', u.id,
    'name', u.name,
    'username', u.username,
    'avatar_url', u.avatar_url,
    'bio', u.bio,
    'city', u.city,
    'instagram', u.instagram,
    'linkedin', u.linkedin,
    'account_type', u.account_type,
    'is_private', u.is_private,
    'is_me', u.id = (select auth.uid()),
    'relation', private.relation((select auth.uid()), u.id),
    'blocked_by_me', exists (
      select 1 from public.blocks b where b.blocker_id = (select auth.uid()) and b.blocked_id = u.id
    ),
    -- Friends (people) / followers (orgs). The real number, even on private profiles.
    'followers_count', (select count(*) from public.follows f where f.target_id = u.id and f.status = 'accepted'),
    'upcoming_count', (
      select count(*) from private.profile_events(u.id) pe
      join public.events e on e.id = pe.event_id
      where coalesce(e.ends_at, e.date_time) >= now()
    ),
    'past_count', (
      select count(*) from private.profile_events(u.id) pe
      join public.events e on e.id = pe.event_id
      where coalesce(e.ends_at, e.date_time) < now()
        and (u.id = (select auth.uid()) or not exists (
          select 1 from public.memories m where m.user_id = u.id and m.event_id = e.id and m.hidden))
    ),
    'attended_count', (
      select count(*) from public.events e
      where e.status = 'published'
        and coalesce(e.ends_at, e.date_time) < now()
        and (
          e.host_id = u.id
          or exists (
            select 1 from public.rsvps r
            where r.event_id = e.id and r.user_id = u.id and r.status = 'yes' and r.waitlist_position is null
          )
        )
        and (u.id = (select auth.uid()) or (e.visibility = 'public' and public.can_view_event(e.id)))
        and not exists (select 1 from public.memories m where m.user_id = u.id and m.event_id = e.id and m.deleted)
    ),
    -- Mutual friends: their friends/followers whom you follow (accepted).
    'mutual_count', (
      select count(*) from public.follows f
      join public.follows mine on mine.follower_id = (select auth.uid()) and mine.target_id = f.follower_id
        and mine.status = 'accepted'
      where f.target_id = u.id and f.status = 'accepted'
    ),
    'mutuals', coalesce((
      select json_agg(json_build_object('id', x.id, 'name', x.name, 'avatar_url', x.avatar_url))
      from (
        select fu.id, fu.name, fu.avatar_url
        from public.follows f
        join public.follows mine on mine.follower_id = (select auth.uid()) and mine.target_id = f.follower_id
          and mine.status = 'accepted'
        join public.users fu on fu.id = f.follower_id
        where f.target_id = u.id and f.status = 'accepted'
        order by f.created_at desc
        limit 5
      ) x
    ), '[]'::json)
  )
  from public.users u
  where u.id = p_user
    and u.onboarded_at is not null
    and (select auth.uid()) is not null
    -- They blocked you: their profile doesn't exist for you.
    and not exists (
      select 1 from public.blocks b where b.blocker_id = u.id and b.blocked_id = (select auth.uid())
    );
$$;

drop function public.get_profile_events(uuid, text, integer);
create function public.get_profile_events(p_user uuid, p_when text, p_limit integer default 30, p_offset integer default 0)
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
           'album', coalesce(to_json(case when x.chosen is not null then x.chosen[2:] else x.rest end), '[]'::json),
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
           -- Default: everything but the cover (up to 30).
           (select array_agg(c.url order by c.ord)
            from private.memory_choices(p_user, e.id) c
            where c.url is distinct from e.cover_image and c.ord <= 31) as rest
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
revoke execute on function public.get_profile_events(uuid, text, integer, integer) from public, anon;
grant execute on function public.get_profile_events(uuid, text, integer, integer) to authenticated;

-- ── 2. Leaving removes your album photos ──────────────────────────────────
create function private.after_rsvp_left()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status = 'yes' and old.waitlist_position is null
     and (tg_op = 'DELETE' or new.status is distinct from 'yes' or new.waitlist_position is not null)
     and not exists (select 1 from public.events e where e.id = old.event_id and e.host_id = old.user_id) then
    delete from public.media where event_id = old.event_id and uploader_id = old.user_id;
  end if;
  return null;
end;
$$;
revoke execute on function private.after_rsvp_left() from public, anon, authenticated;
create trigger rsvp_left_removes_photos after update or delete on public.rsvps
  for each row execute function private.after_rsvp_left();

-- ── 3. 50 photos per person per event (album + post-only) ─────────────────
create or replace function public.my_event_photo_count(p_event uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select (select count(*) from public.media where event_id = p_event and uploader_id = (select auth.uid()))
       + (select count(*) from public.memory_photos where event_id = p_event and user_id = (select auth.uid()));
$$;

drop policy "Hosts and guests who went add photos" on public.media;
create policy "Hosts and guests who went add photos" on public.media
  for insert to authenticated
  with check (
    uploader_id = (select auth.uid())
    and type = 'photo'
    and public.can_view_event(event_id)
    and (
      public.is_event_host(event_id)
      or exists (
        select 1 from public.rsvps r
        where r.event_id = media.event_id and r.user_id = (select auth.uid())
          and r.status = 'yes' and r.waitlist_position is null
      )
    )
    and exists (select 1 from public.events e where e.id = media.event_id and e.status = 'published')
    and position('/storage/v1/object/public/event-media/' || (select auth.uid())::text || '/' in url) > 0
    and url ~ '^https://'
    and public.my_event_photo_count(event_id) < 50
  );

create or replace function public.add_memory_photo(p_event uuid, p_url text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_prefix text;
begin
  if v_me is null or not private.went_to(v_me, p_event) then
    raise exception 'Only people who went can add photos to this memory';
  end if;
  v_prefix := '/storage/v1/object/public/event-media/' || v_me::text || '/';
  if position(v_prefix in p_url) = 0 or p_url !~ '^https://' then
    raise exception 'Upload the photo first';
  end if;
  if public.my_event_photo_count(p_event) >= 50 then
    raise exception 'You can add up to 50 photos per event.';
  end if;
  insert into public.memory_photos (user_id, event_id, url) values (v_me, p_event, p_url)
  on conflict do nothing;
  update public.memories set photos = photos || p_url, updated_at = now()
  where user_id = v_me and event_id = p_event and photos is not null
    and not (p_url = any (photos)) and cardinality(photos) < 60;
end;
$$;

-- ── 4. Remove one of your post-only photos ────────────────────────────────
create function public.delete_memory_photo(p_event uuid, p_url text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
begin
  delete from public.memory_photos where user_id = v_me and event_id = p_event and url = p_url;
  if not found then raise exception 'Photo not found'; end if;
  update public.memories
  set photos = nullif(array_remove(photos, p_url), '{}'), updated_at = now()
  where user_id = v_me and event_id = p_event and photos is not null;
end;
$$;
revoke execute on function public.delete_memory_photo(uuid, text) from public, anon;
grant execute on function public.delete_memory_photo(uuid, text) to authenticated;

-- Clearer limits when saving a choice.
create or replace function public.save_memory(p_event uuid, p_hidden boolean, p_photos text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
begin
  if v_me is null or not private.went_to(v_me, p_event) then
    raise exception 'Only people who went can edit this memory';
  end if;
  if p_photos is not null then
    if cardinality(p_photos) = 0 then raise exception 'Pick at least one photo'; end if;
    if cardinality(p_photos) > 60 then raise exception 'A post can show up to 60 photos'; end if;
    if cardinality(p_photos) <> (select count(distinct x) from unnest(p_photos) x)
       or exists (select 1 from unnest(p_photos) x
                  where x not in (select c.url from private.memory_choices(v_me, p_event) c)) then
      raise exception 'Some of those photos are no longer part of this event';
    end if;
  end if;
  insert into public.memories (user_id, event_id, hidden, photos)
  values (v_me, p_event, coalesce(p_hidden, false), p_photos)
  on conflict (user_id, event_id)
  do update set hidden = excluded.hidden, photos = excluded.photos, updated_at = now();
end;
$$;

-- ── 5. Report reason: inappropriate photo ─────────────────────────────────
alter table public.reports drop constraint reports_reason_check;
alter table public.reports add constraint reports_reason_check
  check (reason in ('spam', 'harassment', 'inappropriate', 'photo', 'impersonation', 'safety', 'other'));
