-- Agreeing to the Terms and Privacy Policy (2026-12-21).
-- New accounts tick a box in onboarding step 1 (app) / the website's onboarding form.
-- terms_accepted_at records when; the server sets the time (the client only asks for it),
-- it can't be changed or cleared afterwards, and onboarding can't finish without it.
-- Accounts onboarded before this keep null (they joined under the drafts).

alter table public.users add column terms_accepted_at timestamptz;

-- Own row only (users update policy); others can't read it (not in the select grant).
grant update (terms_accepted_at) on public.users to authenticated;

create or replace function public.guard_user_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.onboarded_at is not null then
    new.account_type := old.account_type;
    new.onboarded_at := old.onboarded_at;
  end if;

  -- Set once, by the server's clock.
  if old.terms_accepted_at is not null then
    new.terms_accepted_at := old.terms_accepted_at;
  elsif new.terms_accepted_at is not null then
    new.terms_accepted_at := now();
  end if;

  if old.onboarded_at is null and new.onboarded_at is not null and new.terms_accepted_at is null then
    raise exception 'Please agree to the Terms and Privacy Policy first.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke execute on function public.guard_user_update() from public, anon, authenticated;
