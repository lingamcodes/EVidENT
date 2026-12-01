-- Security pass (2026-12-02 diagnostics). Closes the gaps found in the audit:
--
-- 1. Album photos: anyone who could SEE a public event could add photos to it.
--    Now only the host and guests who were confirmed going.
-- 2. users: someone who blocked you (or you them) could still read the basic
--    profile row directly (name, photo, bio). Now hidden both ways, like get_profile.
-- 3. rsvp_answers written directly (not through the RPCs) could point at an
--    option from a different question. The option must belong to the question.
-- 4. Friend requests: at most 50 a day per person (spam guard, like reports).
-- 5. Defence in depth: signed-out (anon) clients get no table access at all
--    (they only use get_invite_preview / check_account), and nobody gets
--    TRUNCATE / TRIGGER / REFERENCES through the API roles. Applies to new
--    tables too. RLS already blocked these; this removes the grants underneath.
-- 6. Indexes for reports' foreign keys (advisor).

-- 1 ── Album uploads ─────────────────────────────────────────────────────────
drop policy "Users upload media to viewable events" on public.media;
create policy "Hosts and guests who went add photos" on public.media
  for insert to authenticated
  with check (
    uploader_id = (select auth.uid())
    and public.can_view_event(event_id)
    and (
      public.is_event_host(event_id)
      or exists (
        select 1 from public.rsvps r
        where r.event_id = media.event_id and r.user_id = (select auth.uid())
          and r.status = 'yes' and r.waitlist_position is null
      )
    )
  );

-- 2 ── Blocked people can't read each other's row ───────────────────────────
drop policy "Profiles are readable by signed-in users" on public.users;
create policy "Profiles are readable by signed-in users" on public.users
  for select to authenticated
  using (id = (select auth.uid()) or not public.is_blocked_between((select auth.uid()), id));

-- 3 ── Answer options must belong to their question ─────────────────────────
drop policy "Guests answer through their RSVP" on public.rsvp_answers;
create policy "Guests answer through their RSVP" on public.rsvp_answers
  for insert to authenticated
  with check (
    exists (
      select 1 from public.rsvps r
      join public.event_questions q on q.event_id = r.event_id
      where r.id = rsvp_answers.rsvp_id and q.id = rsvp_answers.question_id and r.user_id = (select auth.uid())
    )
    and (
      option_id is null
      or exists (select 1 from public.event_question_options o where o.id = option_id and o.question_id = rsvp_answers.question_id)
    )
  );
drop policy "Guests update their answers" on public.rsvp_answers;
create policy "Guests update their answers" on public.rsvp_answers
  for update to authenticated
  using (exists (select 1 from public.rsvps r where r.id = rsvp_answers.rsvp_id and r.user_id = (select auth.uid())))
  with check (
    exists (
      select 1 from public.rsvps r
      join public.event_questions q on q.event_id = r.event_id
      where r.id = rsvp_answers.rsvp_id and q.id = rsvp_answers.question_id and r.user_id = (select auth.uid())
    )
    and (
      option_id is null
      or exists (select 1 from public.event_question_options o where o.id = option_id and o.question_id = rsvp_answers.question_id)
    )
  );

-- 4 ── Friend request cap ────────────────────────────────────────────────────
create or replace function public.follow_user(p_target uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
begin
  if v_me is null then raise exception 'Not signed in'; end if;
  if p_target = v_me then raise exception 'That''s you'; end if;
  if not exists (select 1 from public.users where id = p_target and onboarded_at is not null)
     or public.is_blocked_between(v_me, p_target) then
    raise exception 'Account not found';
  end if;
  if (select account_type from public.users where id = p_target) = 'individual'
     and (select count(*) from public.follows
          where follower_id = v_me and status = 'pending' and created_at > now() - interval '1 day') >= 50 then
    raise exception 'You''ve sent a lot of friend requests today. Try again tomorrow.';
  end if;
  insert into public.follows (follower_id, target_id) values (v_me, p_target)
  on conflict (target_id, follower_id) do nothing;
  return private.relation(v_me, p_target);
end;
$$;

-- 5 ── Grants underneath RLS ─────────────────────────────────────────────────
revoke all on all tables in schema public from anon;
revoke truncate, trigger, references on all tables in schema public from authenticated;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke truncate, trigger, references on tables from authenticated;

-- 6 ── Indexes ───────────────────────────────────────────────────────────────
create index reports_target_user_idx on public.reports (target_user_id);
create index reports_target_event_idx on public.reports (target_event_id);
