-- check_account (the log-in / sign-up hint "this email already has an account / uses Google")
-- can be asked by anyone, so someone could test a long list of emails to see who is on Evlore.
-- Limit it per network address: 200 lookups in 15 minutes (a campus shares one address, so
-- this stays well above normal use). Past that it raises an error; the app and website
-- already carry on without the hint when the lookup fails.
-- Attempts go in login_attempts as 'ca:<address>' (no API access; the nightly
-- 'delete-old-login-attempts' job clears them after a day).

create or replace function public.check_account(lookup_email text)
returns json
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_ip text;
  v_result json;
begin
  begin
    v_ip := nullif(trim(split_part(
      current_setting('request.headers', true)::json ->> 'x-forwarded-for', ',', 1)), '');
  exception when others then
    v_ip := null;
  end;

  if v_ip is not null then
    if (select count(*) from public.login_attempts
        where key = 'ca:' || v_ip and created_at > now() - interval '15 minutes') >= 200 then
      raise exception 'Too many tries. Please wait a few minutes and try again.'
        using errcode = 'P0001';
    end if;
    insert into public.login_attempts (key) values ('ca:' || v_ip);
  end if;

  with target as (
    select u.id, u.email_confirmed_at, u.encrypted_password
    from auth.users u
    where lower(u.email) = lower(trim(lookup_email))
    limit 1
  )
  select json_build_object(
    'exists', exists (select 1 from target),
    'confirmed', coalesce((select email_confirmed_at is not null from target), false),
    'has_password', coalesce((select coalesce(encrypted_password, '') <> '' from target), false),
    'has_google', exists (
      select 1 from auth.identities i
      join target t on t.id = i.user_id
      where i.provider = 'google'
    )
  ) into v_result;

  return v_result;
end;
$$;

revoke execute on function public.check_account(text) from public;
grant execute on function public.check_account(text) to anon, authenticated;
