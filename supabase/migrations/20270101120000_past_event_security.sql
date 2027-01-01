-- Security check of add_to_past_event (2027-01-01): only people you know (friends / follows, as in
-- the app's picker), no repeat notifications while one is waiting, and guests of a private event
-- can add people only if the host lets guests invite (same as invites).

create or replace function public.add_to_past_event(p_event uuid, p_people uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_event record;
  v_person uuid;
  v_added integer := 0;
begin
  select id, host_id, status, ends_at, visibility, allow_guest_invites into v_event from public.events where id = p_event;
  if v_event.id is null or not public.can_view_event(p_event) then raise exception 'Event not found'; end if;
  if v_event.status <> 'published' or v_event.ends_at is null or v_event.ends_at > now() then
    raise exception 'You can add people once the event is over';
  end if;
  if v_event.host_id <> v_me and not exists (
    select 1 from public.rsvps where event_id = p_event and user_id = v_me and status = 'yes' and waitlist_position is null
  ) then
    raise exception 'Only the host and people who went can add someone';
  end if;
  -- Guests follow the invite rules: a private event only if the host lets guests invite.
  if v_event.host_id <> v_me and v_event.visibility <> 'public' and not v_event.allow_guest_invites then
    raise exception 'Only the host can add people to this event';
  end if;
  if coalesce(array_length(p_people, 1), 0) > 50 then raise exception 'Add up to 50 people at a time'; end if;

  foreach v_person in array coalesce(p_people, '{}') loop
    continue when v_person = v_me or v_person = v_event.host_id;
    continue when not exists (select 1 from public.users where id = v_person);
    -- Only people you know: friends, or people who follow you / you follow (no strangers).
    continue when not exists (select 1 from public.follows fo where fo.status = 'accepted'
      and ((fo.follower_id = v_me and fo.target_id = v_person) or (fo.follower_id = v_person and fo.target_id = v_me)));
    -- Already asked (and not answered): don't notify them again.
    continue when exists (select 1 from public.notifications n where n.user_id = v_person
      and n.related_event_id = p_event and n.type = 'added_to_past_event' and not n.read);
    -- Blocks either way, with you or with the host (and banned accounts).
    continue when public.is_blocked_between(v_me, v_person);
    continue when exists (select 1 from public.blocks b
      where (b.blocker_id = v_event.host_id and b.blocked_id = v_person) or (b.blocker_id = v_person and b.blocked_id = v_event.host_id));
    continue when exists (select 1 from public.bans where user_id = v_person and lifted_at is null);
    -- Already went, or already waiting to say.
    continue when exists (select 1 from public.rsvps where event_id = p_event and user_id = v_person
      and status = 'yes' and waitlist_position is null);
    -- Declined or removed by the host: only the host can change that.
    if exists (select 1 from public.rsvps where event_id = p_event and user_id = v_person and status = 'refused') then
      continue when v_event.host_id <> v_me;
      delete from public.rsvps where event_id = p_event and user_id = v_person and status = 'refused';
    end if;
    insert into public.event_invites (event_id, invitee_id, invited_by)
    values (p_event, v_person, v_me)
    on conflict (event_id, invitee_id) do nothing;
    delete from public.notifications
    where user_id = v_person and related_event_id = p_event and type = 'added_to_past_event' and not read;
    insert into public.notifications (user_id, type, related_event_id, actor_id)
    values (v_person, 'added_to_past_event', p_event, v_me);
    v_added := v_added + 1;
  end loop;
  return v_added;
end;
$$;
