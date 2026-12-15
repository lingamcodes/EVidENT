-- Hosts are told when someone they (or a guest) invited accepts: "Rachel accepted your
-- invite to Open mic night". Sent when the invitee gets a spot (straight away, or later
-- off the waitlist). One unread row per person per event: a repeat replaces it.
alter table public.notifications
  add column actor_id uuid references public.users (id) on delete cascade;

create function private.after_invite_accepted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_host uuid;
begin
  if new.status <> 'yes' or new.waitlist_position is not null then return null; end if;
  if tg_op = 'UPDATE' and old.status = 'yes' and old.waitlist_position is null then return null; end if;
  select host_id into v_host from public.events where id = new.event_id;
  if v_host is null or v_host = new.user_id then return null; end if;
  if not exists (select 1 from public.event_invites i
                 where i.event_id = new.event_id and i.invitee_id = new.user_id) then
    return null;
  end if;

  delete from public.notifications
  where user_id = v_host and related_event_id = new.event_id and type = 'invite_accepted'
    and actor_id = new.user_id and not read;
  insert into public.notifications (user_id, type, related_event_id, actor_id)
  values (v_host, 'invite_accepted', new.event_id, new.user_id);
  return null;
end;
$$;
revoke execute on function private.after_invite_accepted() from public, anon, authenticated;
create trigger rsvp_invite_accepted_notify after insert or update of status, waitlist_position on public.rsvps
  for each row execute function private.after_invite_accepted();
