-- Declining a friend request removes it: the asker sees "Add friend" again
-- (instead of a quiet 'rejected' that kept showing "Requested").

create or replace function public.respond_to_request(p_requester uuid, p_accept boolean)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
begin
  if v_me is null then raise exception 'Not signed in'; end if;
  if p_accept then
    update public.follows set status = 'accepted', decided_at = now()
    where follower_id = p_requester and target_id = v_me and status = 'pending';
  else
    delete from public.follows
    where follower_id = p_requester and target_id = v_me and status in ('pending', 'rejected');
  end if;
  if not found then raise exception 'This request is no longer waiting'; end if;
  return private.relation(v_me, p_requester);
end;
$$;

-- Requests declined before this change: reset them too.
delete from public.follows where status = 'rejected';
