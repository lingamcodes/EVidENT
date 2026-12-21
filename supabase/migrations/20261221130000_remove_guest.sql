-- Remove guest (2026-12-21): the host takes someone off the guest list (going or
-- waitlisted) until the event ends. They become 'refused' with removed_at set, so they
-- can't join again (apply_rsvp refuses 'refused'), their invite to the event goes,
-- their album photos go (trigger rsvp_left_removes_photos), the first waitlisted guest
-- moves up if a spot opened (as when someone leaves), and they get a
-- 'removed_from_event' notification. Their questionnaire answers are kept for the host.
-- They see "removed" (not "request declined") via get_event_social / get_invite_status.

alter table public.rsvps add column removed_at timestamptz;

create function public.remove_guest(p_event uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event record;
  v_rsvp record;
begin
  if not public.is_event_host(p_event) then
    raise exception 'Only the host can remove guests';
  end if;
  select host_id, date_time, ends_at into v_event from public.events where id = p_event for update;
  if p_user = v_event.host_id then
    raise exception 'You are hosting this event';
  end if;
  if coalesce(v_event.ends_at, v_event.date_time) < now() then
    raise exception 'This event has ended';
  end if;
  select status, waitlist_position into v_rsvp from public.rsvps
    where event_id = p_event and user_id = p_user for update;
  if not found or v_rsvp.status <> 'yes' then
    raise exception 'They aren''t on the guest list';
  end if;

  update public.rsvps
    set status = 'refused', waitlist_position = null, paid_at = null, removed_at = now(), updated_at = now()
    where event_id = p_event and user_id = p_user;

  -- A going spot opened up: move the first waitlisted guest in.
  if v_rsvp.waitlist_position is null then
    update public.rsvps set waitlist_position = null, updated_at = now()
    where id = (
      select id from public.rsvps
      where event_id = p_event and waitlist_position is not null
      order by waitlist_position
      limit 1
    );
  end if;

  delete from public.event_invites where event_id = p_event and invitee_id = p_user;

  insert into public.notifications (user_id, type, related_event_id)
  values (p_user, 'removed_from_event', p_event);
end;
$$;
revoke execute on function public.remove_guest(uuid, uuid) from public, anon;
grant execute on function public.remove_guest(uuid, uuid) to authenticated;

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
        and (e.rsvp_by is null or now() <= e.rsvp_by)
        and (e.date_time is null or now() <= e.date_time)),
      'has_questions', exists (select 1 from public.event_questions q where q.event_id = e.id),
      'needs_approval', private.needs_approval((select auth.uid()), e.id)
    )
    from public.events e where e.id = p_event_id
  ) end;
$$;


create or replace function public.get_invite_status(p_code text)
returns json
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select (select auth.uid()) as id),
  ev as (
    select e.id, e.host_id
    from public.events e, me
    where me.id is not null
      and e.invite_code = upper(trim(p_code)) and e.status = 'published'
      and not public.is_blocked_between(me.id, e.host_id)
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
      end as status
    from ev, me
  )
  select coalesce(
    (select json_build_object('status', st.status,
                              'event_id', case when st.status <> 'none' then st.id end)
     from st),
    json_build_object('status', 'none', 'event_id', null));
$$;

