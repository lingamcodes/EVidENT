-- EVENT PHOTOS (MVP feature 6): the shared album on the event page.
--   • Added by the host and guests confirmed going, any time (before, during, after).
--     Files: Storage bucket 'event-media' at <user_id>/<event_id>-<ts>-<n>.jpg
--     (1600px JPEG) — the media row's url must point into the uploader's own folder.
--     At most 100 photos per person per event.
--   • Seen by anyone who can see the event (as before), except photos from people
--     blocked by / blocking you. They also show on attendees' Archive posts by default.
--   • Removed by whoever added them, or by the host (moderation). The app deletes
--     the file when it's your own.

-- Counting media inside media's own policy would recurse, so it's a definer helper
-- (public, like is_event_host, so policies can call it; it only counts your own).
create or replace function public.my_event_photo_count(p_event uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select count(*) from public.media where event_id = p_event and uploader_id = (select auth.uid());
$$;
revoke execute on function public.my_event_photo_count(uuid) from public, anon;
grant execute on function public.my_event_photo_count(uuid) to authenticated;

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
    and position('/storage/v1/object/public/event-media/' || (select auth.uid())::text || '/' in url) > 0
    and url ~ '^https://'
    and public.my_event_photo_count(event_id) < 100
  );

drop policy "Media readable with the event" on public.media;
create policy "Media readable with the event" on public.media
  for select to authenticated
  using (public.can_view_event(event_id) and not public.is_blocked_between((select auth.uid()), uploader_id));

create policy "Hosts remove photos from their events" on public.media
  for delete to authenticated
  using (public.is_event_host(event_id));
