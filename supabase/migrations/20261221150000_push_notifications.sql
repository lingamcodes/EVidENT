-- Push notifications (Expo Push, decided 2026-12-15; built 2026-12-21).
-- • The app saves its Expo push token via register_push_token (one row per device; a phone
--   that signs into another account moves to that account). Sign-out / the Settings switch
--   remove it (unregister_push_token). Nobody can read tokens through the API.
-- • Every new notifications row is sent to the person's devices by a trigger, straight from
--   Postgres (pg_net → Expo's push service), with the same wording as the Notifications
--   screen. Sending is asynchronous: a slow or failed push never blocks the action.
-- • Expo returns DeviceNotRegistered for uninstalled apps; those tokens are dropped by the
--   nightly 'clean-push-tokens' job when unused for 60 days (re-registered on every launch).

create extension if not exists pg_net with schema extensions;

create table public.push_tokens (
  token text primary key check (token ~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{1,100}\]$'),
  user_id uuid not null references public.users (id) on delete cascade,
  platform text check (platform in ('ios', 'android')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index push_tokens_user on public.push_tokens (user_id);
alter table public.push_tokens enable row level security;
-- No policies: only the functions below touch it.

create function public.register_push_token(p_token text, p_platform text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'Sign in first'; end if;
  insert into public.push_tokens (token, user_id, platform)
  values (p_token, v_uid, p_platform)
  on conflict (token) do update set user_id = v_uid, platform = excluded.platform, updated_at = now();
  -- At most 10 devices per person (oldest go).
  delete from public.push_tokens where token in (
    select token from public.push_tokens where user_id = v_uid order by updated_at desc offset 10);
end;
$$;
revoke execute on function public.register_push_token(text, text) from public, anon;
grant execute on function public.register_push_token(text, text) to authenticated;

create function public.unregister_push_token(p_token text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.push_tokens where token = p_token and user_id = (select auth.uid());
$$;
revoke execute on function public.unregister_push_token(text) from public, anon;
grant execute on function public.unregister_push_token(text) to authenticated;

-- The words on the phone's lock screen (same as src/app/notifications.tsx).
create function private.push_body(n public.notifications)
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
revoke execute on function private.push_body(public.notifications) from public, anon, authenticated;

create function private.send_push()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_messages jsonb;
begin
  select jsonb_agg(jsonb_build_object(
      'to', t.token,
      'title', (select e.title from public.events e where e.id = new.related_event_id),
      'body', private.push_body(new),
      'sound', 'default',
      'data', jsonb_build_object('type', new.type, 'eventId', new.related_event_id, 'notificationId', new.id)))
    into v_messages
    from public.push_tokens t where t.user_id = new.user_id;
  if v_messages is not null then
    perform net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      body := v_messages,
      headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb);
  end if;
  return null;
exception when others then
  return null; -- a push problem must never undo the notification itself
end;
$$;
revoke execute on function private.send_push() from public, anon, authenticated;

create trigger notifications_send_push after insert on public.notifications
  for each row execute function private.send_push();

select cron.schedule('clean-push-tokens', '40 19 * * *',
  $$delete from public.push_tokens where updated_at < now() - interval '60 days'$$);
