-- PHOTO REVIEW: guests' photos go live straight away; the host is told and reviews
-- them (Keep / Delete). Push comes later (provider undecided) — for now:
--   • media.reviewed_at: null = the host hasn't looked yet. The host's own uploads
--     are reviewed automatically (set by trigger; guests can't set it).
--   • keep_event_photos(event, ids | null): host marks photos (or all new ones) kept.
--   • notifications: one unread 'photos_added' row per hosted event while guest
--     photos wait for review (bumped on each upload, read once none are left) —
--     what push will send from.
--   • get_home_feed: a 'photos' item at the top for each event you host with photos
--     to review ("Rachel added 3 photos to …").

alter table public.media add column reviewed_at timestamptz;
-- Existing photos count as reviewed.
update public.media set reviewed_at = created_at;
create index media_unreviewed_idx on public.media (event_id) where reviewed_at is null;

create function private.before_media_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.reviewed_at := case
    when exists (select 1 from public.events e where e.id = new.event_id and e.host_id = new.uploader_id) then now()
  end;
  return new;
end;
$$;
revoke execute on function private.before_media_insert() from public, anon, authenticated;
create trigger media_review_state before insert on public.media
  for each row execute function private.before_media_insert();

-- Notify the host (one unread row per event, bumped).
create function private.after_media_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_host uuid := (select host_id from public.events where id = new.event_id);
begin
  if new.reviewed_at is null and v_host is not null then
    update public.notifications set created_at = now()
    where user_id = v_host and related_event_id = new.event_id and type = 'photos_added' and not read;
    if not found then
      insert into public.notifications (user_id, type, related_event_id) values (v_host, 'photos_added', new.event_id);
    end if;
  end if;
  return null;
end;
$$;
revoke execute on function private.after_media_insert() from public, anon, authenticated;
create trigger media_notify_host after insert on public.media
  for each row execute function private.after_media_insert();

-- Nothing left to review → the notification is read.
create function private.after_media_reviewed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event uuid := coalesce(new.event_id, old.event_id);
begin
  if not exists (select 1 from public.media where event_id = v_event and reviewed_at is null) then
    update public.notifications set read = true
    where related_event_id = v_event and type = 'photos_added' and not read;
  end if;
  return null;
end;
$$;
revoke execute on function private.after_media_reviewed() from public, anon, authenticated;
create trigger media_reviewed_clears after update of reviewed_at or delete on public.media
  for each row execute function private.after_media_reviewed();

create function public.keep_event_photos(p_event uuid, p_ids uuid[] default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_event_host(p_event) then raise exception 'Only the host reviews photos'; end if;
  update public.media set reviewed_at = now()
  where event_id = p_event and reviewed_at is null and (p_ids is null or id = any (p_ids));
end;
$$;
revoke execute on function public.keep_event_photos(uuid, uuid[]) from public, anon;
grant execute on function public.keep_event_photos(uuid, uuid[]) to authenticated;

create or replace function public.get_home_feed(p_limit integer default 30)
returns json
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select (select auth.uid()) as id),
  followed as (
    select f.target_id as id from public.follows f, me
    where f.follower_id = me.id and f.status = 'accepted'
  ),
  requests as (
    select f.created_at as at, f.follower_id as actor_id, 'request' as verb,
           null::uuid as event_id, null::text as target, a.avatar_url as thumb, f.follower_id as target_user_id,
           null::bigint as count
    from public.follows f
    join public.users a on a.id = f.follower_id, me
    where f.target_id = me.id and f.status = 'pending'
      and not public.is_blocked_between(me.id, f.follower_id)
    order by f.created_at desc
    limit 50
  ),
  -- Events you host with guests' photos waiting for review: latest uploader, latest photo.
  photos as (
    select distinct on (md.event_id)
           md.created_at as at, md.uploader_id as actor_id, 'photos' as verb,
           md.event_id, e.title as target, md.url as thumb, null::uuid as target_user_id,
           count(*) over (partition by md.event_id) as count
    from public.media md
    join public.events e on e.id = md.event_id, me
    where e.host_id = me.id and md.reviewed_at is null
      and not public.is_blocked_between(me.id, md.uploader_id)
    order by md.event_id, md.created_at desc
  ),
  items as (
    select r.updated_at as at, r.user_id as actor_id, 'going' as verb,
           e.id as event_id, e.title as target, e.cover_image as thumb, null::uuid as target_user_id,
           null::bigint as count
    from public.rsvps r
    join followed fo on fo.id = r.user_id
    join public.events e on e.id = r.event_id
    where r.status = 'yes' and r.waitlist_position is null
      and e.status = 'published' and e.visibility = 'public'
      and not public.is_blocked_between((select auth.uid()), e.host_id)
      and private.activity_visible(r.user_id)
    union all
    select e.created_at, e.host_id, 'hosting', e.id, e.title, e.cover_image, null, null
    from public.events e
    join followed fo on fo.id = e.host_id
    where e.status = 'published' and public.can_view_event(e.id)
    union all
    select coalesce(f2.decided_at, f2.created_at), f2.follower_id,
           case when t.account_type = 'org' then 'followed'
                when t.id = me.id then 'accepted'
                else 'friends' end,
           null, t.name,
           case when t.id = me.id then a.avatar_url else t.avatar_url end,
           case when t.id = me.id then a.id else t.id end,
           null
    from public.follows f2
    join followed fo on fo.id = f2.follower_id
    join public.users t on t.id = f2.target_id
    join public.users a on a.id = f2.follower_id, me
    where f2.status = 'accepted'
      and not public.is_blocked_between(me.id, t.id)
      and private.activity_visible(f2.follower_id)
      -- About you: only "X accepted your request" (the row added when they accepted).
      and (t.id <> me.id or (t.account_type = 'individual' and f2.created_at = f2.decided_at))
      -- A private person's new friendships: only their own friends see them.
      and (t.id = me.id or t.account_type = 'org' or not t.is_private
           or exists (select 1 from followed x where x.id = t.id))
      -- Each new friendship once: if you're friends with both, show it from one side.
      and not (t.account_type = 'individual' and t.id <> me.id
               and exists (select 1 from followed x where x.id = t.id) and f2.follower_id > t.id)
  )
  select coalesce(json_agg(json_build_object(
           'at', i.at, 'verb', i.verb, 'event_id', i.event_id, 'target', i.target,
           'thumb', i.thumb, 'target_user_id', i.target_user_id, 'count', i.count,
           'actor_id', a.id, 'actor_name', a.name, 'actor_avatar_url', a.avatar_url)
         order by i.is_request desc, i.at desc), '[]'::json)
  from (
    select *, true as is_request from requests
    union all
    select *, true from photos
    union all
    select * from (
      select *, false as is_request from items order by at desc limit least(greatest(p_limit, 1), 50)
    ) recent
  ) i
  join public.users a on a.id = i.actor_id;
$$;
