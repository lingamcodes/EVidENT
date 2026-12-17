-- Guests can invite (and get the invite link) only once they're confirmed going — not
-- while only invited, waitlisted or waiting on a request (decided 2026-12-15). Applies to
-- public events, and to private events where the host allows guest invites. The host can
-- always invite. Used by the event_invites insert policy and get_invite_code.
create or replace function public.can_invite_to_event(target_event_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.events e
    where e.id = target_event_id
      and (
        e.host_id = (select auth.uid())
        or (
          e.status = 'published'
          and (e.visibility = 'public' or e.allow_guest_invites)
          and exists (
            select 1 from public.rsvps r
            where r.event_id = e.id and r.user_id = (select auth.uid())
              and r.status = 'yes' and r.waitlist_position is null
          )
        )
      )
  );
$$;
