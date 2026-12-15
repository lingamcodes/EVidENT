-- Private event photos (2026-12-16): album photos and memory photos in the 'event-media'
-- bucket stop being public files. A file opens only for a signed-in person allowed to see
-- that photo in the app; the app shows them with short-lived signed links
-- (src/lib/signedUrls.ts).
--
-- Nothing stored changes: media.url, memory_photos.url and memories.photos keep their
-- addresses exactly as they are (".../object/public/event-media/<path>"). They are now
-- only the photo's id; the file behind them needs a signed link. Covers ('event-covers')
-- and profile photos ('avatars') stay public, unchanged.

-- Who may open a file in 'event-media' — the same people who see that photo in the app:
--   • the uploader (their own folder),
--   • an album photo (media): anyone who can see the event, unless blocked either way
--     with the uploader (= the media table's own read rule),
--   • a photo only on someone's memory post (memory_photos): anyone who is shown that post
--     (private.profile_events), not blocked either way, and not if the post is hidden.
-- A small copy ("<name>.t.jpg") follows its full photo ("<name>.m.jpg").
create function public.can_read_event_media(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select (select auth.uid()) as id),
  f as (select regexp_replace(p_name, '\.t\.jpg$', '.m.jpg') as name)
  select (select id from me) is not null and (
    split_part(p_name, '/', 1) = (select id from me)::text
    or exists (
      select 1 from public.media m, f
      where split_part(m.url, '/object/public/event-media/', 2) = f.name
        and public.can_view_event(m.event_id)
        and not public.is_blocked_between((select id from me), m.uploader_id))
    or exists (
      select 1 from public.memory_photos mp, f
      where split_part(mp.url, '/object/public/event-media/', 2) = f.name
        and not public.is_blocked_between((select id from me), mp.user_id)
        and exists (select 1 from private.profile_events(mp.user_id) pe where pe.event_id = mp.event_id)
        and not exists (select 1 from public.memories mm
                        where mm.user_id = mp.user_id and mm.event_id = mp.event_id and mm.hidden
                          and mm.user_id <> (select id from me)))
  );
$$;
revoke execute on function public.can_read_event_media(text) from public, anon;
grant execute on function public.can_read_event_media(text) to authenticated;

-- Fast lookups from a file name to its row.
create index media_file_name_idx on public.media ((split_part(url, '/object/public/event-media/', 2)));
create index memory_photos_file_name_idx on public.memory_photos ((split_part(url, '/object/public/event-media/', 2)));

-- Replaces "Users read their own event photo files" (own folder only) with the wider rule
-- above, which still includes your own folder (needed to list and delete your files).
drop policy "Users read their own event photo files" on storage.objects;
create policy "People who can see a photo read its file" on storage.objects
  for select to authenticated
  using (bucket_id = 'event-media' and public.can_read_event_media(name));

-- The switch: public links to these files stop working. Upload/delete rules are unchanged.
update storage.buckets set public = false where id = 'event-media';
