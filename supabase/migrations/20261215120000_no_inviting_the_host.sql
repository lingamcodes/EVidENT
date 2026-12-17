-- Nobody can invite an event's host to their own event (guests' "Invite friends").
drop policy "Allowed users invite as themselves" on public.event_invites;
create policy "Allowed users invite as themselves" on public.event_invites
  for insert to authenticated
  with check (
    invited_by = (select auth.uid())
    and public.can_invite_to_event(event_id)
    and not public.is_blocked_between(invited_by, invitee_id)
    and not exists (select 1 from public.events e where e.id = event_id and e.host_id = invitee_id)
  );
