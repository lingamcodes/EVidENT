-- Security fix (2026-12-03 nightly check): photo links had to CONTAIN
-- "/storage/v1/object/public/event-media/<your id>/" anywhere, so a crafted outside
-- link (https://evil.example/?x=/storage/.../<your id>/) passed and could put an
-- outside image (tracking pixel, anything) into an album or post. Now the link must
-- BE a file in your own folder of THIS project's storage (the host the request came
-- in on), with no query or fragment.

create or replace function public.is_my_event_media_url(p_url text)
returns boolean
language sql
stable
set search_path = ''
as $$
  -- The request's own host (e.g. <ref>.supabase.co) — requests only reach this project
  -- through it — so another Supabase project's bucket doesn't count. Only a plain file
  -- name in your own folder, no query or fragment.
  select starts_with(
           p_url,
           'https://' || (current_setting('request.headers', true)::json ->> 'host')
           || '/storage/v1/object/public/event-media/' || (select auth.uid())::text || '/')
     and p_url ~ '^https://[^/?#]+/storage/v1/object/public/event-media/[0-9a-f-]+/[A-Za-z0-9._-]+$';
$$;
revoke execute on function public.is_my_event_media_url(text) from public, anon;
grant execute on function public.is_my_event_media_url(text) to authenticated;

drop policy "Hosts and guests who went add photos" on public.media;
create policy "Hosts and guests who went add photos" on public.media
  for insert to authenticated
  with check (
    uploader_id = (select auth.uid())
    and type = 'photo'
    and public.can_view_event(event_id)
    and (
      public.is_event_host(event_id)
      or exists (
        select 1 from public.rsvps r
        where r.event_id = media.event_id and r.user_id = (select auth.uid())
          and r.status = 'yes' and r.waitlist_position is null
      )
    )
    and exists (select 1 from public.events e where e.id = media.event_id and e.status = 'published')
    and public.is_my_event_media_url(url)
    and public.my_event_photo_count(event_id) < 50
  );

create or replace function public.add_memory_photo(p_event uuid, p_url text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
begin
  if v_me is null or not private.went_to(v_me, p_event) then
    raise exception 'Only people who went can add photos to this memory';
  end if;
  if not public.is_my_event_media_url(p_url) then
    raise exception 'Upload the photo first';
  end if;
  if public.my_event_photo_count(p_event) >= 50 then
    raise exception 'You can add up to 50 photos per event.';
  end if;
  insert into public.memory_photos (user_id, event_id, url) values (v_me, p_event, p_url)
  on conflict do nothing;
  update public.memories set photos = photos || p_url, updated_at = now()
  where user_id = v_me and event_id = p_event and photos is not null
    and not (p_url = any (photos)) and cardinality(photos) < 60;
end;
$$;
