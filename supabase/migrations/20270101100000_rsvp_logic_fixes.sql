-- RSVP logic fixes (2027-01-01, Isaac's review of the user stories).
--
-- 1. After an event has ended, someone who went can't switch to "can't go" (that deleted their
--    album photos and took it out of their archive). apply_rsvp.
-- 2. Moving up the waitlist by itself (someone leaves, the limit goes up, a block) now sends
--    "You're in!" like the host's Let in does. Trigger rsvps_off_waitlist.
-- 3. Invites stay in Home's Invites list until replies actually close (they left at the start,
--    though private events take replies until they end). get_my_invites.
-- 4. The host can change their mind about someone they declined or removed: Let in
--    (let_back_in), or inviting them by name clears the decline. A link never does.
-- 5. Raising the limit moves the waitlist up also when the host approves each guest.
-- 7. Nobody moves up while the event is at or over its limit (e.g. the host lowered it), or
--    once it has ended. Trigger rsvps_guard_promotion; the app asks the host to remove guests.

-- ─── 1 ───
create or replace function private.apply_rsvp(p_uid uuid, p_event_id uuid, p_status public.rsvp_status)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := p_uid;
  v_event record;
  v_existing record;
  v_had_rsvp boolean;
  v_was_going boolean;
  v_going integer;
  v_wait integer;
  v_mine record;
begin
  if v_uid is null then
    raise exception 'Sign in to RSVP';
  end if;
  if not public.can_view_event(p_event_id) then
    raise exception 'Event not found';
  end if;
  -- Only "going", "can't go" or clearing come from people; the rest are the host's.
  if p_status is not null and p_status not in ('yes', 'no') then
    raise exception 'That reply isn''t available';
  end if;

  -- Lock the event row so two people can't take the last spot at once.
  select id, host_id, status, capacity, rsvp_by, date_time, ends_at, visibility
    into v_event
    from public.events where id = p_event_id
    for update;

  if v_event.status <> 'published' then
    raise exception 'This event is not published yet';
  end if;
  if v_event.host_id = v_uid then
    raise exception 'You are hosting this event';
  end if;
  -- Joining (or asking to) closes at the RSVP-by time (public events: else when they end;
  -- private: never) and once the event has ended; declining or clearing is always allowed.
  if p_status = 'yes' then
    if v_event.ends_at is not null and now() > v_event.ends_at then
      raise exception 'This event has ended';
    end if;
    if now() > private.rsvp_closes_at(v_event.visibility::text, v_event.rsvp_by, v_event.ends_at) then
      raise exception 'RSVPs for this event have closed';
    end if;
  end if;

  select * into v_existing from public.rsvps where event_id = p_event_id and user_id = v_uid;
  v_had_rsvp := found;
  v_was_going := v_had_rsvp and v_existing.status = 'yes' and v_existing.waitlist_position is null;
  -- Once it has ended, going is final: leaving would delete their photos and take it out of
  -- their archive (and move someone off the waitlist into a finished event).
  if v_was_going and v_event.ends_at is not null and now() > v_event.ends_at
     and p_status is distinct from 'yes' then
    raise exception 'This event has ended. To hide it, delete it from your archive instead.';
  end if;

  -- A declined request is final for this event.
  if v_had_rsvp and v_existing.status = 'refused' then
    raise exception 'Your request for this event wasn''t accepted';
  end if;

  if p_status is null then
    delete from public.rsvps where event_id = p_event_id and user_id = v_uid;
  elsif p_status = 'yes' then
    if v_had_rsvp and v_existing.status in ('yes', 'requested') then
      null; -- already going / already asked
    elsif private.needs_approval(v_uid, p_event_id) then
      insert into public.rsvps (event_id, user_id, status, waitlist_position)
      values (p_event_id, v_uid, 'requested', null)
      on conflict (event_id, user_id)
        do update set status = 'requested', waitlist_position = null, updated_at = now();
    else
      select count(*) into v_going
        from public.rsvps
        where event_id = p_event_id and status = 'yes' and waitlist_position is null;
      v_wait := null;
      if v_event.capacity is not null and v_going >= v_event.capacity then
        select coalesce(max(waitlist_position), 0) + 1 into v_wait
          from public.rsvps
          where event_id = p_event_id and waitlist_position is not null;
      end if;
      insert into public.rsvps (event_id, user_id, status, waitlist_position)
      values (p_event_id, v_uid, 'yes', v_wait)
      on conflict (event_id, user_id)
        do update set status = 'yes', waitlist_position = excluded.waitlist_position, updated_at = now();
    end if;
  else
    insert into public.rsvps (event_id, user_id, status, waitlist_position)
    values (p_event_id, v_uid, p_status, null)
    on conflict (event_id, user_id)
      do update set status = excluded.status, waitlist_position = null, updated_at = now();
  end if;

  -- A going spot opened up: move the first waitlisted guest in.
  if v_was_going and (p_status is null or p_status <> 'yes') then
    update public.rsvps set waitlist_position = null, updated_at = now()
    where id = (
      select id from public.rsvps
      where event_id = p_event_id and waitlist_position is not null
      order by waitlist_position
      limit 1
    );
  end if;

  select status, waitlist_position into v_mine
    from public.rsvps where event_id = p_event_id and user_id = v_uid;
  if not found then
    return json_build_object('status', null, 'waitlisted', false, 'waitlist_rank', null);
  end if;
  return json_build_object(
    'status', v_mine.status,
    'waitlisted', v_mine.waitlist_position is not null,
    'waitlist_rank', case when v_mine.waitlist_position is null then null else (
      select count(*) from public.rsvps
      where event_id = p_event_id and waitlist_position is not null
        and waitlist_position <= v_mine.waitlist_position
    ) end
  );
end;
$$;

-- ─── 2 + 7: every move up the waitlist goes through these ───
create function private.guard_promotion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event record;
  v_going integer;
begin
  if old.waitlist_position is null or new.waitlist_position is not null or new.status <> 'yes' then
    return new;
  end if;
  select capacity, ends_at into v_event from public.events where id = new.event_id;
  if v_event.ends_at is not null and v_event.ends_at <= now() then
    new.waitlist_position := old.waitlist_position; -- finished: stays where it was
    return new;
  end if;
  if v_event.capacity is not null then
    -- Counts moves made earlier in the same statement too (Postgres shows them to this trigger).
    select count(*) into v_going from public.rsvps
    where event_id = new.event_id and status = 'yes' and waitlist_position is null and id <> new.id;
    if v_going >= v_event.capacity then
      new.waitlist_position := old.waitlist_position; -- no room: stays on the waitlist
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function private.guard_promotion() from public, anon, authenticated;
create trigger rsvps_guard_promotion before update of waitlist_position on public.rsvps
  for each row execute function private.guard_promotion();

create function private.after_off_waitlist()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.waitlist_position is not null and new.waitlist_position is null and new.status = 'yes' then
    insert into public.notifications (user_id, type, related_event_id)
    values (new.user_id, 'request_accepted', new.event_id);
  end if;
  return null;
end;
$$;
revoke execute on function private.after_off_waitlist() from public, anon, authenticated;
create trigger rsvps_off_waitlist after update of waitlist_position on public.rsvps
  for each row execute function private.after_off_waitlist();

-- Let in no longer sends its own "You're in!" (the trigger does).
create or replace function public.let_in_from_waitlist(p_event uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event record;
  v_going integer;
begin
  select id, host_id, capacity, date_time, ends_at into v_event
  from public.events where id = p_event for update;
  if v_event.id is null or v_event.host_id <> (select auth.uid()) then
    raise exception 'Only the host can do that';
  end if;
  if v_event.ends_at is not null and v_event.ends_at <= now() then
    raise exception 'This event has already ended';
  end if;
  select count(*) into v_going from public.rsvps
  where event_id = p_event and status = 'yes' and waitlist_position is null;
  if v_event.capacity is not null and v_going >= v_event.capacity then
    raise exception 'The event is full. Raise the limit in Edit event first.';
  end if;
  update public.rsvps set waitlist_position = null, updated_at = now()
  where event_id = p_event and user_id = p_user and status = 'yes' and waitlist_position is not null;
  if not found then raise exception 'They''re not on the waitlist'; end if;
  -- "You're in!" is sent by the rsvps_off_waitlist trigger.
end;
$$;

-- ─── 3 ───
create or replace function public.get_my_invites()
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(json_agg(x order by x.date_time nulls last), '[]'::json)
  from (
    select e.id as event_id, e.title, e.date_time, e.location, e.cover_image, e.rsvp_by,
           u.name as inviter_name, u.avatar_url as inviter_avatar_url,
           h.name as host_name, h.username as host_username,
           i.created_at as invited_at,
           (select count(*) from public.rsvps r
            join public.follows f on f.target_id = r.user_id and f.follower_id = (select auth.uid())
            and f.status = 'accepted' and private.activity_visible(r.user_id)
            where r.event_id = e.id and r.status = 'yes' and r.waitlist_position is null
              and not (r.user_id = e.host_id and i.invited_by = e.host_id)) as friends_going,
           coalesce((
             select json_agg(json_build_object('id', p.id, 'name', p.name, 'avatar_url', p.avatar_url))
             from (
               select fu.id, fu.name, fu.avatar_url
               from public.rsvps r
               join public.follows f on f.target_id = r.user_id and f.follower_id = (select auth.uid())
            and f.status = 'accepted' and private.activity_visible(r.user_id)
               join public.users fu on fu.id = r.user_id
               where r.event_id = e.id and r.status = 'yes' and r.waitlist_position is null
                 and not (r.user_id = e.host_id and i.invited_by = e.host_id)
               order by r.updated_at desc
               limit 3
             ) p), '[]'::json) as friends_going_people,
           exists (select 1 from public.event_questions q where q.event_id = e.id) as has_questions,
           (select r.status from public.rsvps r where r.event_id = e.id and r.user_id = (select auth.uid())) as my_status
    from public.event_invites i
    join public.events e on e.id = i.event_id
    join public.users u on u.id = i.invited_by
    join public.users h on h.id = e.host_id
    where i.invitee_id = (select auth.uid())
      and e.status = 'published'
      and not public.is_blocked_between((select auth.uid()), e.host_id)
      and not public.is_blocked_between((select auth.uid()), i.invited_by)
      and e.host_id <> (select auth.uid())
      -- Only while you can still reply (private.rsvp_closes_at: the RSVP-by time; else public
      -- events until they end, private ones while they haven't ended).
      and (e.ends_at is null or now() <= e.ends_at)
      and coalesce(now() <= private.rsvp_closes_at(e.visibility::text, e.rsvp_by, e.ends_at), true)
  ) x;
$$;

-- ─── 4 ───
create function public.let_back_in(p_event uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event record;
begin
  select id, host_id, status, ends_at, visibility into v_event from public.events where id = p_event for update;
  if v_event.id is null or v_event.host_id <> (select auth.uid()) then
    raise exception 'Only the host can do that';
  end if;
  if v_event.status <> 'published' then raise exception 'Publish the event first'; end if;
  if v_event.ends_at is not null and v_event.ends_at <= now() then
    raise exception 'This event has already ended';
  end if;
  if public.is_blocked_between(v_event.host_id, p_user) then
    raise exception 'They aren''t on the guest list';
  end if;
  update public.rsvps set status = 'requested', removed_at = null, waitlist_position = null, updated_at = now()
  where event_id = p_event and user_id = p_user and status = 'refused';
  if not found then raise exception 'They weren''t declined or removed'; end if;
  -- Removing them deleted their invite: a private event needs it to be seen.
  insert into public.event_invites (event_id, invitee_id, invited_by)
  values (p_event, p_user, v_event.host_id)
  on conflict (event_id, invitee_id) do nothing;
  -- Going (or the waitlist if it's full), with "You're in!".
  perform private.accept_request(p_event, p_user);
end;
$$;
revoke execute on function public.let_back_in(uuid, uuid) from public, anon;
grant execute on function public.let_back_in(uuid, uuid) to authenticated;

-- The host inviting someone by name clears an earlier decline or removal (never a link join).
create function private.after_host_invite()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not coalesce(new.via_link, false)
     and exists (select 1 from public.events e where e.id = new.event_id and e.host_id = new.invited_by) then
    delete from public.rsvps where event_id = new.event_id and user_id = new.invitee_id and status = 'refused';
  end if;
  return null;
end;
$$;
revoke execute on function private.after_host_invite() from public, anon, authenticated;
create trigger event_invites_host_clears_decline after insert on public.event_invites
  for each row execute function private.after_host_invite();

-- ─── 5 ───
create or replace function private.after_capacity_raised()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_going integer;
  v_free integer;
begin
  -- Everyone on the waitlist was already let in (approved, or didn't need it), so more room
  -- moves them up even when the host approves each guest.
  if new.status <> 'published' then return null; end if;
  if new.ends_at is not null and new.ends_at <= now() then return null; end if;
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
