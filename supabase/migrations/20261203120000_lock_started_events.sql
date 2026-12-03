-- Once a published event has started, its start can't move and it can't go back to
-- being a draft. Otherwise a host could move it into the future (or unpublish it) and
-- then delete it for everyone, taking guests' photos and memories with it — started
-- events can only be deleted for yourself (delete_from_archive). The end time can
-- still change (events run late).

create function private.before_started_event_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status = 'published' and old.date_time is not null and old.date_time <= now() then
    -- Compared to the minute (the app sends whole minutes); otherwise keep it as stored.
    if date_trunc('minute', new.date_time) is distinct from date_trunc('minute', old.date_time) then
      raise exception 'This event has already started, so its start can''t change.';
    end if;
    new.date_time := old.date_time;
    if new.status <> 'published' then
      raise exception 'This event has already started, so it can''t go back to being a draft.';
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function private.before_started_event_update() from public, anon, authenticated;
create trigger lock_started_event before update on public.events
  for each row execute function private.before_started_event_update();
