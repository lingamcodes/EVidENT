-- Hosts may update their own events through the API, so keep the reminder bookkeeping
-- (20261231120000) out of their hands: through the API these columns keep their values.
-- Our own functions (security definer, running as the owner) still change them.
-- Runs before events_auto_end (trigger names run in alphabetical order), which then works
-- out ends_at_auto from the end time itself.

create function private.guard_event_bookkeeping()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.ends_at_auto := old.ends_at_auto;
    new.end_prompts_sent := old.end_prompts_sent;
    new.closing_reminders_sent := old.closing_reminders_sent;
    new.rsvp_closed_notified := old.rsvp_closed_notified;
  end if;
  return new;
end;
$$;
revoke execute on function private.guard_event_bookkeeping() from public, anon, authenticated;
create trigger events_aa_guard_bookkeeping before update on public.events
  for each row execute function private.guard_event_bookkeeping();

-- The reminder reset (20261231120000) calls a private helper, so it must run as the owner:
-- as the signed-in host it hit "permission denied for schema private" on every event edit.
alter function private.reset_event_reminders() security definer;
