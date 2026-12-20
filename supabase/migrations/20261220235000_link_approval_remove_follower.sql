-- 1. Invite links no longer skip "Approve each guest" (Isaac, 2026-12-20). Links get
--    forwarded, so someone who joined by link asks like everyone else; only people the
--    host picked by name are already in. Link joins still count as invited (so a private
--    event opens for them), now marked with via_link.
--    Rows from before this can't be told apart, so those people keep skipping approval.
-- 2. Orgs can remove a follower (after going private, or one accepted by mistake).

alter table public.event_invites add column via_link boolean not null default false;

create or replace function public.join_event_by_code(code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  target record;
begin
  if (select auth.uid()) is null then
    raise exception 'Sign in to join events';
  end if;

  select e.id, e.host_id into target
  from public.events e
  where e.invite_code = upper(trim(code)) and e.status = 'published';

  if not found then
    raise exception 'That invite link is not valid (it may have been deleted)';
  end if;

  if target.host_id <> (select auth.uid()) then
    -- Already picked by the host: their row stays as it is (still skips approval).
    insert into public.event_invites (event_id, invitee_id, invited_by, via_link)
    values (target.id, (select auth.uid()), target.host_id, true)
    on conflict (event_id, invitee_id) do nothing;
  end if;

  return target.id;
end;
$$;

create or replace function private.needs_approval(p_uid uuid, p_event uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select e.approve_guests
       and not exists (select 1 from public.event_invites v
                       where v.event_id = e.id and v.invitee_id = p_uid and v.invited_by = e.host_id
                         and not v.via_link)
    from public.events e where e.id = p_event), false);
$$;

-- People remove a friend with unfollow_user (both sides go). An org's followers are one-way.
create function public.remove_follower(p_follower uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
begin
  if v_me is null then raise exception 'Not signed in'; end if;
  if (select account_type from public.users where id = v_me) is distinct from 'org' then
    raise exception 'Only organisations have followers to remove';
  end if;
  delete from public.follows
  where follower_id = p_follower and target_id = v_me and status = 'accepted';
end;
$$;
revoke execute on function public.remove_follower(uuid) from public, anon;
grant execute on function public.remove_follower(uuid) to authenticated;
