-- Personal invite links and the WhatsApp invite rules (2026-12-31, Isaac).
--
-- Each person who may invite gets their own link, so we know who shared it:
--   • the host's link (events.invite_code, as before) → Accept / Decline, straight in.
--   • a guest's link (invite_links)                   → private event: Ask to join, always;
--                                                       public event: Ask to join when the host
--                                                       approves guests, else Join.
-- People the host picked by name are straight in too (unchanged). The host's link no longer
-- needs approval (it did since 2026-12-20): if it spreads, the host resets it.
-- A guest's link only works while that guest may still invite (confirmed going, and the
-- event is public or allows guest invites), and never across a block or a ban.

-- ─── Guests' links ──────────────────────────────────────────────────────────
create table public.invite_links (
  code text primary key,
  event_id uuid not null references public.events(id) on delete cascade,
  owner_id uuid not null references public.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (event_id, owner_id)
);
create index invite_links_owner_idx on public.invite_links (owner_id);
-- RPCs only: no policies, no grants.
alter table public.invite_links enable row level security;
revoke all on public.invite_links from public, anon, authenticated;

-- Whether a person (not just the caller) may invite to an event: same rule as
-- can_invite_to_event.
create function private.may_invite(p_uid uuid, p_event uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.events e
    where e.id = p_event
      and (
        e.host_id = p_uid
        or (
          e.status = 'published'
          and (e.visibility = 'public' or e.allow_guest_invites)
          and exists (
            select 1 from public.rsvps r
            where r.event_id = e.id and r.user_id = p_uid
              and r.status = 'yes' and r.waitlist_position is null
          )
        )
      )
  );
$$;
revoke execute on function private.may_invite(uuid, uuid) from public, anon, authenticated;

-- Which event a code opens, and who shared it. No row = not a working link.
create function private.resolve_invite(p_code text)
returns table (event_id uuid, host_id uuid, sharer_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select e.id, e.host_id, e.host_id
  from public.events e
  where e.invite_code = upper(trim(p_code)) and e.status = 'published'
  union all
  select e.id, e.host_id, l.owner_id
  from public.invite_links l
  join public.events e on e.id = l.event_id
  where l.code = upper(trim(p_code)) and e.status = 'published'
    and l.owner_id <> e.host_id
    and private.may_invite(l.owner_id, e.id)
    and not private.is_banned(l.owner_id)
  limit 1;
$$;
revoke execute on function private.resolve_invite(text) from public, anon, authenticated;

-- A new code that no event or guest link uses yet.
create function private.fresh_invite_code()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_code text;
begin
  loop
    v_code := public.generate_invite_code();
    exit when not exists (select 1 from public.events where invite_code = v_code)
          and not exists (select 1 from public.invite_links where code = v_code);
  end loop;
  return v_code;
end;
$$;
revoke execute on function private.fresh_invite_code() from public, anon, authenticated;

-- ─── Your link for an event ──────────────────────────────────────────────────
-- Host: the event's link. A guest who may invite: their own (made the first time).
-- Anyone else: null.
create or replace function public.get_invite_code(p_event uuid)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_code text;
begin
  if v_uid is null then return null; end if;
  select e.invite_code into v_code from public.events e
  where e.id = p_event and e.status = 'published' and e.host_id = v_uid;
  if v_code is not null then return v_code; end if;

  if not public.can_invite_to_event(p_event)
     or not exists (select 1 from public.events e where e.id = p_event and e.status = 'published') then
    return null;
  end if;
  select l.code into v_code from public.invite_links l where l.event_id = p_event and l.owner_id = v_uid;
  if v_code is null then
    insert into public.invite_links (code, event_id, owner_id)
    values (private.fresh_invite_code(), p_event, v_uid)
    on conflict (event_id, owner_id) do nothing;
    select l.code into v_code from public.invite_links l where l.event_id = p_event and l.owner_id = v_uid;
  end if;
  return v_code;
end;
$$;

-- Host: a new event link. A guest: a new personal link. Either way the old one stops working.
create or replace function public.reset_invite_code(p_event uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_code text;
begin
  update public.events set invite_code = private.fresh_invite_code()
  where id = p_event and host_id = v_uid
  returning invite_code into v_code;
  if v_code is not null then return v_code; end if;

  update public.invite_links set code = private.fresh_invite_code(), created_at = now()
  where event_id = p_event and owner_id = v_uid
  returning code into v_code;
  if v_code is null then raise exception 'Only the host can do that'; end if;
  return v_code;
end;
$$;

-- ─── Who needs the host's OK ─────────────────────────────────────────────────
-- Straight in: the host picked you, or you came with the host's link.
-- Otherwise: private events always ask; public events ask when the host approves guests.
create or replace function private.needs_approval(p_uid uuid, p_event uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select case
      when exists (select 1 from public.event_invites v
                   where v.event_id = e.id and v.invitee_id = p_uid and v.invited_by = e.host_id) then false
      when e.visibility = 'private' then true
      else e.approve_guests
    end
    from public.events e where e.id = p_event), false);
$$;

-- Turning approval off lets everyone waiting in, but private events always approve
-- guests' invites, so there it changes nothing.
create or replace function private.after_approval_off()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
begin
  if old.approve_guests and not new.approve_guests and new.visibility <> 'private' then
    for v_user in
      select user_id from public.rsvps where event_id = new.id and status = 'requested' order by created_at
    loop
      perform private.accept_request(new.id, v_user);
    end loop;
  end if;
  return null;
end;
$$;

-- ─── Opening a link ──────────────────────────────────────────────────────────
-- Adds you to the event's invite list, as invited by whoever shared the link. The host's
-- link upgrades an invite you had from a guest (you're then straight in).
create or replace function public.join_event_by_code(code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  target record;
begin
  if v_uid is null then
    raise exception 'Sign in to join events';
  end if;

  select * into target from private.resolve_invite(code);
  if not found
     or public.is_blocked_between(v_uid, target.host_id)
     or public.is_blocked_between(v_uid, target.sharer_id) then
    raise exception 'That invite link is not valid (it may have been deleted)';
  end if;

  if target.host_id <> v_uid then
    insert into public.event_invites (event_id, invitee_id, invited_by, via_link)
    values (target.event_id, v_uid, target.sharer_id, true)
    on conflict (event_id, invitee_id) do update
      set invited_by = excluded.invited_by
      where excluded.invited_by = target.host_id
        and public.event_invites.invited_by <> target.host_id;
  end if;

  return target.event_id;
end;
$$;

-- Public preview of a link (no sign-in): the event, its host, and who shared it.
create or replace function public.get_invite_preview(code text)
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select json_build_object(
    'title', e.title,
    'host_name', u.name,
    'host_avatar_url', u.avatar_url,
    'date_time', e.date_time,
    'ends_at', e.ends_at,
    'location', e.location,
    'cover_image', e.cover_image,
    'visibility', e.visibility,
    -- null when the host shared it
    'invited_by_name', case when t.sharer_id <> t.host_id then s.name end
  )
  from private.resolve_invite(code) t
  join public.events e on e.id = t.event_id
  join public.users u on u.id = t.host_id
  join public.users s on s.id = t.sharer_id
  where not private.is_banned(t.host_id);
$$;

-- Where you stand with a link's event, plus what the invite screen offers when you
-- haven't replied: 'accept' (Accept / Decline), 'ask' (Ask to join) or 'join' (Join).
create or replace function public.get_invite_status(p_code text)
returns json
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select (select auth.uid()) as id),
  ev as (
    select t.event_id as id, t.host_id, t.sharer_id, e.visibility, e.approve_guests
    from private.resolve_invite(p_code) t
    join public.events e on e.id = t.event_id, me
    where me.id is not null
      and not public.is_blocked_between(me.id, t.host_id)
      and not public.is_blocked_between(me.id, t.sharer_id)
  ),
  st as (
    select ev.id,
      case
        when ev.host_id = me.id then 'hosting'
        else coalesce(
          (select case
              when r.status = 'yes' and r.waitlist_position is null then 'going'
              when r.status = 'yes' then 'waitlist'
              when r.status = 'requested' then 'requested'
              when r.status = 'refused' and r.removed_at is not null then 'removed'
              when r.status = 'refused' then 'refused'
              when r.status = 'no' then 'declined'
            end
           from public.rsvps r where r.event_id = ev.id and r.user_id = me.id),
          case when exists (
            select 1 from public.event_invites i where i.event_id = ev.id and i.invitee_id = me.id)
          then 'invited' end,
          'none')
      end as status,
      case
        when ev.sharer_id = ev.host_id
          or exists (select 1 from public.event_invites i
                     where i.event_id = ev.id and i.invitee_id = me.id and i.invited_by = ev.host_id)
          then 'accept'
        when ev.visibility = 'private' or ev.approve_guests then 'ask'
        else 'join'
      end as action
    from ev, me
  )
  select coalesce(
    (select json_build_object('status', st.status,
                              'event_id', case when st.status <> 'none' then st.id end,
                              'action', st.action)
     from st),
    json_build_object('status', 'none', 'event_id', null, 'action', null));
$$;
