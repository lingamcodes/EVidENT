-- Host: "Remind" one person invited who hasn't replied yet (the per-person button next to
-- "Remind all"). Same rules as remind_pending: host only, published, replies still open,
-- no limit; they keep one unread reminder per event (a new one replaces the old).
create function public.remind_guest(p_event uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event record;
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
  if p_user = v_event.host_id
     or not exists (select 1 from public.event_invites v where v.event_id = p_event and v.invitee_id = p_user)
     or exists (select 1 from public.rsvps r where r.event_id = p_event and r.user_id = p_user)
     or public.is_blocked_between(v_event.host_id, p_user) then
    raise exception 'They have already replied, or were not invited';
  end if;

  delete from public.notifications n
  where n.related_event_id = p_event and n.user_id = p_user and n.type = 'reminder' and not n.read;
  insert into public.notifications (user_id, type, related_event_id) values (p_user, 'reminder', p_event);
end;
$$;
revoke execute on function public.remind_guest(uuid, uuid) from public, anon;
grant execute on function public.remind_guest(uuid, uuid) to authenticated;
