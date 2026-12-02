-- PLANNER MAP (design 7a's Map view): events get an exact spot. The host types the
-- place; the phone's geocoder (Apple / Google, on the device) finds it and the host can
-- drag the pin to fix it. Saved via save_event; returned by get_planner (lat / lng).
-- Both or neither: an event without coordinates just isn't on the map.

alter table public.events
  add column location_lat double precision,
  add column location_lng double precision,
  add constraint events_location_coords check (
    (location_lat is null and location_lng is null)
    or (location_lat is not null and location_lng is not null
        and location_lat between -90 and 90 and location_lng between -180 and 180)
  );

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
      location_lat, location_lng,
      cover_image, capacity, visibility, status, allow_guest_invites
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
      nullif(p_event ->> 'cover_image', ''),
      nullif(p_event ->> 'capacity', '')::integer,
      coalesce(nullif(p_event ->> 'visibility', ''), 'public')::public.event_visibility,
      coalesce(nullif(p_event ->> 'status', ''), 'draft'),
      coalesce((p_event ->> 'allow_guest_invites')::boolean, false)
    )
    returning id into v_event_id;
  else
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
      cover_image = nullif(p_event ->> 'cover_image', ''),
      capacity = nullif(p_event ->> 'capacity', '')::integer,
      visibility = coalesce(nullif(p_event ->> 'visibility', ''), 'public')::public.event_visibility,
      status = coalesce(nullif(p_event ->> 'status', ''), 'draft'),
      allow_guest_invites = coalesce((p_event ->> 'allow_guest_invites')::boolean, false),
      updated_at = now()
    where id = v_event_id and host_id = (select auth.uid());
    if not found then
      raise exception 'Event not found, or you are not its host';
    end if;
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

create or replace function public.get_planner(p_from timestamptz, p_to timestamptz)
returns json
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select (select auth.uid()) as id),
  mine as (
    select e.id, 'hosting' as status
    from public.events e, me
    where e.host_id = me.id and e.status = 'published'
    union all
    select r.event_id, case when r.waitlist_position is null then 'going' else 'waitlist' end
    from public.rsvps r, me
    where r.user_id = me.id and r.status = 'yes'
    union all
    select i.event_id, 'invited'
    from public.event_invites i, me
    where i.invitee_id = me.id
      and not exists (select 1 from public.rsvps r
                      where r.event_id = i.event_id and r.user_id = me.id and r.status in ('yes', 'no'))
  ),
  -- One row per event: hosting > going > waitlist > invited.
  best as (
    select distinct on (m.id) m.id, m.status
    from mine m
    order by m.id, array_position(array['hosting', 'going', 'waitlist', 'invited'], m.status)
  )
  select coalesce(json_agg(json_build_object(
           'id', e.id, 'title', e.title, 'date_time', e.date_time, 'ends_at', e.ends_at,
           'location', e.location, 'cover_image', e.cover_image, 'status', b.status,
           'lat', e.location_lat, 'lng', e.location_lng)
         order by e.date_time), '[]'::json)
  from best b
  join public.events e on e.id = b.id, me
  where e.status = 'published'
    and e.date_time is not null
    and e.date_time < p_to
    and coalesce(e.ends_at, e.date_time) >= p_from
    and public.can_view_event(e.id)
    and not public.is_blocked_between(me.id, e.host_id);
$$;
