-- Block & report (store requirement for apps with user content).
--
-- BLOCK: either side blocking hides each from the other everywhere: profiles,
-- events (can_view_event), feed, invites, participant and follower lists.
-- Blocking also removes follows both ways and takes the blocked person off the
-- blocker's events (their RSVPs and invites there). New follows/invites between
-- them are refused. The blocker can still open the blocked profile to Unblock.
--
-- REPORT: people or events, with a reason. Insert-only for users (reviewed in
-- the Supabase dashboard), at most 20 per person per day.

create table public.blocks (
  blocker_id uuid not null default auth.uid() references public.users (id) on delete cascade,
  blocked_id uuid not null references public.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index blocks_blocked_id_idx on public.blocks (blocked_id);

alter table public.blocks enable row level security;
create policy "Own blocks readable" on public.blocks
  for select to authenticated using (blocker_id = (select auth.uid()));
create policy "Block as yourself" on public.blocks
  for insert to authenticated with check (blocker_id = (select auth.uid()));
create policy "Unblock your own blocks" on public.blocks
  for delete to authenticated using (blocker_id = (select auth.uid()));
revoke all on public.blocks from anon;
grant select, insert, delete on public.blocks to authenticated;

-- Is there a block either way between a and b? Only answers when the caller is
-- one of the two, so nobody can probe who blocked whom.
create function public.is_blocked_between(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select ((select auth.uid()) in (a, b)) and exists (
    select 1 from public.blocks bl
    where (bl.blocker_id = a and bl.blocked_id = b) or (bl.blocker_id = b and bl.blocked_id = a)
  );
$$;
revoke execute on function public.is_blocked_between(uuid, uuid) from public, anon;
grant execute on function public.is_blocked_between(uuid, uuid) to authenticated;

-- Blocking cleans up: follows both ways; their RSVPs/invites on your events.
create function private.on_block()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.follows
    where (follower_id = new.blocker_id and target_id = new.blocked_id)
       or (follower_id = new.blocked_id and target_id = new.blocker_id);
  delete from public.rsvps r using public.events e
    where r.event_id = e.id and e.host_id = new.blocker_id and r.user_id = new.blocked_id;
  delete from public.event_invites i using public.events e
    where i.event_id = e.id and e.host_id = new.blocker_id and i.invitee_id = new.blocked_id;
  return new;
end;
$$;
revoke execute on function private.on_block() from public, anon, authenticated;
create trigger on_block after insert on public.blocks
  for each row execute function private.on_block();

-- No new follows or invites across a block.
drop policy "Users follow as themselves" on public.follows;
create policy "Users follow as themselves" on public.follows
  for insert to authenticated
  with check (follower_id = (select auth.uid()) and not public.is_blocked_between(follower_id, target_id));

drop policy "Allowed users invite as themselves" on public.event_invites;
create policy "Allowed users invite as themselves" on public.event_invites
  for insert to authenticated
  with check (
    invited_by = (select auth.uid())
    and public.can_invite_to_event(event_id)
    and not public.is_blocked_between(invited_by, invitee_id)
  );

-- ── Reports ──────────────────────────────────────────────────────────────
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid default auth.uid() references public.users (id) on delete set null,
  target_user_id uuid references public.users (id) on delete set null,
  target_event_id uuid references public.events (id) on delete set null,
  reason text not null check (reason in ('spam', 'harassment', 'inappropriate', 'impersonation', 'safety', 'other')),
  details text check (char_length(details) <= 1000),
  status text not null default 'open' check (status in ('open', 'reviewed', 'actioned')),
  created_at timestamptz not null default now(),
  check (target_user_id is not null or target_event_id is not null)
);
create index reports_reporter_idx on public.reports (reporter_id, created_at);

alter table public.reports enable row level security;

-- At most 20 reports per person per day (a trigger: no extra grants needed).
create function private.limit_reports()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.reports
      where reporter_id = new.reporter_id and created_at > now() - interval '1 day') >= 20 then
    raise exception 'You''ve sent a lot of reports today. Try again tomorrow.';
  end if;
  return new;
end;
$$;
revoke execute on function private.limit_reports() from public, anon, authenticated;
create trigger limit_reports before insert on public.reports
  for each row execute function private.limit_reports();

create policy "Report as yourself" on public.reports
  for insert to authenticated
  with check (reporter_id = (select auth.uid()) and status = 'open');
revoke all on public.reports from anon;
grant insert on public.reports to authenticated;

-- ── Visibility functions, now block-aware ───────────────────────────────
create or replace function public.can_view_event(target_event_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.events e
    where e.id = target_event_id
      and (
        e.host_id = (select auth.uid())
        or (
          e.status = 'published'
          and not public.is_blocked_between((select auth.uid()), e.host_id)
          and (
            e.visibility = 'public'
            or exists (
              select 1 from public.rsvps r
              where r.event_id = e.id and r.user_id = (select auth.uid())
            )
            or exists (
              select 1 from public.event_invites i
              where i.event_id = e.id and i.invitee_id = (select auth.uid())
            )
          )
        )
      )
  );
$$;

create or replace function public.get_home_feed(p_limit integer default 30)
returns json
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select (select auth.uid()) as id),
  followed as (select f.target_id as id from public.follows f, me where f.follower_id = me.id),
  items as (
    select r.updated_at as at, r.user_id as actor_id, 'going' as verb,
           e.id as event_id, e.title as target, e.cover_image as thumb, null::uuid as target_user_id
    from public.rsvps r
    join followed fo on fo.id = r.user_id
    join public.events e on e.id = r.event_id
    where r.status = 'yes' and r.waitlist_position is null
      and e.status = 'published' and e.visibility = 'public'
      and not public.is_blocked_between((select auth.uid()), e.host_id)
    union all
    select e.created_at, e.host_id, 'hosting', e.id, e.title, e.cover_image, null
    from public.events e
    join followed fo on fo.id = e.host_id
    where e.status = 'published' and public.can_view_event(e.id)
    union all
    select f2.created_at, f2.follower_id, 'followed', null, t.name, t.avatar_url, t.id
    from public.follows f2
    join followed fo on fo.id = f2.follower_id
    join public.users t on t.id = f2.target_id
    where not public.is_blocked_between((select auth.uid()), t.id)
  )
  select coalesce(json_agg(json_build_object(
           'at', i.at, 'verb', i.verb, 'event_id', i.event_id, 'target', i.target,
           'thumb', i.thumb, 'target_user_id', i.target_user_id,
           'actor_id', a.id, 'actor_name', a.name, 'actor_avatar_url', a.avatar_url)
         order by i.at desc), '[]'::json)
  from (select * from items order by at desc limit least(greatest(p_limit, 1), 50)) i
  join public.users a on a.id = i.actor_id;
$$;

create or replace function public.get_event_participants(p_event_id uuid)
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(json_agg(json_build_object('id', u.id, 'name', u.name, 'avatar_url', u.avatar_url)
                           order by r.created_at), '[]'::json)
  from public.rsvps r
  join public.users u on u.id = r.user_id
  where r.event_id = p_event_id
    and r.status = 'yes'
    and r.waitlist_position is null
    and not public.is_blocked_between((select auth.uid()), u.id)
    and (
      public.is_event_host(p_event_id)
      or exists (
        select 1 from public.rsvps me
        where me.event_id = p_event_id
          and me.user_id = (select auth.uid())
          and me.status = 'yes'
          and me.waitlist_position is null
      )
    );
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
            where r.event_id = e.id and r.status = 'yes' and r.waitlist_position is null) as friends_going,
           coalesce((
             select json_agg(json_build_object('id', p.id, 'name', p.name, 'avatar_url', p.avatar_url))
             from (
               select fu.id, fu.name, fu.avatar_url
               from public.rsvps r
               join public.follows f on f.target_id = r.user_id and f.follower_id = (select auth.uid())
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

create or replace function public.get_followers(p_user uuid, p_limit integer default 50, p_offset integer default 0)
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
      and not public.is_blocked_between((select auth.uid()), fu.id)
      and not public.is_blocked_between((select auth.uid()), p_user)
    order by i_follow desc, f.created_at desc
    limit least(greatest(p_limit, 1), 200) offset greatest(p_offset, 0)
  ) x;
$$;
