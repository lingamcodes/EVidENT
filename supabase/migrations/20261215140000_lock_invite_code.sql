-- Invite codes are readable only by people who may invite (the host; confirmed-going
-- guests of public events; guests of private events that allow guest invites), via
-- get_invite_code. Everyone else who can see the event no longer gets the code with it.
-- NOTE: column grants — new events columns must be added to these grants explicitly.
revoke select on public.events from anon, authenticated;
grant select (
  allow_guest_invites, approve_guests, capacity, cover_image, created_at, date_time, description,
  ends_at, external_chat_link, host_id, id, location, location_lat, location_lng, location_type,
  location_updated_at, map_link, paynow_amount, paynow_reference, rsvp_by, status, title,
  updated_at, visibility
) on public.events to anon, authenticated;

create function public.get_invite_code(p_event uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select e.invite_code from public.events e
  where e.id = p_event and e.status = 'published'
    and (e.host_id = (select auth.uid()) or public.can_invite_to_event(e.id));
$$;
revoke execute on function public.get_invite_code(uuid) from public, anon;
grant execute on function public.get_invite_code(uuid) to authenticated;
