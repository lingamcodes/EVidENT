-- Social links on profiles: an Instagram handle and a LinkedIn profile/page URL,
-- shown as icons above the stats. Optional; readable like bio (also on private
-- profiles). The app normalises what people type; the checks keep stored values
-- to a plain handle / a linkedin.com URL so they're safe to open as links.

alter table public.users
  add column instagram text
    check (instagram ~ '^[A-Za-z0-9._]{1,30}$'),
  add column linkedin text
    check (length(linkedin) <= 200
           and linkedin ~ '^https://www\.linkedin\.com/(in|company|school)/[A-Za-z0-9_%-]+/?$');
grant select (instagram, linkedin) on public.users to authenticated;
grant update (instagram, linkedin) on public.users to authenticated;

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
