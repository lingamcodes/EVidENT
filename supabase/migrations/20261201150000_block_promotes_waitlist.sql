-- Blocking someone who was GOING to your event frees their spot; promote the
-- first waitlisted guest, the same as when a guest leaves (private.apply_rsvp).

create or replace function private.on_block()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_freed record;
begin
  delete from public.follows
    where (follower_id = new.blocker_id and target_id = new.blocked_id)
       or (follower_id = new.blocked_id and target_id = new.blocker_id);

  for v_freed in
    delete from public.rsvps r using public.events e
      where r.event_id = e.id and e.host_id = new.blocker_id and r.user_id = new.blocked_id
      returning r.event_id, (r.status = 'yes' and r.waitlist_position is null) as was_going
  loop
    if v_freed.was_going then
      update public.rsvps set waitlist_position = null, updated_at = now()
      where id = (
        select id from public.rsvps
        where event_id = v_freed.event_id and waitlist_position is not null
        order by waitlist_position
        limit 1
      );
    end if;
  end loop;

  delete from public.event_invites i using public.events e
    where i.event_id = e.id and e.host_id = new.blocker_id and i.invitee_id = new.blocked_id;
  return new;
end;
$$;
revoke execute on function private.on_block() from public, anon, authenticated;
