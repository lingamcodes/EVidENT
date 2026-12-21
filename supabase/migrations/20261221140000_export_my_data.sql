-- Download my data (2026-12-21): Settings → "Download my data" saves everything we hold
-- about the caller as one JSON file (Privacy Policy: access requests). Only the caller's
-- own rows; other people appear by name / username only. Photo files are listed by their
-- link; the app adds 7-day download links for the caller's own uploads.

create function public.export_my_data()
returns json
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select (select auth.uid()) as id)
  select json_build_object(
    'exported_at', now(),
    'account', (select to_jsonb(u) from public.users u, me where u.id = me.id),

    'friends_and_follows', coalesce((
      select json_agg(json_build_object(
        'direction', case when f.follower_id = me.id then 'you → them' else 'them → you' end,
        'name', o.name, 'username', o.username, 'status', f.status,
        'created_at', f.created_at, 'decided_at', f.decided_at) order by f.created_at)
      from public.follows f cross join me
      join public.users o on o.id = case when f.follower_id = me.id then f.target_id else f.follower_id end
      where me.id in (f.follower_id, f.target_id)), '[]'::json),

    'blocked', coalesce((
      select json_agg(json_build_object('name', o.name, 'username', o.username, 'created_at', b.created_at))
      from public.blocks b cross join me join public.users o on o.id = b.blocked_id
      where b.blocker_id = me.id), '[]'::json),

    'events_hosted', coalesce((
      select json_agg((to_jsonb(e) - 'invite_code') || jsonb_build_object(
        'questions', coalesce((
          select jsonb_agg(jsonb_build_object('text', q.text, 'type', q.type, 'options',
            coalesce((select jsonb_agg(o.label order by o.position)
                      from public.event_question_options o where o.question_id = q.id), '[]'::jsonb))
            order by q.position)
          from public.event_questions q where q.event_id = e.id), '[]'::jsonb),
        'how_to_pay', (select jsonb_build_object('details', p.details, 'qr_path', p.qr_path)
                       from public.event_payments p where p.event_id = e.id),
        'announcements', coalesce((
          select jsonb_agg(jsonb_build_object('content', a.content, 'created_at', a.created_at) order by a.created_at)
          from public.announcements a where a.event_id = e.id), '[]'::jsonb))
        order by e.date_time)
      from public.events e cross join me where e.host_id = me.id), '[]'::json),

    'replies', coalesce((
      select json_agg(json_build_object(
        'event', e.title, 'event_date', e.date_time, 'status', r.status,
        'waitlisted', r.waitlist_position is not null, 'paid_at', r.paid_at,
        'replied_at', r.created_at, 'updated_at', r.updated_at,
        'answers', coalesce((
          select json_agg(json_build_object('question', q.text,
                                            'answer', coalesce(o.label, a.text_answer)) order by q.position, o.position)
          from public.rsvp_answers a
          join public.event_questions q on q.id = a.question_id
          left join public.event_question_options o on o.id = a.option_id
          where a.rsvp_id = r.id), '[]'::json)) order by e.date_time)
      from public.rsvps r cross join me join public.events e on e.id = r.event_id
      where r.user_id = me.id), '[]'::json),

    'invites_received', coalesce((
      select json_agg(json_build_object('event', e.title, 'invited_by', ib.name, 'created_at', i.created_at)
                      order by i.created_at)
      from public.event_invites i cross join me
      join public.events e on e.id = i.event_id
      left join public.users ib on ib.id = i.invited_by
      where i.invitee_id = me.id), '[]'::json),

    'album_photos_you_added', coalesce((
      select json_agg(json_build_object('event', e.title, 'type', m.type, 'url', m.url, 'created_at', m.created_at)
                      order by m.created_at)
      from public.media m cross join me join public.events e on e.id = m.event_id
      where m.uploader_id = me.id), '[]'::json),

    'memory_photos', coalesce((
      select json_agg(json_build_object('event', e.title, 'url', p.url, 'created_at', p.created_at)
                      order by p.created_at)
      from public.memory_photos p cross join me join public.events e on e.id = p.event_id
      where p.user_id = me.id), '[]'::json),

    'memories', coalesce((
      select json_agg(json_build_object('event', e.title, 'hidden', mm.hidden, 'deleted', mm.deleted,
                                        'photos', mm.photos, 'updated_at', mm.updated_at))
      from public.memories mm cross join me join public.events e on e.id = mm.event_id
      where mm.user_id = me.id), '[]'::json),

    'reports_you_made', coalesce((
      select json_agg(json_build_object('reason', rp.reason, 'details', rp.details,
                                        'status', rp.status, 'created_at', rp.created_at) order by rp.created_at)
      from public.reports rp cross join me where rp.reporter_id = me.id), '[]'::json),

    'notifications', coalesce((
      select json_agg(json_build_object('type', n.type, 'event', e.title, 'read', n.read,
                                        'created_at', n.created_at) order by n.created_at)
      from public.notifications n cross join me left join public.events e on e.id = n.related_event_id
      where n.user_id = me.id), '[]'::json)
  )
  from me
  where me.id is not null;
$$;
revoke execute on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;
