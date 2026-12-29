-- Back office (Isaac, 2026-12-29; Danzel's OK on this scope still to come).
--   1. staff: who works on the back office, as 'admin' or 'moderator'. Set by us in the
--      SQL editor only, never through the API.
--   2. bans: an admin can ban an account and lift the ban again. While banned the person
--      can't sign in or use the API, and everything of theirs (profile, events, photos,
--      posts) is hidden from everyone. Nothing is deleted, so lifting the ban restores it all.
--   3. staff_log: every staff action and every look at reports (private content). Kept;
--      nobody can change or delete it through the API.
--   4. staff_* functions for the /staff page: the report queue with the reported content,
--      delete content, mark reports reviewed / actioned, ban, lift a ban, the log.
--
-- Moderators: the report queue, delete a photo / post / profile content, mark reports.
-- Admins: all of that, plus delete an event, ban and lift bans, look people up, the log
-- and the staff list.

-- ── 1. Tables (no API access at all: functions only) ──────────────────────────
create table public.staff (
  user_id uuid primary key references public.users (id) on delete cascade,
  role text not null check (role in ('admin', 'moderator')),
  created_at timestamptz not null default now()
);
alter table public.staff enable row level security;
revoke all on public.staff from public, anon, authenticated;

create table public.bans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  reason text not null check (char_length(reason) between 1 and 500),
  banned_by uuid references public.users (id) on delete set null,
  banned_at timestamptz not null default now(),
  lifted_at timestamptz,
  lifted_by uuid references public.users (id) on delete set null
);
-- At most one ban in force per person; old ones stay as history.
create unique index bans_active_idx on public.bans (user_id) where lifted_at is null;
alter table public.bans enable row level security;
revoke all on public.bans from public, anon, authenticated;

create table public.staff_log (
  id bigint generated always as identity primary key,
  staff_id uuid references public.users (id) on delete set null,
  action text not null,
  target_user_id uuid,
  target_event_id uuid,
  report_id uuid,
  details jsonb,
  created_at timestamptz not null default now()
);
create index staff_log_created_idx on public.staff_log (created_at desc);
alter table public.staff_log enable row level security;
revoke all on public.staff_log from public, anon, authenticated;

-- ── 2. Helpers ───────────────────────────────────────────────────────────────
create or replace function private.staff_role(p_user uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select s.role from public.staff s where s.user_id = p_user;
$$;
revoke execute on function private.staff_role(uuid) from public, anon, authenticated;

create function private.is_banned(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.bans b where b.user_id = p_user and b.lifted_at is null);
$$;
revoke execute on function private.is_banned(uuid) from public, anon, authenticated;

-- Stops with an error unless the caller is staff (and an admin, when asked). Returns the role.
create function private.require_staff(p_admin boolean default false)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role text := private.staff_role((select auth.uid()));
begin
  if v_role is null then
    raise exception 'Staff only.' using errcode = '42501';
  end if;
  if p_admin and v_role <> 'admin' then
    raise exception 'Only an admin can do this.' using errcode = '42501';
  end if;
  return v_role;
end;
$$;
revoke execute on function private.require_staff(boolean) from public, anon, authenticated;

create or replace function private.staff_log_add(p_action text, p_user uuid, p_event uuid, p_report uuid, p_details jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.staff_log (staff_id, action, target_user_id, target_event_id, report_id, details)
  values ((select auth.uid()), p_action, p_user, p_event, p_report, p_details);
$$;
revoke execute on function private.staff_log_add(text, uuid, uuid, uuid, jsonb) from public, anon, authenticated;

-- ── 3. A ban hides the person everywhere ──────────────────────────────────────
-- Every screen already hides people on the other side of a block through this check
-- (events, profiles, photos, posts, feeds, guest lists, search). A banned person now
-- counts as blocked for everyone else. Same rules as before otherwise.
create or replace function public.is_blocked_between(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select ((select auth.uid()) in (a, b)) and (
    exists (
      select 1 from public.blocks bl
      where (bl.blocker_id = a and bl.blocked_id = b) or (bl.blocker_id = b and bl.blocked_id = a)
    )
    or exists (
      select 1 from public.bans bn
      where bn.lifted_at is null and bn.user_id in (a, b) and bn.user_id <> (select auth.uid())
    )
  );
$$;

-- The invite-link preview is shown signed out too (no caller), so it checks bans itself.
create or replace function public.get_invite_preview(code text)
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select json_build_object(
    'title', e.title,
    'host_name', u.name,
    'host_avatar_url', u.avatar_url,
    'date_time', e.date_time,
    'ends_at', e.ends_at,
    'location', e.location,
    'cover_image', e.cover_image,
    'visibility', e.visibility
  )
  from public.events e
  join public.users u on u.id = e.host_id
  where e.invite_code = upper(trim(code)) and e.status = 'published'
    and not private.is_banned(e.host_id);
$$;

-- A banned person can't use the API, even with a log-in that hasn't run out yet: the API
-- runs this before every request (PostgREST db-pre-request).
create function public.refuse_banned_requests()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and private.is_banned((select auth.uid())) then
    raise exception 'This account has been suspended.' using errcode = '42501';
  end if;
end;
$$;
revoke execute on function public.refuse_banned_requests() from public;
grant execute on function public.refuse_banned_requests() to anon, authenticated;
alter role authenticator set pgrst.db_pre_request to 'public.refuse_banned_requests';
notify pgrst, 'reload config';

-- ── 4. Staff can see the photos named in reports ──────────────────────────────
-- Same rule as before, plus: staff may open photo files of an event that someone reported
-- (the reported photo, the post's photos, the album). Nothing else.
create or replace function private.staff_may_see_file(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.staff_role((select auth.uid())) is not null and exists (
    select 1 from public.reports r
    where r.target_event_id is not null
      and (
        exists (select 1 from public.media m
                where split_part(m.url, '/object/public/event-media/', 2) = p_name
                  and m.event_id = r.target_event_id)
        or exists (select 1 from public.memory_photos mp
                   where split_part(mp.url, '/object/public/event-media/', 2) = p_name
                     and mp.event_id = r.target_event_id)
      )
  );
$$;
revoke execute on function private.staff_may_see_file(text) from public, anon, authenticated;

create or replace function public.can_read_event_media(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select (select auth.uid()) as id),
  f as (select regexp_replace(p_name, '\.t\.jpg$', '.m.jpg') as name)
  select (select id from me) is not null and (
    split_part(p_name, '/', 1) = (select id from me)::text
    or exists (
      select 1 from public.media m, f
      where split_part(m.url, '/object/public/event-media/', 2) = f.name
        and public.can_view_event(m.event_id)
        and not public.is_blocked_between((select id from me), m.uploader_id))
    or exists (
      select 1 from public.memory_photos mp, f
      where split_part(mp.url, '/object/public/event-media/', 2) = f.name
        and not public.is_blocked_between((select id from me), mp.user_id)
        and exists (select 1 from private.profile_events(mp.user_id) pe where pe.event_id = mp.event_id)
        and not exists (select 1 from public.memories mm
                        where mm.user_id = mp.user_id and mm.event_id = mp.event_id and mm.hidden
                          and mm.user_id <> (select id from me)))
    or private.staff_may_see_file((select name from f))
  );
$$;

-- ── 5. Staff functions ────────────────────────────────────────────────────────
-- Your role, or null if you aren't staff (the page uses it to let you in).
create or replace function public.my_staff_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select private.staff_role((select auth.uid()));
$$;
revoke execute on function public.my_staff_role() from public, anon;
grant execute on function public.my_staff_role() to authenticated;

-- One person, as staff see them (includes private profiles and whether they're banned).
create or replace function private.staff_person(p_user uuid)
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select json_build_object(
    'id', u.id, 'name', u.name, 'username', u.username, 'avatar_url', u.avatar_url,
    'bio', u.bio, 'city', u.city, 'account_type', u.account_type, 'is_private', u.is_private,
    'instagram', u.instagram, 'linkedin', u.linkedin, 'created_at', u.created_at,
    'verified', u.verified_at is not null,
    'staff_role', private.staff_role(u.id),
    'banned', (select json_build_object('reason', b.reason, 'banned_at', b.banned_at)
               from public.bans b where b.user_id = u.id and b.lifted_at is null),
    'hosted', (select count(*) from public.events e where e.host_id = u.id),
    'reports', (select count(*) from public.reports r where r.target_user_id = u.id))
  from public.users u where u.id = p_user;
$$;
revoke execute on function private.staff_person(uuid) from public, anon, authenticated;

-- The report queue. p_status: 'open' (default), 'reviewed', 'actioned' or 'all'.
-- Each report comes with what was reported: kind = photo | post | event | profile.
create or replace function public.staff_get_reports(p_status text default 'open', p_limit integer default 100)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_out json;
  v_ids uuid[];
begin
  perform private.require_staff();
  if p_status not in ('open', 'reviewed', 'actioned', 'all') then
    raise exception 'Unknown status.';
  end if;

  select array_agg(r.id order by r.created_at desc) into v_ids
  from (select r.id, r.created_at from public.reports r
        where (p_status = 'all' or r.status = p_status)
          -- Skip reports whose person and event are both gone (nothing left to act on).
          and (r.target_user_id is not null or r.target_event_id is not null)
        order by r.created_at desc
        limit least(greatest(coalesce(p_limit, 100), 1), 200)) r;

  select coalesce(json_agg(x.j order by x.created_at desc), '[]'::json) into v_out
  from (
    select r.created_at, json_build_object(
      'id', r.id, 'reason', r.reason, 'details', r.details, 'status', r.status,
      'created_at', r.created_at,
      'kind', case when r.target_photo is not null then 'photo'
                   when r.target_user_id is not null and r.target_event_id is not null then 'post'
                   when r.target_event_id is not null then 'event'
                   else 'profile' end,
      'photo', r.target_photo,
      'reporter', (select json_build_object('id', u.id, 'name', u.name, 'username', u.username)
                   from public.users u where u.id = r.reporter_id),
      'person', private.staff_person(r.target_user_id),
      'event', (select json_build_object(
                  'id', e.id, 'title', e.title, 'description', e.description,
                  'date_time', e.date_time, 'location', e.location, 'cover_image', e.cover_image,
                  'visibility', e.visibility, 'status', e.status,
                  'host', json_build_object('id', h.id, 'name', h.name, 'username', h.username,
                                            'banned', private.is_banned(h.id)))
                from public.events e join public.users h on h.id = e.host_id
                where e.id = r.target_event_id),
      -- A reported post: the photos it shows (the person's choice, else the first 20).
      'post', case when r.target_photo is null and r.target_user_id is not null and r.target_event_id is not null then
                (select json_build_object(
                   'hidden', coalesce(mm.hidden, false), 'deleted', coalesce(mm.deleted, false),
                   'photos', coalesce(to_json(mm.photos),
                     (select coalesce(json_agg(c.url order by c.ord), '[]'::json)
                      from private.memory_choices(r.target_user_id, r.target_event_id) c where c.ord <= 20)))
                 from (select 1) one
                 left join public.memories mm on mm.user_id = r.target_user_id and mm.event_id = r.target_event_id)
              end,
      'photo_exists', case when r.target_photo is not null then
                        exists (select 1 from public.media m where m.url = r.target_photo)
                        or exists (select 1 from public.memory_photos mp where mp.url = r.target_photo)
                      end
    ) as j
    from public.reports r where r.id = any (coalesce(v_ids, '{}'))
  ) x;

  perform private.staff_log_add('view_reports', null, null, null,
    jsonb_build_object('status', p_status, 'reports', coalesce(to_jsonb(v_ids), '[]'::jsonb)));
  return v_out;
end;
$$;
revoke execute on function public.staff_get_reports(text, integer) from public, anon;
grant execute on function public.staff_get_reports(text, integer) to authenticated;

-- Mark a report 'reviewed' (nothing to do), 'actioned' (dealt with) or back to 'open'.
create or replace function public.staff_set_report_status(p_report uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_staff();
  if p_status not in ('open', 'reviewed', 'actioned') then
    raise exception 'Unknown status.';
  end if;
  update public.reports set status = p_status where id = p_report;
  if not found then
    raise exception 'That report no longer exists.';
  end if;
  perform private.staff_log_add('report_status', null, null, p_report, jsonb_build_object('status', p_status));
end;
$$;
revoke execute on function public.staff_set_report_status(uuid, text) from public, anon;
grant execute on function public.staff_set_report_status(uuid, text) to authenticated;

-- Deletes what a report points at and marks it actioned:
--   photo   → that photo (album or post), and takes it off any post that picked it
--   post    → the person's own post photos for that event; the post is hidden
--   event   → the whole event, for everyone (admins only)
--   profile → their profile photo, bio and social links (name and username stay)
-- Files left in Storage are picked up by the storage clean-up (storage_orphans).
create or replace function public.staff_delete_content(p_report uuid)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.reports;
  v_kind text;
  v_n integer := 0;
  v_details jsonb;
begin
  perform private.require_staff();
  select * into r from public.reports where id = p_report;
  if not found then
    raise exception 'That report no longer exists.';
  end if;
  v_kind := case when r.target_photo is not null then 'photo'
                 when r.target_user_id is not null and r.target_event_id is not null then 'post'
                 when r.target_event_id is not null then 'event'
                 else 'profile' end;

  if v_kind = 'photo' then
    with d as (delete from public.media where url = r.target_photo returning 1)
    select count(*) into v_n from d;
    with d as (delete from public.memory_photos where url = r.target_photo returning 1)
    select v_n + count(*) into v_n from d;
    update public.memories
      set photos = nullif(array_remove(photos, r.target_photo), '{}'), updated_at = now()
      where r.target_photo = any (photos);
    v_details := jsonb_build_object('photo', r.target_photo, 'rows', v_n);

  elsif v_kind = 'post' then
    with d as (delete from public.memory_photos
               where user_id = r.target_user_id and event_id = r.target_event_id returning 1)
    select count(*) into v_n from d;
    insert into public.memories (user_id, event_id, hidden, updated_at)
      values (r.target_user_id, r.target_event_id, true, now())
      on conflict (user_id, event_id) do update set hidden = true, updated_at = now();
    v_details := jsonb_build_object('post_photos_deleted', v_n);

  elsif v_kind = 'event' then
    perform private.require_staff(true);
    select jsonb_build_object('title', e.title, 'host_id', e.host_id, 'date_time', e.date_time)
      into v_details from public.events e where e.id = r.target_event_id;
    if v_details is null then
      raise exception 'That event has already been deleted.';
    end if;
    delete from public.events where id = r.target_event_id;

  else
    if r.target_user_id is null then
      raise exception 'That account no longer exists.';
    end if;
    select jsonb_build_object('avatar_url', u.avatar_url, 'bio', u.bio, 'instagram', u.instagram, 'linkedin', u.linkedin)
      into v_details from public.users u where u.id = r.target_user_id;
    update public.users set avatar_url = null, bio = null, instagram = null, linkedin = null
      where id = r.target_user_id;
  end if;

  -- Every open report about the same thing is dealt with too.
  update public.reports set status = 'actioned'
    where id = p_report
       or (status = 'open' and v_kind = 'photo' and target_photo = r.target_photo)
       or (status = 'open' and v_kind = 'event' and target_photo is null and target_user_id is null
           and target_event_id = r.target_event_id)
       or (status = 'open' and v_kind = 'post' and target_photo is null
           and target_user_id = r.target_user_id and target_event_id = r.target_event_id);

  perform private.staff_log_add('delete_' || v_kind, r.target_user_id,
    r.target_event_id, p_report, v_details);
  return json_build_object('kind', v_kind);
end;
$$;
revoke execute on function public.staff_delete_content(uuid) from public, anon;
grant execute on function public.staff_delete_content(uuid) to authenticated;

-- Ban (admins). Stops sign-in (Supabase Auth's own ban), ends their sessions, and hides
-- everything of theirs. Nothing is deleted.
create or replace function public.staff_ban(p_user uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_staff(true);
  if p_user is null or not exists (select 1 from public.users where id = p_user) then
    raise exception 'That account no longer exists.';
  end if;
  if p_user = (select auth.uid()) then
    raise exception 'You can''t ban yourself.';
  end if;
  if private.staff_role(p_user) is not null then
    raise exception 'Remove them from staff first.';
  end if;
  if private.is_banned(p_user) then
    raise exception 'They''re already banned.';
  end if;
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'Give a reason (it goes in the log).';
  end if;

  insert into public.bans (user_id, reason, banned_by) values (p_user, trim(p_reason), (select auth.uid()));
  update auth.users set banned_until = now() + interval '100 years' where id = p_user;
  delete from auth.sessions where user_id = p_user;
  perform private.staff_log_add('ban', p_user, null, null, jsonb_build_object('reason', trim(p_reason)));
end;
$$;
revoke execute on function public.staff_ban(uuid, text) from public, anon;
grant execute on function public.staff_ban(uuid, text) to authenticated;

-- Lift a ban (admins): they can sign in again and everything shows again.
create or replace function public.staff_unban(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_staff(true);
  update public.bans set lifted_at = now(), lifted_by = (select auth.uid())
    where user_id = p_user and lifted_at is null;
  if not found then
    raise exception 'They aren''t banned.';
  end if;
  update auth.users set banned_until = null where id = p_user;
  perform private.staff_log_add('unban', p_user, null, null, null);
end;
$$;
revoke execute on function public.staff_unban(uuid) from public, anon;
grant execute on function public.staff_unban(uuid) to authenticated;

-- Bans in force (any staff).
create or replace function public.staff_get_bans()
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_staff();
  return (select coalesce(json_agg(json_build_object(
            'user', json_build_object('id', u.id, 'name', u.name, 'username', u.username),
            'reason', b.reason, 'banned_at', b.banned_at,
            'banned_by', (select s.username from public.users s where s.id = b.banned_by))
          order by b.banned_at desc), '[]'::json)
          from public.bans b join public.users u on u.id = b.user_id
          where b.lifted_at is null);
end;
$$;
revoke execute on function public.staff_get_bans() from public, anon;
grant execute on function public.staff_get_bans() to authenticated;

-- Look someone up by username (admins), e.g. to ban without a report. Logged.
create or replace function public.staff_find_user(p_username text)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform private.require_staff(true);
  select id into v_id from public.users where username = lower(trim(both '@ ' from p_username));
  perform private.staff_log_add('look_up_user', v_id, null, null, jsonb_build_object('username', p_username));
  return private.staff_person(v_id);
end;
$$;
revoke execute on function public.staff_find_user(text) from public, anon;
grant execute on function public.staff_find_user(text) to authenticated;

-- The log (admins), newest first.
create or replace function public.staff_get_log(p_limit integer default 100)
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_staff(true);
  return (select coalesce(json_agg(json_build_object(
            'id', l.id, 'at', l.created_at, 'action', l.action,
            'staff', (select u.username from public.users u where u.id = l.staff_id),
            'person', (select u.username from public.users u where u.id = l.target_user_id),
            'event_id', l.target_event_id, 'report_id', l.report_id, 'details', l.details)
          order by l.created_at desc, l.id desc), '[]'::json)
          from (select * from public.staff_log
                order by created_at desc, id desc
                limit least(greatest(coalesce(p_limit, 100), 1), 500)) l);
end;
$$;
revoke execute on function public.staff_get_log(integer) from public, anon;
grant execute on function public.staff_get_log(integer) to authenticated;

-- Who is staff (admins).
create or replace function public.staff_list()
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_staff(true);
  return (select coalesce(json_agg(json_build_object(
            'name', u.name, 'username', u.username, 'role', s.role, 'since', s.created_at)
          order by s.created_at), '[]'::json)
          from public.staff s join public.users u on u.id = s.user_id);
end;
$$;
revoke execute on function public.staff_list() from public, anon;
grant execute on function public.staff_list() to authenticated;
