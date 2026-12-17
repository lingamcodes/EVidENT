-- Private orgs, friends of private profiles see everything, verified orgs (2026-12-18).
--
-- 1. Orgs can be private too (the existing "Private profile" switch). A PUBLIC org is
--    followed at once, as before. Following a PRIVATE org is a request the org accepts or
--    declines (respond_to_request) — one-way, the org doesn't follow back. When an org
--    goes public, its waiting requests are accepted.
-- 2. Private profiles (people and orgs): friends / accepted followers see everything —
--    the full friends/followers list, all events, and activity. Everyone else still sees
--    only what they share. Public profiles: unchanged (everyone signed in sees all).
-- 3. Verified orgs: users.verified_at, set by us in the SQL editor only (no API write).
--    Only verified orgs appear in Explore's "Orgs to follow"; the app shows a tick.
--      update public.users set verified_at = now() where username = '...';

alter table public.users add column verified_at timestamptz;
grant select (verified_at) on public.users to authenticated;

-- Can the caller see everything on this profile? Themselves, a public profile, or a
-- friend / accepted follower of a private one.
create function private.sees_all(p_me uuid, p_owner uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_me is not null and (
    p_me = p_owner
    or not coalesce((select u.is_private from public.users u where u.id = p_owner), false)
    or exists (select 1 from public.follows f
               where f.follower_id = p_me and f.target_id = p_owner and f.status = 'accepted'));
$$;
revoke execute on function private.sees_all(uuid, uuid) from public, anon, authenticated;


create or replace function private.before_follow()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reverse public.follows;
begin
  -- A public org: followed at once. (A private org falls through: a request, unless
  -- the org already follows this person or asked first.)
  if (select account_type = 'org' and not is_private from public.users where id = new.target_id) then
    new.status := 'accepted';
    new.decided_at := new.created_at;
    return new;
  end if;

  select * into v_reverse from public.follows
  where follower_id = new.target_id and target_id = new.follower_id;

  -- The mirror row of a friendship that was just accepted — only between two people.
  -- (A person following an org is accepted at once; that must never let the org
  -- add "friendship" back without the person agreeing.)
  if found and v_reverse.status = 'accepted'
     and (select account_type from public.users where id = new.follower_id) = 'individual' then
    new.status := 'accepted';
    new.decided_at := new.created_at;
    return new;
  elsif found and v_reverse.status = 'pending' then
    -- They asked first: asking back accepts their request (which adds this row).
    update public.follows set status = 'accepted', decided_at = now() where id = v_reverse.id;
    return null;
  end if;

  new.status := 'pending';
  new.decided_at := null;
  return new;
end;
$$;

create or replace function private.after_follow_accepted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- A person accepting = friends (both ways). A private org accepting a follower stays one-way.
  if new.status = 'accepted' and old.status <> 'accepted'
     and (select account_type from public.users where id = new.target_id) = 'individual' then
    insert into public.follows (follower_id, target_id) values (new.target_id, new.follower_id)
    on conflict (target_id, follower_id) do nothing;
  end if;
  return null;
end;
$$;


-- An org going public lets everyone waiting in.
create function private.org_went_public()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.is_private and not new.is_private and new.account_type = 'org' then
    update public.follows set status = 'accepted', decided_at = now()
    where target_id = new.id and status = 'pending';
  end if;
  return null;
end;
$$;
revoke execute on function private.org_went_public() from public, anon, authenticated;
create trigger org_went_public after update of is_private on public.users
  for each row execute function private.org_went_public();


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
  -- A request (not an instant follow): any person, or a private org.
  v_person := (select account_type = 'individual' or is_private from public.users where id = p_target);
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

create or replace function private.activity_visible(p_actor uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.sees_all((select auth.uid()), p_actor);
$$;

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
          or (private.sees_all(me.id, o.id) and (i.hosting or i.visibility = 'public'))
        )
      )
    )
    -- Deleted from their archive: gone for everyone, them included.
    and not exists (select 1 from public.memories m where m.user_id = p_user and m.event_id = i.id and m.deleted);
$$;

create or replace function public.get_followers(p_user uuid, p_limit integer default 50, p_offset integer default 0)
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(json_agg(x order by x.rank, x.followed_at desc), '[]'::json)
  from (
    select fu.id, fu.name, fu.username, fu.avatar_url, fu.account_type,
           coalesce(f.decided_at, f.created_at) as followed_at,
           private.relation((select auth.uid()), fu.id) as relation,
           case when private.relation((select auth.uid()), fu.id) in ('friends', 'following', 'me') then 0 else 1 end as rank
    from public.follows f
    join public.users fu on fu.id = f.follower_id
    join public.users owner on owner.id = p_user
    where f.target_id = p_user and f.status = 'accepted'
      and (select auth.uid()) is not null
      and not public.is_blocked_between((select auth.uid()), fu.id)
      and not public.is_blocked_between((select auth.uid()), p_user)
      and (
        private.sees_all((select auth.uid()), p_user)
        or exists (select 1 from public.follows mine
                   where mine.follower_id = (select auth.uid()) and mine.target_id = fu.id and mine.status = 'accepted')
      )
    order by rank, coalesce(f.decided_at, f.created_at) desc
    limit least(greatest(p_limit, 1), 200) offset greatest(p_offset, 0)
  ) x;
$$;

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
      and (t.id = me.id or not t.is_private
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
    'verified', u.verified_at is not null,
    -- Friends / accepted followers of a private profile see it all, like a public one.
    'sees_all', private.sees_all((select auth.uid()), u.id),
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
    -- You: every past event you hosted or went to (minus ones deleted from your archive).
    -- Others: only what your profile shows them (private profiles: shared events) and
    -- not posts you hid.
    'attended_count', case when u.id = (select auth.uid()) then (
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
        and not exists (select 1 from public.memories m where m.user_id = u.id and m.event_id = e.id and m.deleted)
    ) else (
      select count(*) from private.profile_events(u.id) pe
      join public.events e on e.id = pe.event_id
      where coalesce(e.ends_at, e.date_time) < now()
        and not exists (select 1 from public.memories m where m.user_id = u.id and m.event_id = e.id and m.hidden)
    ) end,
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

create or replace function public.get_suggested_orgs(p_limit integer default 8)
returns table (id uuid, name text, username text, avatar_url text, bio text,
               account_type public.account_type, friends_follow bigint, top_category text)
language sql
stable
security definer
set search_path = ''
as $$
  select u.id, u.name, u.username, u.avatar_url, u.bio, u.account_type,
    (select count(*) from public.follows f
      join public.follows mine on mine.target_id = f.follower_id and mine.follower_id = (select auth.uid())
        and mine.status = 'accepted'
      join public.users fu on fu.id = f.follower_id and fu.account_type = 'individual'
      where f.target_id = u.id and f.status = 'accepted') as friends_follow,
    (select c from public.events e, unnest(e.categories) c
      where e.host_id = u.id and e.status = 'published' and e.visibility = 'public'
      group by c order by count(*) desc, c limit 1) as top_category
  from public.users u
  where (select auth.uid()) is not null
    and u.account_type = 'org'
    and u.verified_at is not null
    and u.onboarded_at is not null
    and u.id <> (select auth.uid())
    and not public.is_blocked_between((select auth.uid()), u.id)
    and not exists (
      select 1 from public.follows f
      where f.follower_id = (select auth.uid()) and f.target_id = u.id
    )
  order by friends_follow desc, u.created_at desc
  limit least(greatest(p_limit, 1), 50);
$$;
