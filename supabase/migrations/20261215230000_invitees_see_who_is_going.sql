-- Invited people see the full "who's going" list before they reply (decided 2026-12-15:
-- the host picked them, and who else is going is what they decide on). Still hidden from
-- people who only found a public event themselves, or are waiting on a join request —
-- they see the count and their friends going (get_event_social).
create or replace function public.get_event_participants(p_event_id uuid)
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(json_agg(json_build_object('id', u.id, 'name', u.name, 'avatar_url', u.avatar_url)
                           order by r.created_at), '[]'::json)
  from public.rsvps r
  join public.users u on u.id = r.user_id
  where r.event_id = p_event_id
    and r.status = 'yes'
    and r.waitlist_position is null
    and not public.is_blocked_between((select auth.uid()), u.id)
    and (
      public.is_event_host(p_event_id)
      or exists (
        select 1 from public.rsvps me
        where me.event_id = p_event_id
          and me.user_id = (select auth.uid())
          and me.status = 'yes'
          and me.waitlist_position is null
      )
      or exists (
        select 1 from public.event_invites i
        where i.event_id = p_event_id and i.invitee_id = (select auth.uid())
      )
    );
$$;
