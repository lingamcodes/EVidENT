-- Approved 2026-12-14:
-- 1. "Maybe" is gone. It was never offered in the app (invites are Accept / Decline); any
--    leftover maybe replies become "no reply yet", and the database refuses new ones.
--    (The enum value stays, since Postgres can't drop one in place; the check blocks it.)
-- 2. Deleting an event from your archive keeps the photos you added only to your post,
--    so restoring it (Settings → Your events) brings everything back.

-- 1 ──
delete from public.rsvps where status = 'maybe';
alter table public.rsvps add constraint rsvps_no_maybe check (status <> 'maybe');

-- 2 ──
create or replace function public.delete_from_archive(p_event uuid)
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
begin
  if v_me is null or not private.went_to(v_me, p_event) then
    raise exception 'Only people who went can delete this from their archive';
  end if;
  if not exists (select 1 from public.events where id = p_event and date_time <= now()) then
    raise exception 'This event has not started yet';
  end if;
  -- Your post-only photos and chosen photos are kept, for a restore.
  insert into public.memories (user_id, event_id, deleted)
  values (v_me, p_event, true)
  on conflict (user_id, event_id) do update set deleted = true, updated_at = now();
  -- Kept for older app versions, which delete the files this returns.
  return '{}'::text[];
end;
$$;
