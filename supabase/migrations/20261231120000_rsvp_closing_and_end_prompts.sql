-- RSVP closing, reminders and ending events (2026-12-31, Isaac).
--
-- 1. Replies no longer close when the event starts. They close at the RSVP-by time; with
--    none, public events close when they end and private events never close. Nobody can
--    join once the event has ended. (private.rsvp_closes_at)
-- 2. Invited guests who haven't replied get "RSVPs for X close in 24 hours" and "… in
--    2 hours"; the host gets "RSVPs for X have closed" at the RSVP-by time.
-- 3. Events with no end time get a hidden one 12 hours after the start (ends_at_auto), so
--    they count as happening until then; the host is asked "Is X over?" at 3, 6 and 9 hours
--    and ends it with end_event. The app doesn't show an automatic end (src/lib/format.ts).
-- A job every 10 minutes sends 2 and 3 ('event-reminders').

alter table public.events
  add column ends_at_auto boolean not null default false,
  add column end_prompts_sent smallint not null default 0,
  add column closing_reminders_sent smallint not null default 0,
  add column rsvp_closed_notified boolean not null default false;
-- Server-only bookkeeping: not added to the events column grants, so the API can't read them.

-- ─── 3. The hidden end time ─────────────────────────────────────────────────
create function private.fill_auto_end()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.date_time is null then
    if new.ends_at_auto then new.ends_at := null; new.ends_at_auto := false; end if;
    return new;
  end if;
  if new.ends_at is null then
    new.ends_at := new.date_time + interval '12 hours';
    new.ends_at_auto := true;
  elsif tg_op = 'UPDATE' and old.ends_at_auto and new.ends_at = old.ends_at then
    -- Still automatic: follows the start if that moved.
    new.ends_at := new.date_time + interval '12 hours';
  elsif tg_op = 'INSERT' or new.ends_at is distinct from old.ends_at then
    new.ends_at_auto := false; -- a real end time from the host
  end if;
  -- Prompts start over if the end or start moves.
  if tg_op = 'UPDATE' and (new.date_time is distinct from old.date_time or new.ends_at is distinct from old.ends_at) then
    new.end_prompts_sent := 0;
  end if;
  return new;
end;
$$;
revoke execute on function private.fill_auto_end() from public, anon, authenticated;
create trigger events_auto_end before insert or update of date_time, ends_at on public.events
  for each row execute function private.fill_auto_end();

-- Existing events with a start but no end (sets ends_at_auto through the trigger).
update public.events set ends_at = null where ends_at is null and date_time is not null;

-- Host: "End event" (it's over now). Only once it has started and before it has ended.
create function public.end_event(p_event uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event record;
begin
  select id, host_id, date_time, ends_at into v_event from public.events where id = p_event for update;
  if v_event.id is null or v_event.host_id <> (select auth.uid()) then
    raise exception 'Only the host can do that';
  end if;
  if v_event.date_time is null or v_event.date_time > now() then
    raise exception 'This event hasn''t started yet';
  end if;
  if v_event.ends_at is not null and v_event.ends_at <= now() then
    raise exception 'This event has already ended';
  end if;
  update public.events set ends_at = greatest(now(), v_event.date_time + interval '1 minute'), ends_at_auto = false
  where id = p_event;
  -- The "Is it over?" prompts are answered.
  update public.notifications set read = true
  where related_event_id = p_event and type = 'end_event_prompt' and not read;
end;
$$;
revoke execute on function public.end_event(uuid) from public, anon;
grant execute on function public.end_event(uuid) to authenticated;

-- ─── 1. When replies close ───────────────────────────────────────────────────
create function private.rsvp_closes_at(p_visibility text, p_rsvp_by timestamptz, p_ends_at timestamptz)
returns timestamptz
language sql
immutable
set search_path = ''
as $$
  select case
    when p_rsvp_by is not null then p_rsvp_by
    when p_visibility = 'public' then p_ends_at
    else null
  end;
$$;
revoke execute on function private.rsvp_closes_at(text, timestamptz, timestamptz) from public, anon, authenticated;

-- from 20261215100000_request_wording.sql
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

-- from 20261214150000_approve_guests.sql
create or replace function public.respond_to_join_request(p_event uuid, p_user uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event record;
begin
  if not public.is_event_host(p_event) then
    raise exception 'Only the host can answer requests';
  end if;
  select rsvp_by, date_time, ends_at, visibility into v_event from public.events where id = p_event for update;
  if not exists (select 1 from public.rsvps where event_id = p_event and user_id = p_user and status = 'requested') then
    raise exception 'That request was already answered or cancelled';
  end if;
  if p_accept then
    if (v_event.ends_at is not null and now() > v_event.ends_at)
       or now() > private.rsvp_closes_at(v_event.visibility::text, v_event.rsvp_by, v_event.ends_at) then
      raise exception 'Requests for this event have closed';
    end if;
    perform private.accept_request(p_event, p_user);
  else
    update public.rsvps set status = 'refused', updated_at = now()
    where event_id = p_event and user_id = p_user and status = 'requested';
    insert into public.notifications (user_id, type, related_event_id)
    values (p_user, 'request_declined', p_event);
  end if;
end;
$$;

-- from 20261221130000_remove_guest.sql
create or replace function public.get_event_social(p_event_id uuid)
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select case when not public.can_view_event(p_event_id) then null else (
    select json_build_object(
      'going_count', (select count(*) from public.rsvps
                      where event_id = e.id and status = 'yes' and waitlist_position is null),
      'waitlist_count', (select count(*) from public.rsvps
                         where event_id = e.id and waitlist_position is not null),
      'followed_going_count', (
        select count(*) from public.rsvps r
        join public.follows f on f.target_id = r.user_id and f.follower_id = (select auth.uid())
            and f.status = 'accepted' and private.activity_visible(r.user_id)
        where r.event_id = e.id and r.status = 'yes' and r.waitlist_position is null),
      'followed_going', coalesce((
        select json_agg(json_build_object('id', x.id, 'name', x.name, 'avatar_url', x.avatar_url))
        from (
          select u.id, u.name, u.avatar_url
          from public.rsvps r
          join public.follows f on f.target_id = r.user_id and f.follower_id = (select auth.uid())
            and f.status = 'accepted' and private.activity_visible(r.user_id)
          join public.users u on u.id = r.user_id
          where r.event_id = e.id and r.status = 'yes' and r.waitlist_position is null
          order by r.updated_at desc
          limit 3
        ) x), '[]'::json),
      'my_status', (select case when r.removed_at is not null then 'removed' else r.status::text end
                   from public.rsvps r where r.event_id = e.id and r.user_id = (select auth.uid())),
      'my_waitlist_rank', (
        select count(*) from public.rsvps w, public.rsvps me
        where me.event_id = e.id and me.user_id = (select auth.uid()) and me.waitlist_position is not null
          and w.event_id = e.id and w.waitlist_position is not null
          and w.waitlist_position <= me.waitlist_position),
      'rsvp_open', (
        e.status = 'published'
        and (e.ends_at is null or now() <= e.ends_at)
        and coalesce(now() <= private.rsvp_closes_at(e.visibility::text, e.rsvp_by, e.ends_at), true)),
      'has_questions', exists (select 1 from public.event_questions q where q.event_id = e.id),
      'needs_approval', private.needs_approval((select auth.uid()), e.id)
    )
    from public.events e where e.id = p_event_id
  ) end;
$$;

-- from 20261215130000_capacity_and_invite_link.sql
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
  insert into public.notifications (user_id, type, related_event_id)
  values (p_user, 'request_accepted', p_event);
end;
$$;

-- from 20261215130000_capacity_and_invite_link.sql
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
  if new.approve_guests or new.status <> 'published' then return null; end if;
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

-- from 20261215150000_remind_pending.sql
create or replace function public.remind_pending(p_event uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event record;
  v_count integer;
begin
  select id, host_id, status, date_time, rsvp_by, ends_at, visibility into v_event from public.events where id = p_event;
  if v_event.id is null or v_event.host_id <> (select auth.uid()) then
    raise exception 'Only the host can do that';
  end if;
  if v_event.status <> 'published' then raise exception 'Publish the event first'; end if;
  if (v_event.ends_at is not null and v_event.ends_at <= now())
     or now() >= private.rsvp_closes_at(v_event.visibility::text, v_event.rsvp_by, v_event.ends_at) then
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

-- from 20261215210000_remind_one_guest.sql
create or replace function public.remind_guest(p_event uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event record;
begin
  select id, host_id, status, date_time, rsvp_by, ends_at, visibility into v_event from public.events where id = p_event;
  if v_event.id is null or v_event.host_id <> (select auth.uid()) then
    raise exception 'Only the host can do that';
  end if;
  if v_event.status <> 'published' then raise exception 'Publish the event first'; end if;
  if (v_event.ends_at is not null and v_event.ends_at <= now())
     or now() >= private.rsvp_closes_at(v_event.visibility::text, v_event.rsvp_by, v_event.ends_at) then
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

-- from 20261221150000_push_notifications.sql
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

-- ─── 2 and 3. The job ────────────────────────────────────────────────────────
-- Every 10 minutes: closing reminders to invited guests who haven't replied, "RSVPs have
-- closed" to hosts, and "Is it over?" to hosts of events with an automatic end.
create function private.send_event_reminders()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  e record;
  v_closes timestamptz;
  v_step smallint;
begin
  -- Closing reminders: step 1 = 24 hours before, step 2 = 2 hours before.
  for e in
    select ev.id, ev.host_id, ev.closing_reminders_sent,
           private.rsvp_closes_at(ev.visibility::text, ev.rsvp_by, ev.ends_at) as closes
    from public.events ev
    where ev.status = 'published' and ev.closing_reminders_sent < 2
      and private.rsvp_closes_at(ev.visibility::text, ev.rsvp_by, ev.ends_at) > now()
      and private.rsvp_closes_at(ev.visibility::text, ev.rsvp_by, ev.ends_at) <= now() + interval '24 hours'
      and (ev.ends_at is null or ev.ends_at > now())
  loop
    v_step := case when e.closes <= now() + interval '2 hours' then 2 else 1 end;
    if v_step <= e.closing_reminders_sent then continue; end if;
    insert into public.notifications (user_id, type, related_event_id)
    select v.invitee_id, case v_step when 2 then 'rsvp_closing_soon' else 'rsvp_closing_day' end, e.id
    from public.event_invites v
    where v.event_id = e.id
      and v.invitee_id <> e.host_id
      and not exists (select 1 from public.rsvps r where r.event_id = e.id and r.user_id = v.invitee_id)
      and not public.is_blocked_between(e.host_id, v.invitee_id)
      and not private.is_banned(v.invitee_id);
    update public.events set closing_reminders_sent = v_step where id = e.id;
  end loop;

  -- "RSVPs have closed" to the host, at the RSVP-by time (not when replies close because
  -- the event ended: the host knows that).
  for e in
    select ev.id, ev.host_id from public.events ev
    where ev.status = 'published' and not ev.rsvp_closed_notified
      and ev.rsvp_by is not null and ev.rsvp_by <= now()
      and ev.rsvp_by > now() - interval '1 day'
      and (ev.ends_at is null or ev.ends_at > ev.rsvp_by)
  loop
    insert into public.notifications (user_id, type, related_event_id) values (e.host_id, 'rsvp_closed', e.id);
    update public.events set rsvp_closed_notified = true where id = e.id;
  end loop;

  -- "Is it over?" at 3, 6 and 9 hours after the start (one at a time; a missed run catches up
  -- with a single prompt). Each replaces the last unread one.
  for e in
    select ev.id, ev.host_id, ev.end_prompts_sent,
           least(3, floor(extract(epoch from now() - ev.date_time) / 10800))::smallint as due
    from public.events ev
    where ev.status = 'published' and ev.ends_at_auto
      and ev.date_time <= now() - interval '3 hours' and ev.ends_at > now()
      and ev.end_prompts_sent < 3
  loop
    if e.due <= e.end_prompts_sent then continue; end if;
    delete from public.notifications
      where related_event_id = e.id and user_id = e.host_id and type = 'end_event_prompt' and not read;
    insert into public.notifications (user_id, type, related_event_id) values (e.host_id, 'end_event_prompt', e.id);
    update public.events set end_prompts_sent = e.due where id = e.id;
  end loop;
end;
$$;
revoke execute on function private.send_event_reminders() from public, anon, authenticated;

-- Moving the RSVP-by time (or the end) later starts the closing reminders over.
create function private.reset_event_reminders()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if private.rsvp_closes_at(new.visibility::text, new.rsvp_by, new.ends_at)
     is distinct from private.rsvp_closes_at(old.visibility::text, old.rsvp_by, old.ends_at) then
    new.closing_reminders_sent := 0;
  end if;
  if new.rsvp_by is distinct from old.rsvp_by then
    new.rsvp_closed_notified := false;
  end if;
  return new;
end;
$$;
revoke execute on function private.reset_event_reminders() from public, anon, authenticated;
create trigger events_reset_reminders before update of rsvp_by, ends_at, date_time, visibility on public.events
  for each row execute function private.reset_event_reminders();

-- Events whose RSVP-by passed before today: no "have closed" notification for them now.
update public.events set rsvp_closed_notified = true where rsvp_by is not null and rsvp_by <= now();

select cron.schedule('event-reminders', '*/10 * * * *', 'select private.send_event_reminders()');
