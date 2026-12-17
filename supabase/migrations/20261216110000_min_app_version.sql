-- "Please update": the oldest app version still allowed. The app compares its own version
-- (app.json "version") on start and shows an update screen if it's older. To force an update
-- after a breaking change, run in the SQL editor of that project (data, not schema):
--   update public.app_config set min_version = '1.2.0';
-- Readable by everyone (signed in or not); nobody can write it through the API.

create table public.app_config (
  id boolean primary key default true check (id),
  min_version text not null default '0.0.0' check (min_version ~ '^\d+\.\d+\.\d+$'),
  updated_at timestamptz not null default now()
);
alter table public.app_config enable row level security;
create policy "Anyone reads the app config" on public.app_config
  for select to anon, authenticated using (true);
revoke all on public.app_config from anon, authenticated;
grant select on public.app_config to anon, authenticated;

insert into public.app_config (id, min_version) values (true, '0.0.0');
