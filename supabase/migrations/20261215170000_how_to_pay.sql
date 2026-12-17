-- How to pay: a host's payment details (text and/or a PayNow QR photo) that only the
-- host and guests CONFIRMED going can see — not people still asking, not the waitlist.
-- Nothing is paid through Evlore. events.cost stays the public amount ("$5"; null or 0
-- = no payment asked → the Free filter). Guests tick "I've paid" (rsvps.paid_at); the host
-- sees it in the Guests tab and can change it.

create table public.event_payments (
  event_id uuid primary key references public.events (id) on delete cascade,
  details text check (length(details) <= 300),
  -- Storage path in the private 'event-payments' bucket: <host_id>/<event_id>-<ts>.jpg
  qr_path text check (qr_path ~ '^[0-9a-f-]{36}/[^/]+\.jpg$'),
  updated_at timestamptz not null default now(),
  check (details is not null or qr_path is not null)
);
alter table public.event_payments enable row level security;
create policy "Host and confirmed guests read how to pay" on public.event_payments
  for select to authenticated
  using (
    public.is_event_host(event_id)
    or exists (select 1 from public.rsvps r
               where r.event_id = event_payments.event_id and r.user_id = (select auth.uid())
                 and r.status = 'yes' and r.waitlist_position is null)
  );
create policy "Hosts set how to pay" on public.event_payments
  for insert to authenticated with check (public.is_event_host(event_id));
create policy "Hosts change how to pay" on public.event_payments
  for update to authenticated using (public.is_event_host(event_id)) with check (public.is_event_host(event_id));
create policy "Hosts remove how to pay" on public.event_payments
  for delete to authenticated using (public.is_event_host(event_id));
revoke all on public.event_payments from anon;

-- QR photos: private bucket. The host uploads into their own folder; a file can be read
-- by whoever can read the event_payments row that points at it (host + confirmed guests).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('event-payments', 'event-payments', false, 3145728, array['image/jpeg']);
create policy "Hosts upload payment QR codes to their folder" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'event-payments' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Hosts replace their payment QR codes" on storage.objects
  for update to authenticated
  using (bucket_id = 'event-payments' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Hosts delete their payment QR codes" on storage.objects
  for delete to authenticated
  using (bucket_id = 'event-payments' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Host and confirmed guests read payment QR codes" on storage.objects
  for select to authenticated
  using (bucket_id = 'event-payments' and (
    (storage.foldername(name))[1] = (select auth.uid())::text
    or exists (select 1 from public.event_payments p where p.qr_path = storage.objects.name)));

-- "I've paid": set by the guest (while confirmed going) or the host.
alter table public.rsvps add column paid_at timestamptz;

create function public.mark_paid(p_event uuid, p_paid boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.rsvps set paid_at = case when p_paid then now() end
  where event_id = p_event and user_id = (select auth.uid())
    and status = 'yes' and waitlist_position is null;
  if not found then
    raise exception 'Only guests who are going can mark this';
  end if;
end;
$$;
revoke execute on function public.mark_paid(uuid, boolean) from public, anon;
grant execute on function public.mark_paid(uuid, boolean) to authenticated;

create function public.set_guest_paid(p_event uuid, p_user uuid, p_paid boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.events where id = p_event and host_id = (select auth.uid())) then
    raise exception 'Only the host can do this';
  end if;
  update public.rsvps set paid_at = case when p_paid then now() end
  where event_id = p_event and user_id = p_user;
  if not found then
    raise exception 'They have not replied to this event';
  end if;
end;
$$;
revoke execute on function public.set_guest_paid(uuid, uuid, boolean) from public, anon;
grant execute on function public.set_guest_paid(uuid, uuid, boolean) to authenticated;

-- Free filter = no payment asked (no amount, or 0).
create or replace function public.get_explore_events(
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_categories text[] default '{}',
  p_tag text default null,
  p_free boolean default false,
  p_order text default 'date',
  p_limit integer default 40
)
returns json
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select (select auth.uid()) as id),
  past as (
    select e.title, e.categories, e.date_time
    from public.events e, me
    where me.id is not null and e.status = 'published' and e.date_time < now()
      and cardinality(e.categories) > 0
      and (e.host_id = me.id or exists (
        select 1 from public.rsvps r
        where r.event_id = e.id and r.user_id = me.id and r.status = 'yes' and r.waitlist_position is null))
      and not exists (
        select 1 from public.memories m where m.user_id = me.id and m.event_id = e.id and m.deleted)
    order by e.date_time desc
    limit 30
  ),
  base as (
    select e.id, e.title, e.date_time, e.ends_at, e.location, e.location_type, e.cover_image,
           e.categories, e.tags, e.cost, e.host_id
    from public.events e, me
    where me.id is not null
      and e.status = 'published' and e.visibility = 'public'
      and e.date_time >= greatest(coalesce(p_from, now()), now())
      and (p_to is null or e.date_time < p_to)
      and not public.is_blocked_between(me.id, e.host_id)
      and (coalesce(cardinality(p_categories), 0) = 0 or e.categories && p_categories)
      and (p_tag is null or lower(trim(p_tag)) = any (e.tags))
      and (not coalesce(p_free, false) or coalesce(e.cost, 0) = 0)
      and (p_order <> 'score' or (
        e.host_id <> me.id
        and not exists (select 1 from public.rsvps r where r.event_id = e.id and r.user_id = me.id)))
    order by e.date_time
    limit 300
  ),
  scored as (
    select b.*,
      (select count(*) from public.rsvps r
        where r.event_id = b.id and r.status = 'yes' and r.waitlist_position is null) as going_count,
      (select count(*) from public.rsvps r
        join public.follows f on f.target_id = r.user_id and f.follower_id = (select id from me)
          and f.status = 'accepted' and private.activity_visible(r.user_id)
        where r.event_id = b.id and r.status = 'yes' and r.waitlist_position is null) as friends_count,
      exists (select 1 from public.follows f
        where f.follower_id = (select id from me) and f.target_id = b.host_id and f.status = 'accepted') as host_followed,
      (select p.title from past p where p.categories && b.categories order by p.date_time desc limit 1) as because
    from base b
  ),
  ranked as (
    select s.*,
      s.friends_count * 3 + case when s.host_followed then 4 else 0 end
        + case when s.because is not null then 2 else 0 end
        + least(s.going_count, 20) * 0.1 as score
    from scored s
  ),
  ordered as (
    select r.*, row_number() over (order by
      case when p_order = 'score' then r.score end desc nulls last,
      case when p_order = 'friends' then r.friends_count end desc nulls last,
      case when p_order = 'friends' then r.host_followed::int end desc nulls last,
      r.date_time, r.id) as rn
    from ranked r
    where p_order <> 'score' or r.score >= 1
  )
  select coalesce(json_agg(json_build_object(
    'id', o.id, 'title', o.title, 'date_time', o.date_time, 'ends_at', o.ends_at,
    'location', o.location, 'location_type', o.location_type, 'cover_image', o.cover_image,
    'categories', o.categories, 'tags', o.tags, 'cost', o.cost,
    'host', (select json_build_object('id', u.id, 'name', u.name, 'avatar_url', u.avatar_url)
             from public.users u where u.id = o.host_id),
    'going_count', o.going_count,
    'friends_count', o.friends_count,
    'friends', coalesce((
      select json_agg(json_build_object('id', x.id, 'name', x.name, 'avatar_url', x.avatar_url))
      from (
        select u.id, u.name, u.avatar_url
        from public.rsvps r
        join public.follows f on f.target_id = r.user_id and f.follower_id = (select id from me)
          and f.status = 'accepted' and private.activity_visible(r.user_id)
        join public.users u on u.id = r.user_id
        where r.event_id = o.id and r.status = 'yes' and r.waitlist_position is null
        order by r.updated_at desc
        limit 3
      ) x), '[]'::json),
    'host_followed', o.host_followed,
    'because', o.because
  ) order by o.rn), '[]'::json)
  from ordered o
  where o.rn <= least(greatest(coalesce(p_limit, 40), 1), 100);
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
