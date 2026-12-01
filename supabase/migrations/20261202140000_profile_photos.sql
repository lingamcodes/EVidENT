-- PROFILE PHOTOS (Telegram-style slideshow at the top of a profile).
-- Every photo you set becomes a row here; users.avatar_url is the MAIN photo
-- (shown everywhere else) and comes first in the slideshow, then the rest newest
-- first. Setting avatar_url (upload, or "Set as main") adds the row if it's new,
-- so onboarding and Edit profile need no changes. Max 10 photos.
-- Files: avatars/<user_id>/photo-<ts>.jpg (1080px JPEG). Removing a photo goes
-- through delete_profile_photo (the app deletes the file from Storage).

create table public.profile_photos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  url text not null,
  created_at timestamptz not null default now(),
  unique (user_id, url)
);
create index profile_photos_user_idx on public.profile_photos (user_id, created_at desc);

alter table public.profile_photos enable row level security;
-- Read your own rows; everyone else gets photos through get_profile (block-aware).
create policy "Users read their own photos" on public.profile_photos
  for select to authenticated using (user_id = (select auth.uid()));
revoke insert, update, delete on public.profile_photos from anon, authenticated;

-- Existing profile pictures become the first photo.
insert into public.profile_photos (user_id, url, created_at)
select id, avatar_url, coalesce(onboarded_at, created_at) from public.users where avatar_url is not null;

create function private.add_profile_photo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.avatar_url is not null and new.avatar_url is distinct from old.avatar_url
     and not exists (select 1 from public.profile_photos where user_id = new.id and url = new.avatar_url) then
    if (select count(*) from public.profile_photos where user_id = new.id) >= 10 then
      raise exception 'You can have up to 10 photos. Delete one first.';
    end if;
    insert into public.profile_photos (user_id, url) values (new.id, new.avatar_url);
  end if;
  return new;
end;
$$;
revoke execute on function private.add_profile_photo() from public, anon, authenticated;
create trigger add_profile_photo after update of avatar_url on public.users
  for each row execute function private.add_profile_photo();

-- Delete one of your photos; if it was the main one, the newest other becomes main.
-- Returns the file's URL so the app can remove it from Storage.
create function public.delete_profile_photo(p_photo uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_url text;
begin
  delete from public.profile_photos where id = p_photo and user_id = v_me returning url into v_url;
  if v_url is null then raise exception 'Photo not found'; end if;
  update public.users set avatar_url = (
    select url from public.profile_photos where user_id = v_me order by created_at desc limit 1
  )
  where id = v_me and avatar_url = v_url;
  return v_url;
end;
$$;
revoke execute on function public.delete_profile_photo(uuid) from public, anon;
grant execute on function public.delete_profile_photo(uuid) to authenticated;

