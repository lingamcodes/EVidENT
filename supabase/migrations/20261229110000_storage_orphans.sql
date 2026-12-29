-- Storage clean-up, step 1: FIND files nothing points to (nothing is deleted here).
--
-- Files can be left behind: a cover picked in the event form but never saved, a cover or
-- payment QR replaced, an event deleted, or an app that lost its connection before it
-- removed a photo. They cost storage but nobody can see them.
--
-- public.storage_orphans(min_age) lists every file in our four buckets that no row refers
-- to and that is older than min_age (default 2 days, so uploads in progress are never
-- counted). Only the service role can run it: from the SQL editor (as postgres) or the
-- Edge Function `clean-storage`, which deletes them through the Storage API when asked.
--
-- A file counts as used when any of these refers to it (the "<name>.t.jpg" small copy of
-- a used "<name>.m.jpg" counts too):
--   avatars         users.avatar_url
--   event-covers    events.cover_image, event_questions.image_url
--   event-media     media.url, media.thumbnail_url, memory_photos.url, memories.photos,
--                   events.cover_image (if ever pointed there)
--   event-payments  event_payments.qr_path (a path, not a URL)
-- URLs are matched on their ".../object/<kind>/<bucket>/<path>" part, query string removed.

create or replace function public.storage_orphans(p_min_age interval default interval '2 days')
returns table (bucket text, name text, size bigint, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  with urls as (
    select avatar_url as u from public.users where avatar_url is not null
    union all select cover_image from public.events where cover_image is not null
    union all select image_url from public.event_questions where image_url is not null
    union all select url from public.media where url is not null
    union all select thumbnail_url from public.media where thumbnail_url is not null
    union all select url from public.memory_photos where url is not null
    union all select unnest(photos) from public.memories where photos is not null
  ),
  keys as (
    select m[1] as bucket, m[2] as name
    from urls, regexp_match(split_part(u, '?', 1), '/storage/v1/object/[a-z]+/([^/]+)/(.+)$') as m
    where m is not null
    union all
    select 'event-payments', qr_path from public.event_payments where qr_path is not null
  ),
  used as (
    select bucket, name from keys
    union all
    select bucket, regexp_replace(name, '\.m\.jpg$', '.t.jpg') from keys where name ~ '\.m\.jpg$'
  )
  select o.bucket_id::text, o.name::text, (o.metadata ->> 'size')::bigint, o.created_at
  from storage.objects o
  where o.bucket_id in ('avatars', 'event-covers', 'event-media', 'event-payments')
    and o.created_at < now() - p_min_age
    and o.name !~ '(^|/)\.emptyFolderPlaceholder$'
    and not exists (select 1 from used u where u.bucket = o.bucket_id and u.name = o.name)
  order by o.bucket_id, o.created_at;
$$;

revoke execute on function public.storage_orphans(interval) from public, anon, authenticated;
grant execute on function public.storage_orphans(interval) to service_role;
