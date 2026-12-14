-- Settings → Your events: each row shows who went (faces + count), like Archive posts.
create or replace function public.get_my_all_events(p_limit integer default 30, p_offset integer default 0)
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(json_agg(json_build_object(
           'id', x.id, 'title', x.title, 'date_time', x.date_time, 'ends_at', x.ends_at,
           'cover_image', x.cover_image, 'hosting', x.hosting, 'deleted', x.deleted,
           'went', private.event_went(x.id))
         order by x.date_time desc nulls last, x.id), '[]'::json)
  from (
    select e.id, e.title, e.date_time, e.ends_at, e.cover_image, e.host_id = me.id as hosting,
           exists (select 1 from public.memories m
                   where m.user_id = me.id and m.event_id = e.id and m.deleted) as deleted
    from public.events e, (select (select auth.uid()) as id) me
    where me.id is not null and e.status = 'published'
      and (e.host_id = me.id
           or exists (select 1 from public.rsvps r
                      where r.event_id = e.id and r.user_id = me.id
                        and r.status = 'yes' and r.waitlist_position is null))
    order by e.date_time desc nulls last, e.id
    limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0)
  ) x;
$$;
