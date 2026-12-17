-- Group chat link (MVP feature 5: announcements-only page; chat stays in WhatsApp /
-- Telegram). A chat invite link lets anyone who has it join the group, so — like the online
-- link — only the host and guests CONFIRMED going can read it. events.external_chat_link
-- (initial schema, never used by the app, readable by anyone who can see the event) is left
-- empty; the app reads event_chats instead.

create table public.event_chats (
  event_id uuid primary key references public.events (id) on delete cascade,
  url text not null check (url ~ '^https://[^\s]+$' and length(url) <= 500),
  updated_at timestamptz not null default now()
);
alter table public.event_chats enable row level security;
create policy "Host and confirmed guests read the chat link" on public.event_chats
  for select to authenticated
  using (
    public.is_event_host(event_id)
    or exists (select 1 from public.rsvps r
               where r.event_id = event_chats.event_id and r.user_id = (select auth.uid())
                 and r.status = 'yes' and r.waitlist_position is null)
  );
create policy "Hosts set the chat link" on public.event_chats
  for insert to authenticated with check (public.is_event_host(event_id));
create policy "Hosts change the chat link" on public.event_chats
  for update to authenticated using (public.is_event_host(event_id)) with check (public.is_event_host(event_id));
create policy "Hosts remove the chat link" on public.event_chats
  for delete to authenticated using (public.is_event_host(event_id));
revoke all on public.event_chats from anon;
revoke truncate, trigger, references on public.event_chats from authenticated;

-- save_event: p_event.chat_link ('' / missing = none). Not sent by older app versions: keep it.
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
  v_qr text;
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
      cover_image, capacity, visibility, status, allow_guest_invites, approve_guests,
      categories, tags, cost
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
      coalesce((p_event ->> 'approve_guests')::boolean, true),
      coalesce((select array_agg(c) from jsonb_array_elements_text(p_event -> 'categories') c), '{}'),
      coalesce((select array_agg(t) from jsonb_array_elements_text(p_event -> 'tags') t), '{}'),
      nullif(p_event ->> 'cost', '')::numeric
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
      -- Older app versions don't send these: keep what they were.
      categories = case when p_event ? 'categories'
        then coalesce((select array_agg(c) from jsonb_array_elements_text(p_event -> 'categories') c), '{}')
        else categories end,
      tags = case when p_event ? 'tags'
        then coalesce((select array_agg(t) from jsonb_array_elements_text(p_event -> 'tags') t), '{}')
        else tags end,
      cost = case when p_event ? 'cost' then nullif(p_event ->> 'cost', '')::numeric else cost end,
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
  -- How to pay (only confirmed guests can read it). Not sent by older app versions: keep it.
  if p_event ? 'payment' then
    if jsonb_typeof(p_event -> 'payment') = 'object' then
      v_qr := nullif(p_event -> 'payment' ->> 'qr_path', '');
      if v_qr is not null and not starts_with(v_qr, (select auth.uid())::text || '/') then
        raise exception 'Upload the QR code first';
      end if;
      insert into public.event_payments (event_id, details, qr_path)
      values (v_event_id, nullif(trim(p_event -> 'payment' ->> 'details'), ''), v_qr)
      on conflict (event_id) do update set details = excluded.details, qr_path = excluded.qr_path, updated_at = now();
    else
      delete from public.event_payments where event_id = v_event_id;
    end if;
  end if;
  if p_event ? 'chat_link' then
    if nullif(p_event ->> 'chat_link', '') is not null then
      insert into public.event_chats (event_id, url) values (v_event_id, p_event ->> 'chat_link')
      on conflict (event_id) do update set url = excluded.url, updated_at = now()
      where event_chats.url is distinct from excluded.url;
    else
      delete from public.event_chats where event_id = v_event_id;
    end if;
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
