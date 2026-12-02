-- Edit memory: every photo you uploaded can be removed there. Each choice now says
-- where it comes from: 'post' (your post-only photo), 'album' (the shared album —
-- 'mine' when you added it, so removing it takes it off the event for everyone),
-- or 'cover'.

create or replace function public.get_memory(p_event uuid)
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select case when not private.went_to((select auth.uid()), p_event) then null else json_build_object(
    'hidden', coalesce((select m.hidden from public.memories m
                        where m.user_id = (select auth.uid()) and m.event_id = p_event), false),
    'photos', (select m.photos from public.memories m
               where m.user_id = (select auth.uid()) and m.event_id = p_event),
    'choices', (select coalesce(json_agg(json_build_object('url', c.url, 'source', s.source, 'mine', s.mine)
                                order by c.ord), '[]'::json)
                from private.memory_choices((select auth.uid()), p_event) c
                cross join lateral (
                  select
                    case
                      when exists (select 1 from public.memory_photos mp
                                   where mp.user_id = (select auth.uid()) and mp.event_id = p_event and mp.url = c.url)
                        then 'post'
                      when exists (select 1 from public.media md where md.event_id = p_event and md.url = c.url)
                        then 'album'
                      else 'cover'
                    end as source,
                    exists (select 1 from public.memory_photos mp
                            where mp.user_id = (select auth.uid()) and mp.event_id = p_event and mp.url = c.url)
                    or exists (select 1 from public.media md
                               where md.event_id = p_event and md.url = c.url and md.uploader_id = (select auth.uid()))
                      as mine
                ) s)
  ) end;
$$;
