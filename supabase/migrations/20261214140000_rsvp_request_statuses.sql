-- Host approval (2026-12-14): two new reply states. Added in their own migration because
-- Postgres can't use a new enum value in the same transaction that adds it.
--   requested — asked to join an event that needs the host's approval; not going yet
--   refused   — the host declined the request (can't ask again for that event)
alter type public.rsvp_status add value if not exists 'requested';
alter type public.rsvp_status add value if not exists 'refused';
