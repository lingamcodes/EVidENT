-- Add someone to an event that's over (2027-01-01, Isaac): a friend who only got Evlore after
-- the event. The host, or anyone who went, adds them; they get "Rachel added you to X. Did you
-- go?" and, once they say yes, it's an event they went to (Archive, album, photos). Saying no
-- removes the invite. Someone the host declined or removed can only be added by the host.

create function public.add_to_past_event(p_event uuid, p_people uuid[])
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
  select id, host_id, status, ends_at into v_event from public.events where id = p_event;
  if v_event.id is null or not public.can_view_event(p_event) then raise exception 'Event not found'; end if;
  if v_event.status <> 'published' or v_event.ends_at is null or v_event.ends_at > now() then
    raise exception 'You can add people once the event is over';
  end if;
  if v_event.host_id <> v_me and not exists (
    select 1 from public.rsvps where event_id = p_event and user_id = v_me and status = 'yes' and waitlist_position is null
  ) then
    raise exception 'Only the host and people who went can add someone';
  end if;
  if coalesce(array_length(p_people, 1), 0) > 50 then raise exception 'Add up to 50 people at a time'; end if;

  foreach v_person in array coalesce(p_people, '{}') loop
    continue when v_person = v_me or v_person = v_event.host_id;
    continue when not exists (select 1 from public.users where id = v_person);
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
revoke execute on function public.add_to_past_event(uuid, uuid[]) from public, anon;
grant execute on function public.add_to_past_event(uuid, uuid[]) to authenticated;

-- For the event page: "Rachel added you to this event. Did you go?" (null if not asked).
create function public.get_past_invite(p_event uuid)
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select json_build_object('added_by', coalesce(a.name, u.name))
  from public.event_invites i
  join public.events e on e.id = i.event_id
  join public.users u on u.id = i.invited_by
  left join lateral (
    select au.name from public.notifications n join public.users au on au.id = n.actor_id
    where n.user_id = i.invitee_id and n.related_event_id = e.id and n.type = 'added_to_past_event'
    order by n.created_at desc limit 1
  ) a on true
  where i.event_id = p_event and i.invitee_id = (select auth.uid())
    and e.status = 'published' and e.ends_at is not null and e.ends_at <= now()
    and exists (select 1 from public.notifications n where n.user_id = i.invitee_id
                and n.related_event_id = e.id and n.type = 'added_to_past_event')
    and not exists (select 1 from public.rsvps r where r.event_id = e.id and r.user_id = i.invitee_id
                    and (r.status in ('yes', 'refused')));
$$;
revoke execute on function public.get_past_invite(uuid) from public, anon;
grant execute on function public.get_past_invite(uuid) to authenticated;

-- Their answer: went = it's an event they went to; didn't = the invite goes.
create function public.answer_past_event(p_event uuid, p_went boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
begin
  if public.get_past_invite(p_event) is null then
    raise exception 'That isn''t waiting for you any more';
  end if;
  if p_went then
    insert into public.rsvps (event_id, user_id, status, waitlist_position)
    values (p_event, v_me, 'yes', null)
    on conflict (event_id, user_id) do update set status = 'yes', waitlist_position = null, updated_at = now();
  else
    delete from public.event_invites where event_id = p_event and invitee_id = v_me;
    delete from public.rsvps where event_id = p_event and user_id = v_me and status = 'no';
  end if;
  update public.notifications set read = true
  where user_id = v_me and related_event_id = p_event and type = 'added_to_past_event' and not read;
end;
$$;
revoke execute on function public.answer_past_event(uuid, boolean) from public, anon;
grant execute on function public.answer_past_event(uuid, boolean) to authenticated;

-- The push's words for the new notification.
create or replace function private.push_body(n public.notifications)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_title text;
  v_host text;
  v_count integer;
begin
  select e.title, h.name into v_title, v_host
    from public.events e join public.users h on h.id = e.host_id where e.id = n.related_event_id;
  v_title := coalesce(v_title, 'your event');
  case n.type
    when 'photos_added' then return 'New photos to review on ' || v_title;
    when 'join_requests' then
      select count(*) into v_count from public.rsvps where event_id = n.related_event_id and status = 'requested';
      return case when v_count > 1 then v_count || ' people asked to join ' else 'Someone asked to join ' end || v_title;
    when 'request_accepted' then return 'You''re in! ' || v_title;
    when 'request_declined' then return 'Your request for ' || v_title || ' wasn''t accepted';
    when 'removed_from_event' then return 'The host took you off the guest list for ' || v_title;
    when 'reminder' then return coalesce(v_host, 'The host') || ' is waiting for your reply to ' || v_title;
    when 'rsvp_closing_day' then return 'RSVPs for ' || v_title || ' close in 24 hours. Reply now';
    when 'rsvp_closing_soon' then return 'RSVPs for ' || v_title || ' close in 2 hours. Reply now';
    when 'rsvp_closed' then
      select count(*) into v_count from public.rsvps
        where event_id = n.related_event_id and status = 'yes' and waitlist_position is null;
      return 'RSVPs for ' || v_title || ' have closed: ' || v_count || ' going';
    when 'end_event_prompt' then return 'Is ' || v_title || ' over? Tap to end it, so it moves to your archive';
    when 'added_to_past_event' then
      return coalesce((select name from public.users where id = n.actor_id), 'Someone') || ' added you to ' || v_title || '. Did you go?';
    when 'invite_accepted' then
      return coalesce((select name from public.users where id = n.actor_id), 'Someone') || ' accepted your invite to ' || v_title;
    when 'announcement' then
      return coalesce(v_host, 'The host') || ': ' || coalesce((
        select case when char_length(a.content) > 150 then left(a.content, 150) || '…' else a.content end
        from public.announcements a where a.id = n.announcement_id), 'posted an update on ' || v_title);
    else return coalesce(v_host, 'The host') || ' posted an update on ' || v_title;
  end case;
end;
$$;
