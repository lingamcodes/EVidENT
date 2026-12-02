-- WHERE: a place, online, or to be confirmed.
--   • events.location_type 'place' (as before) | 'online' | 'tbc'. Publishing never
--     insists on a place; the app reminds hosts of 'tbc' events instead.
--     Online events store location = 'Online' so every card reads naturally.
--   • event_links: the online event's link (https only). Readable only by the host
--     and confirmed-going guests (a meeting link shouldn't leak to everyone who can
--     see a public event). Written through save_event (the host).
--   • events.location_updated_at: set when an already-published event's place / type /
--     pin (trigger) or online link (save_event) changes, so guests see "Updated".

alter table public.events
  add column location_type text not null default 'place' check (location_type in ('place', 'online', 'tbc')),
  add column location_updated_at timestamptz;

-- Publishing needs a date, and a place only when "Where" is a place.
alter table public.events drop constraint events_published_complete;
alter table public.events add constraint events_published_complete
  check (status = 'draft' or (date_time is not null and (location_type <> 'place' or coalesce(location, '') <> '')));

create table public.event_links (
  event_id uuid primary key references public.events (id) on delete cascade,
  url text not null check (url ~ '^https://[^\s]+$' and length(url) <= 500),
  updated_at timestamptz not null default now()
);
alter table public.event_links enable row level security;
create policy "Host and confirmed guests read the online link" on public.event_links
  for select to authenticated
  using (
    public.is_event_host(event_id)
    or exists (select 1 from public.rsvps r
               where r.event_id = event_links.event_id and r.user_id = (select auth.uid())
                 and r.status = 'yes' and r.waitlist_position is null)
  );
create policy "Hosts set the online link" on public.event_links
  for insert to authenticated with check (public.is_event_host(event_id));
create policy "Hosts change the online link" on public.event_links
  for update to authenticated using (public.is_event_host(event_id)) with check (public.is_event_host(event_id));
create policy "Hosts remove the online link" on public.event_links
  for delete to authenticated using (public.is_event_host(event_id));
revoke all on public.event_links from anon;
revoke truncate, trigger, references on public.event_links from authenticated;

-- "Place updated": only once published, and only when something guests rely on changed.
create function private.before_event_location_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status = 'published' and (
       new.location is distinct from old.location
       or new.location_type is distinct from old.location_type
       or new.location_lat is distinct from old.location_lat
       or new.location_lng is distinct from old.location_lng) then
    new.location_updated_at := now();
  end if;
  return new;
end;
$$;
revoke execute on function private.before_event_location_change() from public, anon, authenticated;
create trigger event_location_changed before update on public.events
  for each row execute function private.before_event_location_change();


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
      coalesce(nullif(p_event ->> 'location_type', ''), 'place'),
      nullif(p_event ->> 'cover_image', ''),
      nullif(p_event ->> 'capacity', '')::integer,
      coalesce(nullif(p_event ->> 'visibility', ''), 'public')::public.event_visibility,
      coalesce(nullif(p_event ->> 'status', ''), 'draft'),
      coalesce((p_event ->> 'allow_guest_invites')::boolean, false)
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
           'lat', e.location_lat, 'lng', e.location_lng, 'location_type', e.location_type)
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
