-- EDIT MEMORY: the ··· on your own Archive posts (events you hosted or went to).
--   • Add photos: YOUR photos of the event, only on your post — never added to the
--     event's shared album. Rows in memory_photos; files in Storage bucket
--     'event-media' at <user_id>/<event_id>-<ts>-<n>.jpg. Seen by whoever can see the
--     post on your profile (public/private rules as usual).
--   • Choose which photos show: memories.photos, an ordered list of URLs picked from
--     the event's cover + shared album + your own photos. Photos that later stop
--     belonging to the event / you drop out automatically.
--   • Hide from my profile: memories.hidden. Others don't see the post (or count it
--     in Archive); you still do, marked Hidden.
-- Writes only via add_memory_photo / save_memory.

-- ── Photos bucket ─────────────────────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('event-media', 'event-media', true, 3145728, array['image/jpeg']);

create policy "Users read their own event photo files" on storage.objects
  for select to authenticated
  using (bucket_id = 'event-media' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Users upload event photos to their folder" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'event-media' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Users delete their own event photo files" on storage.objects
  for delete to authenticated
  using (bucket_id = 'event-media' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ── Tables ────────────────────────────────────────────────────────────────
create table public.memories (
  user_id uuid not null references public.users (id) on delete cascade,
  event_id uuid not null references public.events (id) on delete cascade,
  hidden boolean not null default false,
  -- null = the default (cover, your photos, then the shared album)
  photos text[] check (photos is null or cardinality(photos) between 1 and 60),
  updated_at timestamptz not null default now(),
  primary key (user_id, event_id)
);
create index memories_event_idx on public.memories (event_id);

create table public.memory_photos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  event_id uuid not null references public.events (id) on delete cascade,
  url text not null,
  created_at timestamptz not null default now(),
  unique (user_id, event_id, url)
);
create index memory_photos_event_idx on public.memory_photos (event_id);

alter table public.memories enable row level security;
alter table public.memory_photos enable row level security;
create policy "Users read their own memories" on public.memories
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Users read their own memory photos" on public.memory_photos
  for select to authenticated using (user_id = (select auth.uid()));
revoke insert, update, delete on public.memories, public.memory_photos from anon, authenticated;

-- Hosted it, or was confirmed going.
create function private.went_to(p_user uuid, p_event uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.events e where e.id = p_event and e.host_id = p_user)
      or exists (select 1 from public.rsvps r
                 where r.event_id = p_event and r.user_id = p_user
                   and r.status = 'yes' and r.waitlist_position is null);
$$;
revoke execute on function private.went_to(uuid, uuid) from public, anon, authenticated;

-- The photos someone's post can use, in default order: cover, their own photos,
-- then the shared album (photos from people blocked by/blocking the owner left out).
create function private.memory_choices(p_user uuid, p_event uuid)
returns table (url text, ord bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select c.url, row_number() over (order by c.grp, c.at)
  from (
    select e.cover_image as url, 0 as grp, e.created_at as at
    from public.events e where e.id = p_event and e.cover_image is not null
    union all
    select mp.url, 1, mp.created_at from public.memory_photos mp
    where mp.user_id = p_user and mp.event_id = p_event
    union all
    select md.url, 2, md.created_at from public.media md
    where md.event_id = p_event and md.type = 'photo'
      and not exists (select 1 from public.blocks b
                      where (b.blocker_id = p_user and b.blocked_id = md.uploader_id)
                         or (b.blocker_id = md.uploader_id and b.blocked_id = p_user))
  ) c;
$$;
revoke execute on function private.memory_choices(uuid, uuid) from public, anon, authenticated;

-- What the Edit memory popup needs: photos to choose from, what's chosen, hidden.
create function public.get_memory(p_event uuid)
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select case when not private.went_to((select auth.uid()), p_event) then null else json_build_object(
    'hidden', coalesce((select m.hidden from public.memories m
                        where m.user_id = (select auth.uid()) and m.event_id = p_event), false),
    'photos', (select m.photos from public.memories m
               where m.user_id = (select auth.uid()) and m.event_id = p_event),
    'choices', (select coalesce(json_agg(json_build_object(
                         'url', c.url,
                         'mine', exists (select 1 from public.memory_photos mp
                                         where mp.user_id = (select auth.uid()) and mp.event_id = p_event
                                           and mp.url = c.url))
                       order by c.ord), '[]'::json)
                from private.memory_choices((select auth.uid()), p_event) c)
  ) end;
$$;
revoke execute on function public.get_memory(uuid) from public, anon;
grant execute on function public.get_memory(uuid) to authenticated;

-- Add one of your photos to your memory (after uploading the file). Max 30 per event.
-- If you've chosen photos already, the new one is added to the end of your choice.
create function public.add_memory_photo(p_event uuid, p_url text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_prefix text;
begin
  if v_me is null or not private.went_to(v_me, p_event) then
    raise exception 'Only people who went can add photos to this memory';
  end if;
  -- Must be a file in your own folder of the event-media bucket.
  v_prefix := '/storage/v1/object/public/event-media/' || v_me::text || '/';
  if position(v_prefix in p_url) = 0 or p_url !~ '^https://' then
    raise exception 'Upload the photo first';
  end if;
  if (select count(*) from public.memory_photos where user_id = v_me and event_id = p_event) >= 30 then
    raise exception 'You can add up to 30 photos to a memory.';
  end if;
  insert into public.memory_photos (user_id, event_id, url) values (v_me, p_event, p_url)
  on conflict do nothing;
  update public.memories set photos = photos || p_url, updated_at = now()
  where user_id = v_me and event_id = p_event and photos is not null
    and not (p_url = any (photos)) and cardinality(photos) < 60;
end;
$$;
revoke execute on function public.add_memory_photo(uuid, text) from public, anon;
grant execute on function public.add_memory_photo(uuid, text) to authenticated;

-- Save your memory of an event. p_photos null = default; every URL must be one
-- of the post's choices (cover, your photos, the shared album).
create function public.save_memory(p_event uuid, p_hidden boolean, p_photos text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
begin
  if v_me is null or not private.went_to(v_me, p_event) then
    raise exception 'Only people who went can edit this memory';
  end if;
  if p_photos is not null and (
       cardinality(p_photos) = 0
       or cardinality(p_photos) > 60
       or cardinality(p_photos) <> (select count(distinct x) from unnest(p_photos) x)
       or exists (select 1 from unnest(p_photos) x
                  where x not in (select c.url from private.memory_choices(v_me, p_event) c))
     ) then
    raise exception 'Pick at least one of this event''s photos';
  end if;
  insert into public.memories (user_id, event_id, hidden, photos)
  values (v_me, p_event, coalesce(p_hidden, false), p_photos)
  on conflict (user_id, event_id)
  do update set hidden = excluded.hidden, photos = excluded.photos, updated_at = now();
end;
$$;
revoke execute on function public.save_memory(uuid, boolean, text[]) from public, anon;
grant execute on function public.save_memory(uuid, boolean, text[]) to authenticated;

-- ── Profile events apply the owner's memory ───────────────────────────────
-- Past posts: the owner's chosen photos (still valid, in their order), or by
-- default cover + their own photos + shared album. Hidden posts only for the owner.
create or replace function public.get_profile_events(p_user uuid, p_when text, p_limit integer default 60)
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(json_agg(json_build_object(
           'id', x.id, 'title', x.title, 'date_time', x.date_time, 'ends_at', x.ends_at,
           'location', x.location, 'hosting', x.hosting, 'hidden', x.hidden,
           'cover_image', coalesce(x.photos[1], x.cover_image),
           'album', coalesce(to_json(x.photos[2:]), '[]'::json),
           'went', case when p_when = 'upcoming' then null else private.event_went(x.id) end)
         order by case when p_when = 'upcoming' then x.date_time end asc,
                  case when p_when <> 'upcoming' then x.date_time end desc), '[]'::json)
  from (
    select e.id, e.title, e.date_time, e.ends_at, e.location, e.cover_image, pe.hosting,
           coalesce(mem.hidden, false) as hidden,
           coalesce(
             -- Chosen photos that are still valid, in the owner's order…
             (select array_agg(c.url order by k.ord)
              from unnest(mem.photos) with ordinality k(url, ord)
              join private.memory_choices(p_user, e.id) c on c.url = k.url),
             -- …or the default (up to 30).
             (select array_agg(c.url order by c.ord)
              from private.memory_choices(p_user, e.id) c where c.ord <= 30)
           ) as photos
    from private.profile_events(p_user) pe
    join public.events e on e.id = pe.event_id
    left join public.memories mem on mem.user_id = p_user and mem.event_id = e.id
    -- Ongoing events (started, not ended) count as upcoming.
    where case when p_when = 'upcoming'
               then coalesce(e.ends_at, e.date_time) >= now()
               else coalesce(e.ends_at, e.date_time) < now() end
      and (not coalesce(mem.hidden, false) or p_user = (select auth.uid()))
    order by case when p_when = 'upcoming' then e.date_time end asc,
             case when p_when <> 'upcoming' then e.date_time end desc
    limit least(greatest(p_limit, 1), 100)
  ) x;
$$;

-- get_profile: Archive count leaves out posts hidden from others.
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
