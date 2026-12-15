-- PayNow was scrapped on 2026-12-15 (How to pay replaced it). The old columns never held
-- anything; dropped on the user's go-ahead (2026-12-15). Dropping them also removes them
-- from the events column grants.
alter table public.events drop column paynow_amount, drop column paynow_reference;
