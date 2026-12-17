-- 1. Raising (or removing) capacity moves people up from the waitlist, in order —
--    unless the host approves each guest: then they stay on the waitlist and the host
--    lets them in one by one (let_in_from_waitlist).
-- 2. Hosts can reset an event's invite link (a new code; the old link stops working).

create function private.after_capacity_raised()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_going integer;
  v_free integer;
begin
  if new.approve_guests or new.status <> 'published' then return null; end if;
  if new.date_time is not null and new.date_time <= now() then return null; end if;
  if not (new.capacity is null or (old.capacity is not null and new.capacity > old.capacity)) then
    return null;
  end if;
  select count(*) into v_going from public.rsvps
  where event_id = new.id and status = 'yes' and waitlist_position is null;
  v_free := case when new.capacity is null then null else greatest(new.capacity - v_going, 0) end;
  update public.rsvps set waitlist_position = null, updated_at = now()
  where id in (
    select id from public.rsvps
    where event_id = new.id and waitlist_position is not null
    order by waitlist_position
    limit v_free   -- null = no limit: everyone
  );
  return null;
end;
$$;
revoke execute on function private.after_capacity_raised() from public, anon, authenticated;
create trigger events_capacity_raised after update of capacity on public.events
  for each row execute function private.after_capacity_raised();

-- Host (approving each guest): move one person from the waitlist to going, if there's room.
create function public.let_in_from_waitlist(p_event uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event record;
  v_going integer;
begin
  select id, host_id, capacity, date_time into v_event
  from public.events where id = p_event for update;
  if v_event.id is null or v_event.host_id <> (select auth.uid()) then
    raise exception 'Only the host can do that';
  end if;
  if v_event.date_time is not null and v_event.date_time <= now() then
    raise exception 'This event has already started';
  end if;
  select count(*) into v_going from public.rsvps
  where event_id = p_event and status = 'yes' and waitlist_position is null;
  if v_event.capacity is not null and v_going >= v_event.capacity then
    raise exception 'The event is full. Raise the limit in Edit event first.';
  end if;
  update public.rsvps set waitlist_position = null, updated_at = now()
  where event_id = p_event and user_id = p_user and status = 'yes' and waitlist_position is not null;
  if not found then raise exception 'They''re not on the waitlist'; end if;
  insert into public.notifications (user_id, type, related_event_id)
  values (p_user, 'request_accepted', p_event);
end;
$$;
revoke execute on function public.let_in_from_waitlist(uuid, uuid) from public, anon;
grant execute on function public.let_in_from_waitlist(uuid, uuid) to authenticated;

-- Host: a new invite code; the old link stops working. Returns the new code.
create function public.reset_invite_code(p_event uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text;
begin
  update public.events set invite_code = public.generate_invite_code()
  where id = p_event and host_id = (select auth.uid())
  returning invite_code into v_code;
  if v_code is null then raise exception 'Only the host can do that'; end if;
  return v_code;
end;
$$;
revoke execute on function public.reset_invite_code(uuid) from public, anon;
grant execute on function public.reset_invite_code(uuid) to authenticated;
