-- Back office (Isaac, 2026-12-30): staff tick any mix of actions on one report and apply
-- them together: delete the reported content, clear the person's profile, ban them.
-- All in one go: if one fails (e.g. a moderator ticks Ban), nothing is done.
-- The person is the reported person, or the host of a reported event.

-- Clearing a profile: photo, bio and social links (name and username stay). Logged.
create or replace function private.staff_clear_profile(p_user uuid, p_report uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb;
begin
  select jsonb_build_object('avatar_url', u.avatar_url, 'bio', u.bio, 'instagram', u.instagram, 'linkedin', u.linkedin)
    into v_old from public.users u where u.id = p_user;
  if v_old is null then
    raise exception 'That account no longer exists.';
  end if;
  update public.users set avatar_url = null, bio = null, instagram = null, linkedin = null where id = p_user;
  perform private.staff_log_add('delete_profile', p_user, null, p_report, v_old);
end;
$$;
revoke execute on function private.staff_clear_profile(uuid, uuid) from public, anon, authenticated;

create or replace function public.staff_act_on_report(
  p_report uuid,
  p_delete boolean default false,
  p_clear_profile boolean default false,
  p_ban boolean default false,
  p_ban_reason text default null)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.reports;
  v_kind text;
  v_person uuid;
begin
  perform private.require_staff();
  select * into r from public.reports where id = p_report;
  if not found then
    raise exception 'That report no longer exists.';
  end if;
  if not (coalesce(p_delete, false) or coalesce(p_clear_profile, false) or coalesce(p_ban, false)) then
    raise exception 'Tick at least one action.';
  end if;
  v_kind := case when r.target_photo is not null then 'photo'
                 when r.target_user_id is not null and r.target_event_id is not null then 'post'
                 when r.target_event_id is not null then 'event'
                 else 'profile' end;
  v_person := coalesce(r.target_user_id,
                       (select e.host_id from public.events e where e.id = r.target_event_id));

  -- Ban first: it checks admin, and it needs the person before an event is deleted.
  if p_ban then
    perform public.staff_ban(v_person, p_ban_reason);
  end if;
  -- A profile report's "delete" is clearing the profile: do it once.
  if p_delete and v_kind <> 'profile' then
    perform public.staff_delete_content(p_report);
  end if;
  if p_clear_profile or (p_delete and v_kind = 'profile') then
    if v_person is null then
      raise exception 'That account no longer exists.';
    end if;
    perform private.staff_clear_profile(v_person, p_report);
  end if;

  update public.reports set status = 'actioned' where id = p_report;
  return json_build_object('kind', v_kind, 'person', v_person);
end;
$$;
revoke execute on function public.staff_act_on_report(uuid, boolean, boolean, boolean, text) from public, anon;
grant execute on function public.staff_act_on_report(uuid, boolean, boolean, boolean, text) to authenticated;
