-- Fixes from the full-branch review (2026-12-04):
-- 1. An org could become "friends" with anyone who follows it: following an org is
--    accepted at once, and the org's follow back was then treated as the mirror of an
--    accepted friendship. Mirror rows are now only accepted between two people.
-- 2. "Events attended" on someone else's profile counted every public event they went
--    to — even on a private profile, and including posts they hid. Others now get the
--    count of what the profile actually shows them.
-- 3. Deleting your account while going to a full event never gave the spot to the
--    waitlist. The first waitlisted guest is promoted first, as when a guest leaves.

-- 1 ──
create or replace function private.before_follow()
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

-- 2 ──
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

-- 3 ──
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
  -- Free your spots first, so each full event's waitlist moves up (as when you leave).
  for v_event in
    delete from public.rsvps r
    where r.user_id = v_uid and r.status = 'yes' and r.waitlist_position is null
    returning r.event_id
  loop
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
