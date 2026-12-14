-- Approved 2026-12-14.
-- B2/B3. Announcements: at most 1000 characters and 50 per event, enforced here (not just
--        in the app); an announcement's author and event can't be changed afterwards.
-- Updates → notifications: guests (going, waitlisted, maybe) get a notification when the
--        host posts an update (the bell on Home). Deleting the update removes them.
-- A3. A post shows at most 20 photos. Choices are ordered: your own photos (newest first),
--     then the event cover, then everyone else's (newest first). Posts never edited show
--     the first 20; posts that chose more than 20 keep their first 20 (the rest stay in
--     Edit memory, unticked — nothing is deleted).

-- B2/B3 ──
alter table public.announcements
  add constraint announcements_content_length check (char_length(btrim(content)) between 1 and 1000);

create function private.before_announcement()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.events where id = new.event_id for update;
  if (select count(*) from public.announcements where event_id = new.event_id) >= 50 then
    raise exception 'An event can have up to 50 updates. Delete an old one first.';
  end if;
  return new;
end;
$$;
revoke execute on function private.before_announcement() from public, anon, authenticated;
create trigger before_announcement before insert on public.announcements
  for each row execute function private.before_announcement();

revoke update on public.announcements from authenticated;
grant update (content) on public.announcements to authenticated;

-- Updates → notifications ──
alter table public.notifications
  add column announcement_id uuid references public.announcements (id) on delete cascade;
create index notifications_announcement_id_idx on public.notifications (announcement_id);
create index notifications_user_unread_idx on public.notifications (user_id) where not read;

-- People may only mark their own notifications read (not rewrite them).
revoke update on public.notifications from authenticated;
grant update (read) on public.notifications to authenticated;

create function private.after_announcement()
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
    and r.status in ('yes', 'maybe')
    and r.user_id <> new.posted_by
    and not exists (select 1 from public.blocks b
                    where (b.blocker_id = r.user_id and b.blocked_id = new.posted_by)
                       or (b.blocker_id = new.posted_by and b.blocked_id = r.user_id));
  return null;
end;
$$;
revoke execute on function private.after_announcement() from public, anon, authenticated;
create trigger after_announcement after insert on public.announcements
  for each row execute function private.after_announcement();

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
    -- Your own: photos only on your post, and what you added to the album.
    select mp.url, 0 as grp, mp.created_at as at from public.memory_photos mp
    where mp.user_id = p_user and mp.event_id = p_event
    union all
    select md.url, 0, md.created_at from public.media md
    where md.event_id = p_event and md.type = 'photo' and md.uploader_id = p_user
    union all
    select e.cover_image, 1, e.created_at
    from public.events e where e.id = p_event and e.cover_image is not null
    union all
    select md.url, 2, md.created_at from public.media md
    where md.event_id = p_event and md.type = 'photo' and md.uploader_id <> p_user
      and not exists (select 1 from public.blocks b
                      where (b.blocker_id = p_user and b.blocked_id = md.uploader_id)
                         or (b.blocker_id = md.uploader_id and b.blocked_id = p_user))
  ) c;
$$;

create function private.has_own_photos(p_user uuid, p_event uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.memory_photos where user_id = p_user and event_id = p_event)
      or exists (select 1 from public.media where event_id = p_event and uploader_id = p_user and type = 'photo');
$$;
revoke execute on function private.has_own_photos(uuid, uuid) from public, anon, authenticated;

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
    if cardinality(p_photos) > 20 then raise exception 'A post can show up to 20 photos'; end if;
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
           'cover_image', case when x.chosen is not null then x.chosen[1]
                               when x.own or x.cover_image is not null then x.dflt[1] end,
           'album', coalesce(to_json(case when x.chosen is not null then x.chosen[2:20]
                                          when x.own or x.cover_image is not null then x.dflt[2:]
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
           -- Default: the first 20 choices (your own photos, then the cover, then the rest).
           -- With no cover and none of your own, the app draws the title cover first.
           (select array_agg(c.url order by c.ord)
            from private.memory_choices(p_user, e.id) c where c.ord <= 20) as dflt,
           private.has_own_photos(p_user, e.id) as own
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

-- Posts that chose more than 20: keep their first 20.
update public.memories set photos = photos[1:20], updated_at = now()
where cardinality(photos) > 20;
