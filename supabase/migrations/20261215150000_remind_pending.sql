-- Host: "Remind" everyone invited who hasn't replied yet (no limit on how often —
-- product decision 2026-12-15). Each person keeps one unread reminder per event: a new
-- reminder replaces the old one, so it moves to the top of their notifications.
create function public.remind_pending(p_event uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event record;
  v_count integer;
begin
  select id, host_id, status, date_time, rsvp_by into v_event from public.events where id = p_event;
  if v_event.id is null or v_event.host_id <> (select auth.uid()) then
    raise exception 'Only the host can do that';
  end if;
  if v_event.status <> 'published' then raise exception 'Publish the event first'; end if;
  if (v_event.date_time is not null and v_event.date_time <= now())
     or (v_event.rsvp_by is not null and v_event.rsvp_by <= now()) then
    raise exception 'Replies for this event have closed';
  end if;

  delete from public.notifications n
  where n.related_event_id = p_event and n.type = 'reminder' and not n.read;

  insert into public.notifications (user_id, type, related_event_id)
  select v.invitee_id, 'reminder', p_event
  from public.event_invites v
  where v.event_id = p_event
    and v.invitee_id <> v_event.host_id
    and not exists (select 1 from public.rsvps r where r.event_id = p_event and r.user_id = v.invitee_id)
    and not public.is_blocked_between(v_event.host_id, v.invitee_id);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke execute on function public.remind_pending(uuid) from public, anon;
grant execute on function public.remind_pending(uuid) to authenticated;
