-- Fixes from the whole-codebase review (2026-12-04), approved 2026-12-14:
-- A1. A guest who blocked the host left photos on the host's event that the host
--     couldn't see, review or remove. Hosts now always see every photo on their own
--     events (nothing is removed when someone blocks).
-- A4. Deleting an account moved waitlisted guests up even on events that had already
--     started or ended (giving them an Archive post for an event they missed). Now only
--     on events that haven't started, with the event row locked as set_rsvp does.
-- A6. The 50-friend-requests-a-day cap counted only requests still pending, so
--     request → cancel → request got round it. Sent requests are now logged and counted.
-- B4. Explore's "Orgs to follow": the exclusion list went into the request URL, which
--     breaks for people with hundreds of follows. Now filtered on the server.

-- A1 ──
drop policy "Media readable with the event" on public.media;
create policy "Media readable with the event" on public.media
  for select to authenticated
  using (
    public.can_view_event(event_id)
    and (public.is_event_host(event_id) or not public.is_blocked_between((select auth.uid()), uploader_id))
  );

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
  -- Events you host with guests' photos waiting for review.
  photos as (
    select distinct on (md.event_id)
           md.created_at as at, md.uploader_id as actor_id, 'photos' as verb,
           md.event_id, e.title as target, md.url as thumb, null::uuid as target_user_id,
           count(*) over (partition by md.event_id) as count
    from public.media md
    join public.events e on e.id = md.event_id, me
    where e.host_id = me.id and md.reviewed_at is null
    -- Every waiting photo counts, even from a guest who blocked you (you still need to
    -- review it); the newest photo from someone you're not blocked with is the face of it.
    order by md.event_id, public.is_blocked_between(me.id, md.uploader_id), md.created_at desc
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

-- A4 ──
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_event uuid;
begin
  if v_uid is null then
    raise exception 'Sign in to delete your account';
  end if;
  -- Free your spots on events that haven't started, so each full one's waitlist moves up
  -- (as when you leave). Past events need nothing: their RSVPs go with the account.
  for v_event in
    select r.event_id from public.rsvps r
    join public.events e on e.id = r.event_id
    where r.user_id = v_uid and r.status = 'yes' and r.waitlist_position is null
      and e.date_time > now()
  loop
    perform 1 from public.events where id = v_event for update;
    delete from public.rsvps where event_id = v_event and user_id = v_uid;
    update public.rsvps set waitlist_position = null, updated_at = now()
    where id = (
      select id from public.rsvps
      where event_id = v_event and waitlist_position is not null
      order by waitlist_position
      limit 1
    );
  end loop;
  delete from auth.users where id = v_uid;
end;
$$;

-- A6 ──
create table private.friend_request_log (
  id bigint generated always as identity primary key,
  follower_id uuid not null references public.users (id) on delete cascade,
  target_id uuid not null references public.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index friend_request_log_follower_idx on private.friend_request_log (follower_id, created_at);
create index friend_request_log_target_idx on private.friend_request_log (target_id);
revoke all on private.friend_request_log from public, anon, authenticated;

create or replace function public.follow_user(p_target uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_person boolean;
begin
  if v_me is null then raise exception 'Not signed in'; end if;
  if p_target = v_me then raise exception 'That''s you'; end if;
  if not exists (select 1 from public.users where id = p_target and onboarded_at is not null)
     or public.is_blocked_between(v_me, p_target) then
    raise exception 'Account not found';
  end if;
  v_person := (select account_type from public.users where id = p_target) = 'individual';
  -- Counts every request sent in the last day, including ones since cancelled.
  if v_person and not exists (select 1 from public.follows where follower_id = v_me and target_id = p_target)
     and (select count(*) from private.friend_request_log
          where follower_id = v_me and created_at > now() - interval '1 day') >= 50 then
    raise exception 'You''ve sent a lot of friend requests today. Try again tomorrow.';
  end if;
  insert into public.follows (follower_id, target_id) values (v_me, p_target)
  on conflict (target_id, follower_id) do nothing;
  if v_person and found then
    insert into private.friend_request_log (follower_id, target_id) values (v_me, p_target);
  end if;
  return private.relation(v_me, p_target);
end;
$$;

-- B4 ──
-- Orgs you don't follow (or haven't asked to) yet, newest first. Runs as the caller,
-- so the usual rules apply (blocked accounts and column grants).
create function public.get_suggested_orgs(p_limit integer default 8)
returns table (id uuid, name text, username text, avatar_url text, bio text, account_type public.account_type)
language sql
stable
security invoker
set search_path = ''
as $$
  select u.id, u.name, u.username, u.avatar_url, u.bio, u.account_type
  from public.users u
  where u.account_type = 'org'
    and u.onboarded_at is not null
    and u.id <> (select auth.uid())
    and not exists (
      select 1 from public.follows f
      where f.follower_id = (select auth.uid()) and f.target_id = u.id
    )
  order by u.created_at desc
  limit least(greatest(p_limit, 1), 50);
$$;
revoke execute on function public.get_suggested_orgs(integer) from public, anon;
grant execute on function public.get_suggested_orgs(integer) to authenticated;
