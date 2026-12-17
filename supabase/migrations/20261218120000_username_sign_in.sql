-- Sign in with a username (2026-12-18). The Edge Function sign-in-username looks the
-- username up, finds the email with its server-only key, and signs in with the password —
-- so a username is never turned into an email for anyone.
-- Failed attempts are counted here to slow down guessing (per username and per IP).
-- Only the Edge Function (service role) touches this table: RLS on, no policies.

create table public.login_attempts (
  id bigint generated always as identity primary key,
  key text not null,            -- 'u:<username>' or 'ip:<address>'
  created_at timestamptz not null default now()
);
alter table public.login_attempts enable row level security;
revoke all on public.login_attempts from anon, authenticated;
create index login_attempts_key_idx on public.login_attempts (key, created_at);
