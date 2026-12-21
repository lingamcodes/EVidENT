-- Report one photo, and delete old reports / log-in records automatically.

-- ── 1. Report a single photo ───────────────────────────────────────────────
-- The photo's url (media.url or memory_photos.url), with the event (album photo) or the
-- person and event (photo on someone's memory post). Readable only in the dashboard.
alter table public.reports
  add column target_photo text check (char_length(target_photo) <= 500);

-- ── 2. Nightly clean-up (pg_cron) ──────────────────────────────────────────
-- The Privacy Policy promises: reports kept up to 1 year; failed log-ins cleared after
-- about a day (the sign-in function also clears them, but only when someone fails).
create extension if not exists pg_cron with schema pg_catalog;

-- 19:30 UTC = 3:30 am Singapore. Scheduling the same name again replaces the job.
select cron.schedule(
  'delete-old-reports',
  '30 19 * * *',
  $$delete from public.reports where created_at < now() - interval '1 year'$$
);
select cron.schedule(
  'delete-old-login-attempts',
  '35 19 * * *',
  $$delete from public.login_attempts where created_at < now() - interval '1 day'$$
);
