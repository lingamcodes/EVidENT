-- 1. Invite screen: hosts and people already going (or waiting, or already invited) aren't
--    offered "Join event" again. get_invite_status(code) → your status for that event.
--    Signed-in only; the event id comes back only when you're already involved (so it
--    tells a stranger nothing get_invite_preview doesn't).
-- 2. Explore chips: categories in your own order — the most friends going to upcoming
--    public events first, then the categories of your most recent events.
--    get_category_order() → [{category, friends_going, last_at}] (only categories with
--    either; the app puts the rest after in the usual order).

create function public.get_invite_status(p_code text)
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

revoke execute on function public.get_invite_status(text) from public, anon;
grant execute on function public.get_invite_status(text) to authenticated;

create function public.get_category_order()
returns json
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select (select auth.uid()) as id),
  friends_going as (
    select c as category, count(*) as n
    from me cross join public.events e
    cross join lateral unnest(e.categories) as c
    join public.rsvps r on r.event_id = e.id and r.status = 'yes' and r.waitlist_position is null
    join public.follows f on f.target_id = r.user_id and f.follower_id = me.id and f.status = 'accepted'
    where me.id is not null
      and e.status = 'published' and e.visibility = 'public' and e.date_time >= now()
      and e.host_id <> me.id
      and not public.is_blocked_between(me.id, e.host_id)
    group by c
  ),
  recent as (
    -- Events you hosted or are/were going to (not deleted from your archive).
    select c as category, max(e.date_time) as last_at
    from me cross join public.events e
    cross join lateral unnest(e.categories) as c
    where me.id is not null and e.status = 'published' and e.date_time is not null
      and (e.host_id = me.id or exists (
        select 1 from public.rsvps r
        where r.event_id = e.id and r.user_id = me.id and r.status = 'yes' and r.waitlist_position is null))
      and not exists (
        select 1 from public.memories m where m.user_id = me.id and m.event_id = e.id and m.deleted)
    group by c
  ),
  cats as (
    select category from friends_going
    union
    select category from recent
  )
  select coalesce(json_agg(json_build_object(
      'category', k.category,
      'friends_going', coalesce(fg.n, 0),
      'last_at', r.last_at)
    order by coalesce(fg.n, 0) desc, r.last_at desc nulls last, k.category), '[]'::json)
  from cats k
  left join friends_going fg on fg.category = k.category
  left join recent r on r.category = k.category;
$$;

revoke execute on function public.get_category_order() from public, anon;
grant execute on function public.get_category_order() to authenticated;
