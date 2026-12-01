-- A report's target is set to null when the reported account or event is
-- deleted, but the table check required a target, so the delete itself failed
-- (deleting a reported account or event was impossible). Require a target only
-- when the report is made; afterwards the report stays as a record.

alter table public.reports drop constraint reports_check;

drop policy "Report as yourself" on public.reports;
create policy "Report as yourself" on public.reports
  for insert to authenticated
  with check (
    reporter_id = (select auth.uid())
    and status = 'open'
    and (target_user_id is not null or target_event_id is not null)
  );
