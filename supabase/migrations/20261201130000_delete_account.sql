-- Delete account (App Store requirement). Deleting the auth user cascades to
-- public.users and from there to everything they own: events they host (with
-- their RSVPs, answers, invites, questions), their RSVPs/answers elsewhere,
-- follows both ways, invites they sent or received, seen items.
-- Their photos in Storage are removed by the app first through the Storage API
-- (Supabase doesn't allow deleting storage objects with SQL).

create function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'Sign in to delete your account';
  end if;
  delete from auth.users where id = v_uid;
end;
$$;

revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
