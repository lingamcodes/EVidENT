-- PLANNER (design 7a): your events in a date range, for the month calendar.
--   hosting  — published events you host
--   going    — confirmed going
--   waitlist — on the waitlist
--   invited  — invited (or said maybe) and not yet going / declined
-- Ranges overlap by start/end so multi-day events show on every day they cover.

create function public.get_planner(p_from timestamptz, p_to timestamptz)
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
           'location', e.location, 'cover_image', e.cover_image, 'status', b.status)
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
revoke execute on function public.get_planner(timestamptz, timestamptz) from public, anon;
grant execute on function public.get_planner(timestamptz, timestamptz) to authenticated;
