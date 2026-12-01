-- FRIENDS (person ↔ person) are mutual and need accepting, like LinkedIn:
--   asking = a 'pending' follows row; accepting sets it 'accepted' and adds the
--   mirror row, so a friendship is two accepted rows and every "people I follow"
--   query keeps working with status = 'accepted'. Declining = 'rejected' (the
--   asker isn't told; it stays "Requested" for them). Removing either row of a
--   friendship removes both. Asking someone who already asked you accepts theirs.
-- ORGS are followed: instant and one-way, as before.
-- Writes go through follow_user / unfollow_user / respond_to_request only.
--
-- PRIVATE PROFILES (users.is_private, anyone can switch): other people see only
-- friends and events you have in common; their "is going to" activity shows only
-- to people they follow back (for a person: their friends).

alter table public.users add column is_private boolean not null default false;
grant select (is_private) on public.users to authenticated;
grant update (is_private) on public.users to authenticated;

-- ── Existing follows: a one-way follow of a person becomes a request ──────
update public.follows f set status = 'pending', decided_at = null
from public.users t
where t.id = f.target_id and t.account_type = 'individual'
  and not exists (
    select 1 from public.follows r where r.follower_id = f.target_id and r.target_id = f.follower_id
  );

create index follows_target_status_idx on public.follows (target_id, status);

-- ── Request / accept rules (triggers, so seeds and RPCs behave the same) ─
create function private.before_follow()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reverse public.follows;
begin
  if (select account_type from public.users where id = new.target_id) = 'org' then
    new.status := 'accepted';
    new.decided_at := new.created_at;
    return new;
  end if;

  select * into v_reverse from public.follows
  where follower_id = new.target_id and target_id = new.follower_id;

  if found and v_reverse.status = 'accepted' then
    -- The mirror row of a friendship that was just accepted.
    new.status := 'accepted';
    new.decided_at := new.created_at;
    return new;
  elsif found then
    -- They asked first: asking back accepts their request (which adds this row).
    update public.follows set status = 'accepted', decided_at = now() where id = v_reverse.id;
    return null;
  end if;

  new.status := 'pending';
  new.decided_at := null;
  return new;
end;
$$;
revoke execute on function private.before_follow() from public, anon, authenticated;
create trigger before_follow before insert on public.follows
  for each row execute function private.before_follow();

create function private.after_follow_accepted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'accepted' and old.status <> 'accepted' then
    insert into public.follows (follower_id, target_id) values (new.target_id, new.follower_id)
    on conflict (target_id, follower_id) do nothing;
  end if;
  return null;
end;
$$;
revoke execute on function private.after_follow_accepted() from public, anon, authenticated;
create trigger after_follow_accepted after update of status on public.follows
  for each row execute function private.after_follow_accepted();

-- Ending a friendship from either side removes both rows (org ↔ org follows stay independent).
create function private.after_follow_deleted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status = 'accepted' then
    delete from public.follows f
    using public.users a, public.users b
    where f.follower_id = old.target_id and f.target_id = old.follower_id and f.status = 'accepted'
      and a.id = old.follower_id and b.id = old.target_id
      and (a.account_type = 'individual' or b.account_type = 'individual');
  end if;
  return null;
end;
$$;
revoke execute on function private.after_follow_deleted() from public, anon, authenticated;
create trigger after_follow_deleted after delete on public.follows
  for each row execute function private.after_follow_deleted();

-- ── Reading follows: only your own rows (lists come from get_followers) ──
drop policy "Follows are readable by signed-in users" on public.follows;
create policy "Users read their own follows" on public.follows
  for select to authenticated
  using (follower_id = (select auth.uid()) or target_id = (select auth.uid()));
drop policy "Users follow as themselves" on public.follows;
drop policy "Users unfollow as themselves" on public.follows;
revoke insert, update, delete on public.follows from anon, authenticated;

-- ── Helpers ───────────────────────────────────────────────────────────────
-- How the caller relates to someone: 'me' | 'friends' | 'following' (an org) |
-- 'requested' (you asked) | 'incoming' (they asked you) | 'none'.
create function private.relation(p_me uuid, p_other uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_me = p_other then 'me'
    when exists (select 1 from public.follows f
                 where f.follower_id = p_me and f.target_id = p_other and f.status = 'accepted')
      then case when (select account_type from public.users where id = p_other) = 'org' then 'following' else 'friends' end
    when exists (select 1 from public.follows f where f.follower_id = p_me and f.target_id = p_other)
      then 'requested'
    when exists (select 1 from public.follows f
                 where f.follower_id = p_other and f.target_id = p_me and f.status = 'pending')
      then 'incoming'
    else 'none'
  end;
$$;
revoke execute on function private.relation(uuid, uuid) from public, anon, authenticated;

-- Can the caller see this person's "is going to" activity? Public accounts: yes.
-- Private: only if they follow you back (for a person, that means friends).
create function private.activity_visible(p_actor uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_actor = (select auth.uid())
    or not coalesce((select u.is_private from public.users u where u.id = p_actor), false)
    or exists (select 1 from public.follows f
               where f.follower_id = p_actor and f.target_id = (select auth.uid()) and f.status = 'accepted');
$$;
revoke execute on function private.activity_visible(uuid) from public, anon, authenticated;

-- ── Writes ────────────────────────────────────────────────────────────────
-- Follow an org, or ask a person to be friends (accepts theirs if they asked you).
create function public.follow_user(p_target uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
begin
  if v_me is null then raise exception 'Not signed in'; end if;
  if p_target = v_me then raise exception 'That''s you'; end if;
  if not exists (select 1 from public.users where id = p_target and onboarded_at is not null)
     or public.is_blocked_between(v_me, p_target) then
    raise exception 'Account not found';
  end if;
  insert into public.follows (follower_id, target_id) values (v_me, p_target)
  on conflict (target_id, follower_id) do nothing;
  return private.relation(v_me, p_target);
end;
$$;

-- Unfollow an org, cancel your request, or remove a friend (both sides).
create function public.unfollow_user(p_target uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
begin
  if v_me is null then raise exception 'Not signed in'; end if;
  delete from public.follows where follower_id = v_me and target_id = p_target;
  -- A friend you remove from their side too (their row may be the one left).
  delete from public.follows where follower_id = p_target and target_id = v_me and status = 'accepted'
    and (select account_type from public.users where id = v_me) = 'individual';
  return private.relation(v_me, p_target);
end;
$$;

create function public.respond_to_request(p_requester uuid, p_accept boolean)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
begin
  if v_me is null then raise exception 'Not signed in'; end if;
  update public.follows
    set status = case when p_accept then 'accepted' else 'rejected' end::public.follow_status,
        decided_at = now()
  where follower_id = p_requester and target_id = v_me and status = 'pending';
  if not found then raise exception 'This request is no longer waiting'; end if;
  return private.relation(v_me, p_requester);
end;
$$;

revoke execute on function public.follow_user(uuid) from public, anon;
revoke execute on function public.unfollow_user(uuid) from public, anon;
revoke execute on function public.respond_to_request(uuid, boolean) from public, anon;
grant execute on function public.follow_user(uuid) to authenticated;
grant execute on function public.unfollow_user(uuid) to authenticated;
grant execute on function public.respond_to_request(uuid, boolean) to authenticated;

-- ── "Friends going" counts and faces: friends only (accepted), and a private
--    account's going only shows to people it follows back ──────────────────
create or replace function public.get_event_social(p_event_id uuid)
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select case when not public.can_view_event(p_event_id) then null else (
    select json_build_object(
      'going_count', (select count(*) from public.rsvps
                      where event_id = e.id and status = 'yes' and waitlist_position is null),
      'waitlist_count', (select count(*) from public.rsvps
                         where event_id = e.id and waitlist_position is not null),
      'followed_going_count', (
        select count(*) from public.rsvps r
        join public.follows f on f.target_id = r.user_id and f.follower_id = (select auth.uid())
            and f.status = 'accepted' and private.activity_visible(r.user_id)
        where r.event_id = e.id and r.status = 'yes' and r.waitlist_position is null),
      'followed_going', coalesce((
        select json_agg(json_build_object('id', x.id, 'name', x.name, 'avatar_url', x.avatar_url))
        from (
          select u.id, u.name, u.avatar_url
          from public.rsvps r
          join public.follows f on f.target_id = r.user_id and f.follower_id = (select auth.uid())
            and f.status = 'accepted' and private.activity_visible(r.user_id)
          join public.users u on u.id = r.user_id
          where r.event_id = e.id and r.status = 'yes' and r.waitlist_position is null
          order by r.updated_at desc
          limit 3
        ) x), '[]'::json),
      'my_status', (select r.status from public.rsvps r where r.event_id = e.id and r.user_id = (select auth.uid())),
      'my_waitlist_rank', (
        select count(*) from public.rsvps w, public.rsvps me
        where me.event_id = e.id and me.user_id = (select auth.uid()) and me.waitlist_position is not null
          and w.event_id = e.id and w.waitlist_position is not null
          and w.waitlist_position <= me.waitlist_position),
      'rsvp_open', (
        e.status = 'published'
        and (e.rsvp_by is null or now() <= e.rsvp_by)
        and (e.date_time is null or now() <= e.date_time)),
      'has_questions', exists (select 1 from public.event_questions q where q.event_id = e.id)
    )
    from public.events e where e.id = p_event_id
  ) end;
$$;

create or replace function public.get_my_going()
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(json_agg(x order by x.date_time nulls last), '[]'::json)
  from (
    select e.id as event_id, e.title, e.date_time, e.ends_at, e.location, e.cover_image,
           h.name as host_name, h.username as host_username,
           r.waitlist_position is not null as waitlisted,
           (select count(*) from public.rsvps g
            where g.event_id = e.id and g.status = 'yes' and g.waitlist_position is null) as going_count,
           (select count(*) from public.rsvps g
            join public.follows f on f.target_id = g.user_id and f.follower_id = (select auth.uid())
            and f.status = 'accepted' and private.activity_visible(g.user_id)
            where g.event_id = e.id and g.status = 'yes' and g.waitlist_position is null) as friends_going,
           coalesce((
             select json_agg(json_build_object('id', p.id, 'name', p.name, 'avatar_url', p.avatar_url))
             from (
               select fu.id, fu.name, fu.avatar_url
               from public.rsvps g
               join public.follows f on f.target_id = g.user_id and f.follower_id = (select auth.uid())
            and f.status = 'accepted' and private.activity_visible(g.user_id)
               join public.users fu on fu.id = g.user_id
               where g.event_id = e.id and g.status = 'yes' and g.waitlist_position is null
               order by g.updated_at desc
               limit 3
             ) p), '[]'::json) as friends_going_people
    from public.rsvps r
    join public.events e on e.id = r.event_id
    join public.users h on h.id = e.host_id
    where r.user_id = (select auth.uid())
      and r.status = 'yes'
      and e.status = 'published'
      and (coalesce(e.ends_at, e.date_time) is null or coalesce(e.ends_at, e.date_time) > now())
  ) x;
$$;

create or replace function public.get_my_invites()
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(json_agg(x order by x.date_time nulls last), '[]'::json)
  from (
    select e.id as event_id, e.title, e.date_time, e.location, e.cover_image, e.rsvp_by,
           u.name as inviter_name, u.avatar_url as inviter_avatar_url,
           h.name as host_name, h.username as host_username,
           i.created_at as invited_at,
           (select count(*) from public.rsvps r
            join public.follows f on f.target_id = r.user_id and f.follower_id = (select auth.uid())
            and f.status = 'accepted' and private.activity_visible(r.user_id)
            where r.event_id = e.id and r.status = 'yes' and r.waitlist_position is null) as friends_going,
           coalesce((
             select json_agg(json_build_object('id', p.id, 'name', p.name, 'avatar_url', p.avatar_url))
             from (
               select fu.id, fu.name, fu.avatar_url
               from public.rsvps r
               join public.follows f on f.target_id = r.user_id and f.follower_id = (select auth.uid())
            and f.status = 'accepted' and private.activity_visible(r.user_id)
               join public.users fu on fu.id = r.user_id
               where r.event_id = e.id and r.status = 'yes' and r.waitlist_position is null
               order by r.updated_at desc
               limit 3
             ) p), '[]'::json) as friends_going_people,
           exists (select 1 from public.event_questions q where q.event_id = e.id) as has_questions,
           (select r.status from public.rsvps r where r.event_id = e.id and r.user_id = (select auth.uid())) as my_status
    from public.event_invites i
    join public.events e on e.id = i.event_id
    join public.users u on u.id = i.invited_by
    join public.users h on h.id = e.host_id
    where i.invitee_id = (select auth.uid())
      and e.status = 'published'
      and not public.is_blocked_between((select auth.uid()), e.host_id)
      and not public.is_blocked_between((select auth.uid()), i.invited_by)
      and e.host_id <> (select auth.uid())
      and (coalesce(e.ends_at, e.date_time) is null or coalesce(e.ends_at, e.date_time) > now())
  ) x;
$$;

-- ── Profile events: hosted + going, filtered by privacy ──────────────────
-- Yours: everything you host or go to. Someone public: what they host that you
-- can see, public events they go to, and anything you share. Someone private:
-- only what you share (you host it, you're going, or it's theirs and you're invited).
create function private.profile_events(p_user uuid)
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
    );
$$;
revoke execute on function private.profile_events(uuid) from public, anon, authenticated;

create function public.get_profile_events(p_user uuid, p_when text, p_limit integer default 60)
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(json_agg(json_build_object(
           'id', x.id, 'title', x.title, 'date_time', x.date_time, 'ends_at', x.ends_at,
           'location', x.location, 'cover_image', x.cover_image, 'hosting', x.hosting)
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
revoke execute on function public.get_profile_events(uuid, text, integer) from public, anon;
grant execute on function public.get_profile_events(uuid, text, integer) to authenticated;

-- ── Profile ───────────────────────────────────────────────────────────────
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
    ),
    'attended_count', (
      select count(*) from public.rsvps r
      join public.events e on e.id = r.event_id
      where r.user_id = u.id and r.status = 'yes' and r.waitlist_position is null
        and e.status = 'published'
        and coalesce(e.ends_at, e.date_time) < now()
        and (u.id = (select auth.uid()) or (e.visibility = 'public' and public.can_view_event(e.id)))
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

-- Friends / followers list. On a private profile (not yours) only mutual ones.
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
        not owner.is_private
        or p_user = (select auth.uid())
        or exists (select 1 from public.follows mine
                   where mine.follower_id = (select auth.uid()) and mine.target_id = fu.id and mine.status = 'accepted')
      )
    order by rank, coalesce(f.decided_at, f.created_at) desc
    limit least(greatest(p_limit, 1), 200) offset greatest(p_offset, 0)
  ) x;
$$;

-- ── Home → Friends ───────────────────────────────────────────────────────
-- Friend requests to you (newest first, always at the top), then activity:
--   going     friend is going to a PUBLIC event (private accounts: only if they follow you back)
--   hosting   friend / followed org published an event you can see
--   friends   friend became friends with someone (once per pair; a private
--             person's new friendships show only to their own friends)
--   followed  friend followed an org
--   accepted  someone accepted your request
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
           null::uuid as event_id, null::text as target, a.avatar_url as thumb, f.follower_id as target_user_id
    from public.follows f
    join public.users a on a.id = f.follower_id, me
    where f.target_id = me.id and f.status = 'pending'
      and not public.is_blocked_between(me.id, f.follower_id)
    order by f.created_at desc
    limit 50
  ),
  items as (
    select r.updated_at as at, r.user_id as actor_id, 'going' as verb,
           e.id as event_id, e.title as target, e.cover_image as thumb, null::uuid as target_user_id
    from public.rsvps r
    join followed fo on fo.id = r.user_id
    join public.events e on e.id = r.event_id
    where r.status = 'yes' and r.waitlist_position is null
      and e.status = 'published' and e.visibility = 'public'
      and not public.is_blocked_between((select auth.uid()), e.host_id)
      and private.activity_visible(r.user_id)
    union all
    select e.created_at, e.host_id, 'hosting', e.id, e.title, e.cover_image, null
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
           case when t.id = me.id then a.id else t.id end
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
           'thumb', i.thumb, 'target_user_id', i.target_user_id,
           'actor_id', a.id, 'actor_name', a.name, 'actor_avatar_url', a.avatar_url)
         order by i.is_request desc, i.at desc), '[]'::json)
  from (
    select *, true as is_request from requests
    union all
    select * from (
      select *, false as is_request from items order by at desc limit least(greatest(p_limit, 1), 50)
    ) recent
  ) i
  join public.users a on a.id = i.actor_id;
$$;
