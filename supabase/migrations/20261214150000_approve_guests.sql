-- Host approval ("Approve each guest"), approved 2026-12-14.
-- • events.approve_guests: on by default for new events; existing events stay off.
-- • With it on, "I'm going" (and submitting the questionnaire) becomes a request
--   (rsvps.status 'requested'): not going, no spot taken, answers saved. People the host
--   invited directly skip it. Guests can cancel a request.
-- • The host accepts (→ going, or the waitlist if full) or declines (→ 'refused'; they
--   can't ask again) via respond_to_join_request. Requests close at the RSVP-by time or
--   the start; unanswered ones then read the same as a decline.
-- • Notifications: the host gets one 'join_requests' row per event while requests wait;
--   the guest gets 'request_accepted' or 'request_declined'.
-- • Turning approval off lets everyone waiting in (the waitlist if full).

alter table public.events add column approve_guests boolean not null default false;
alter table public.events alter column approve_guests set default true;

-- Does this person need the host's OK to join? (Host invited them directly: no.)
create function private.needs_approval(p_uid uuid, p_event uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select e.approve_guests
       and not exists (select 1 from public.event_invites v
                       where v.event_id = e.id and v.invitee_id = p_uid and v.invited_by = e.host_id)
    from public.events e where e.id = p_event), false);
$$;
revoke execute on function private.needs_approval(uuid, uuid) from public, anon, authenticated;

-- Let a requested guest in (event row already locked by the caller): going, or the
-- waitlist if full; tells them.
create function private.accept_request(p_event uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_capacity integer := (select capacity from public.events where id = p_event);
  v_going integer;
  v_wait integer;
begin
  select count(*) into v_going from public.rsvps
  where event_id = p_event and status = 'yes' and waitlist_position is null;
  if v_capacity is not null and v_going >= v_capacity then
    select coalesce(max(waitlist_position), 0) + 1 into v_wait
    from public.rsvps where event_id = p_event and waitlist_position is not null;
  end if;
  update public.rsvps set status = 'yes', waitlist_position = v_wait, updated_at = now()
  where event_id = p_event and user_id = p_user and status = 'requested';
  if found then
    insert into public.notifications (user_id, type, related_event_id)
    values (p_user, 'request_accepted', p_event);
  end if;
end;
$$;
revoke execute on function private.accept_request(uuid, uuid) from public, anon, authenticated;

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
  select id, host_id, status, capacity, rsvp_by, date_time, ends_at
    into v_event
    from public.events where id = p_event_id
    for update;

  if v_event.status <> 'published' then
    raise exception 'This event is not published yet';
  end if;
  if v_event.host_id = v_uid then
    raise exception 'You are hosting this event';
  end if;
  -- Joining (or asking to) closes at the deadline or once the event starts;
  -- declining or clearing is always allowed.
  if p_status = 'yes' then
    if v_event.rsvp_by is not null and now() > v_event.rsvp_by then
      raise exception 'RSVPs for this event have closed';
    end if;
    if v_event.date_time is not null and now() > v_event.date_time then
      raise exception 'This event has already started';
    end if;
  end if;

  select * into v_existing from public.rsvps where event_id = p_event_id and user_id = v_uid;
  v_had_rsvp := found;
  v_was_going := v_had_rsvp and v_existing.status = 'yes' and v_existing.waitlist_position is null;

  -- A declined request is final for this event.
  if v_had_rsvp and v_existing.status = 'refused' then
    raise exception 'Your request for this event wasn''t accepted this time';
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

-- The host answers a request.
create function public.respond_to_join_request(p_event uuid, p_user uuid, p_accept boolean)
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
  select rsvp_by, date_time into v_event from public.events where id = p_event for update;
  if not exists (select 1 from public.rsvps where event_id = p_event and user_id = p_user and status = 'requested') then
    raise exception 'That request was already answered or cancelled';
  end if;
  if p_accept then
    if (v_event.rsvp_by is not null and now() > v_event.rsvp_by)
       or (v_event.date_time is not null and now() > v_event.date_time) then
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
revoke execute on function public.respond_to_join_request(uuid, uuid, boolean) from public, anon;
grant execute on function public.respond_to_join_request(uuid, uuid, boolean) to authenticated;

-- The host's "N people asked to join" notification: one unread row per event while
-- requests wait (bumped on each new one), read once none are left.
create function private.after_rsvp_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event uuid := coalesce(new.event_id, old.event_id);
  v_host uuid := (select host_id from public.events where id = v_event);
begin
  if v_host is null then return null; end if;
  if tg_op <> 'DELETE' and new.status = 'requested'
     and (tg_op = 'INSERT' or old.status is distinct from 'requested') then
    update public.notifications set created_at = now()
    where user_id = v_host and related_event_id = v_event and type = 'join_requests' and not read;
    if not found then
      insert into public.notifications (user_id, type, related_event_id) values (v_host, 'join_requests', v_event);
    end if;
  elsif not exists (select 1 from public.rsvps where event_id = v_event and status = 'requested') then
    update public.notifications set read = true
    where user_id = v_host and related_event_id = v_event and type = 'join_requests' and not read;
  end if;
  return null;
end;
$$;
revoke execute on function private.after_rsvp_request() from public, anon, authenticated;
create trigger rsvp_request_notify after insert or update of status or delete on public.rsvps
  for each row execute function private.after_rsvp_request();

-- Turning approval off lets everyone waiting in, oldest request first.
create function private.after_approval_off()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
begin
  if old.approve_guests and not new.approve_guests then
    for v_user in
      select user_id from public.rsvps where event_id = new.id and status = 'requested' order by created_at
    loop
      perform private.accept_request(new.id, v_user);
    end loop;
  end if;
  return null;
end;
$$;
revoke execute on function private.after_approval_off() from public, anon, authenticated;
create trigger events_approval_off after update of approve_guests on public.events
  for each row execute function private.after_approval_off();

-- Your request is part of what the event page needs.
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
      'my_status', (select r.status from public.rsvps r where r.event_id = e.id and r.user_id = (select auth.uid())),
      'my_waitlist_rank', (
        select count(*) from public.rsvps w, public.rsvps me
        where me.event_id = e.id and me.user_id = (select auth.uid()) and me.waitlist_position is not null
          and w.event_id = e.id and w.waitlist_position is not null
          and w.waitlist_position <= me.waitlist_position),
      'rsvp_open', (
        e.status = 'published'
        and (e.rsvp_by is null or now() <= e.rsvp_by)
        and (e.date_time is null or now() <= e.date_time)),
      'has_questions', exists (select 1 from public.event_questions q where q.event_id = e.id),
      'needs_approval', private.needs_approval((select auth.uid()), e.id)
    )
    from public.events e where e.id = p_event_id
  ) end;
$$;

create or replace function public.save_event(p_event jsonb, p_questions jsonb default '[]'::jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_event_id uuid := nullif(p_event ->> 'id', '')::uuid;
  question jsonb;
  v_question_id uuid;
  opt jsonb;
  v_option_id uuid;
  kept_questions uuid[] := '{}';
  -- "Place updated" for a changed link: only on events that were published before this save.
  v_was_published boolean := false;
  v_old_link text;
  v_new_link text := case when coalesce(p_event ->> 'location_type', 'place') = 'online'
                          then nullif(p_event ->> 'online_link', '') end;
  kept_options uuid[];
  q_pos integer := 0;
  o_pos integer;
begin
  if (select auth.uid()) is null then
    raise exception 'Sign in to save events';
  end if;

  if v_event_id is null then
    insert into public.events (
      host_id, title, description, date_time, ends_at, rsvp_by, location, map_link,
      location_lat, location_lng, location_type,
      cover_image, capacity, visibility, status, allow_guest_invites, approve_guests
    ) values (
      (select auth.uid()),
      p_event ->> 'title',
      nullif(p_event ->> 'description', ''),
      nullif(p_event ->> 'date_time', '')::timestamptz,
      nullif(p_event ->> 'ends_at', '')::timestamptz,
      nullif(p_event ->> 'rsvp_by', '')::timestamptz,
      nullif(p_event ->> 'location', ''),
      nullif(p_event ->> 'map_link', ''),
      nullif(p_event ->> 'location_lat', '')::double precision,
      nullif(p_event ->> 'location_lng', '')::double precision,
      coalesce(nullif(p_event ->> 'location_type', ''), 'place'),
      nullif(p_event ->> 'cover_image', ''),
      nullif(p_event ->> 'capacity', '')::integer,
      coalesce(nullif(p_event ->> 'visibility', ''), 'public')::public.event_visibility,
      coalesce(nullif(p_event ->> 'status', ''), 'draft'),
      coalesce((p_event ->> 'allow_guest_invites')::boolean, false),
      coalesce((p_event ->> 'approve_guests')::boolean, true)
    )
    returning id into v_event_id;
  else
    select status = 'published' into v_was_published
    from public.events where id = v_event_id and host_id = (select auth.uid());
    update public.events set
      title = p_event ->> 'title',
      description = nullif(p_event ->> 'description', ''),
      date_time = nullif(p_event ->> 'date_time', '')::timestamptz,
      ends_at = nullif(p_event ->> 'ends_at', '')::timestamptz,
      rsvp_by = nullif(p_event ->> 'rsvp_by', '')::timestamptz,
      location = nullif(p_event ->> 'location', ''),
      map_link = nullif(p_event ->> 'map_link', ''),
      location_lat = nullif(p_event ->> 'location_lat', '')::double precision,
      location_lng = nullif(p_event ->> 'location_lng', '')::double precision,
      location_type = coalesce(nullif(p_event ->> 'location_type', ''), 'place'),
      cover_image = nullif(p_event ->> 'cover_image', ''),
      capacity = nullif(p_event ->> 'capacity', '')::integer,
      visibility = coalesce(nullif(p_event ->> 'visibility', ''), 'public')::public.event_visibility,
      status = coalesce(nullif(p_event ->> 'status', ''), 'draft'),
      allow_guest_invites = coalesce((p_event ->> 'allow_guest_invites')::boolean, false),
      -- Not sent by older app versions: keep what it was.
      approve_guests = coalesce((p_event ->> 'approve_guests')::boolean, approve_guests),
      updated_at = now()
    where id = v_event_id and host_id = (select auth.uid());
    if not found then
      raise exception 'Event not found, or you are not its host';
    end if;
  end if;

  select url into v_old_link from public.event_links where event_id = v_event_id;
  if v_new_link is not null then
    insert into public.event_links (event_id, url) values (v_event_id, v_new_link)
    on conflict (event_id) do update set url = excluded.url, updated_at = now()
    where event_links.url is distinct from excluded.url;
  else
    delete from public.event_links where event_id = v_event_id;
  end if;
  if coalesce(v_was_published, false) and v_old_link is distinct from v_new_link then
    update public.events set location_updated_at = now() where id = v_event_id;
  end if;

  for question in select * from jsonb_array_elements(coalesce(p_questions, '[]'::jsonb)) loop
    v_question_id := null;
    if coalesce(question ->> 'id', '') ~ '^[0-9a-f-]{36}$' then
      update public.event_questions set
        position = q_pos,
        text = question ->> 'text',
        type = (question ->> 'type')::public.question_type,
        image_url = nullif(question ->> 'image_url', ''),
        important = coalesce((question ->> 'important')::boolean, false)
      where id = (question ->> 'id')::uuid and event_questions.event_id = v_event_id
      returning id into v_question_id;
    end if;
    if v_question_id is null then
      insert into public.event_questions (event_id, position, text, type, image_url, important)
      values (
        v_event_id, q_pos, question ->> 'text',
        (question ->> 'type')::public.question_type, nullif(question ->> 'image_url', ''),
        coalesce((question ->> 'important')::boolean, false)
      )
      returning id into v_question_id;
    end if;
    kept_questions := kept_questions || v_question_id;

    kept_options := '{}';
    o_pos := 0;
    for opt in select * from jsonb_array_elements(coalesce(question -> 'options', '[]'::jsonb)) loop
      v_option_id := null;
      if coalesce(opt ->> 'id', '') ~ '^[0-9a-f-]{36}$' then
        update public.event_question_options set position = o_pos, label = opt ->> 'label'
        where id = (opt ->> 'id')::uuid and event_question_options.question_id = v_question_id
        returning id into v_option_id;
      end if;
      if v_option_id is null then
        insert into public.event_question_options (question_id, position, label)
        values (v_question_id, o_pos, opt ->> 'label')
        returning id into v_option_id;
      end if;
      kept_options := kept_options || v_option_id;
      o_pos := o_pos + 1;
    end loop;
    delete from public.event_question_options
      where event_question_options.question_id = v_question_id
        and not (id = any (kept_options));

    q_pos := q_pos + 1;
  end loop;

  delete from public.event_questions
    where event_questions.event_id = v_event_id and not (id = any (kept_questions));

  return v_event_id;
end;
$$;
