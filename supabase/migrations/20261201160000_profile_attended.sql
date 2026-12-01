-- Profiles show "Events attended": past published events the person was going to
-- (confirmed, not waitlisted). Your own count includes everything; for anyone
-- else only PUBLIC events count, the same rule as the feed's "is going to"
-- (other people's RSVPs to private events stay private).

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
    'is_me', u.id = (select auth.uid()),
    'blocked_by_me', exists (
      select 1 from public.blocks b where b.blocker_id = (select auth.uid()) and b.blocked_id = u.id
    ),
    'is_following', exists (
      select 1 from public.follows f where f.target_id = u.id and f.follower_id = (select auth.uid())
    ),
    'followers_count', (select count(*) from public.follows f where f.target_id = u.id),
    'upcoming_count', (
      select count(*) from public.events e
      where e.host_id = u.id and e.status = 'published'
        and coalesce(e.ends_at, e.date_time) >= now()
        and public.can_view_event(e.id)
    ),
    'past_count', (
      select count(*) from public.events e
      where e.host_id = u.id and e.status = 'published'
        and coalesce(e.ends_at, e.date_time) < now()
        and public.can_view_event(e.id)
    ),
    'attended_count', (
      select count(*) from public.rsvps r
      join public.events e on e.id = r.event_id
      where r.user_id = u.id and r.status = 'yes' and r.waitlist_position is null
        and e.status = 'published'
        and coalesce(e.ends_at, e.date_time) < now()
        and (u.id = (select auth.uid()) or (e.visibility = 'public' and public.can_view_event(e.id)))
    ),
    -- "Followed by N friends": people you follow who follow this profile.
    'mutual_count', (
      select count(*) from public.follows f
      join public.follows mine on mine.follower_id = (select auth.uid()) and mine.target_id = f.follower_id
      where f.target_id = u.id
    ),
    'mutuals', coalesce((
      select json_agg(json_build_object('id', x.id, 'name', x.name, 'avatar_url', x.avatar_url))
      from (
        select fu.id, fu.name, fu.avatar_url
        from public.follows f
        join public.follows mine on mine.follower_id = (select auth.uid()) and mine.target_id = f.follower_id
        join public.users fu on fu.id = f.follower_id
        where f.target_id = u.id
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
