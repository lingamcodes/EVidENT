-- Profiles (designs 3b org / 3c personal): one summary call and a follower list.
-- Counts only include events the CALLER may see (can_view_event), so a profile
-- never reveals that someone hosts private events you're not part of.
-- The event lists themselves are read straight from public.events (RLS applies).

create function public.get_profile(p_user uuid)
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
    and (select auth.uid()) is not null;
$$;

-- Everyone following a profile: people you follow first, then newest.
create function public.get_followers(p_user uuid, p_limit integer default 50, p_offset integer default 0)
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(json_agg(x order by x.i_follow desc, x.followed_at desc), '[]'::json)
  from (
    select fu.id, fu.name, fu.username, fu.avatar_url, fu.account_type, f.created_at as followed_at,
           exists (
             select 1 from public.follows mine
             where mine.follower_id = (select auth.uid()) and mine.target_id = fu.id
           ) as i_follow
    from public.follows f
    join public.users fu on fu.id = f.follower_id
    where f.target_id = p_user
      and (select auth.uid()) is not null
    order by i_follow desc, f.created_at desc
    limit least(greatest(p_limit, 1), 200) offset greatest(p_offset, 0)
  ) x;
$$;

-- Profiles show a host's events in time order.
create index events_host_date_idx on public.events (host_id, date_time);

revoke execute on function public.get_profile(uuid) from public, anon;
revoke execute on function public.get_followers(uuid, integer, integer) from public, anon;
grant execute on function public.get_profile(uuid) to authenticated;
grant execute on function public.get_followers(uuid, integer, integer) to authenticated;
