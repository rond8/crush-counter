alter table public.whispers add column if not exists image_path text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('whisper-photos', 'whisper-photos', true, 409600, array['image/webp'])
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Whisper photos are publicly readable" on storage.objects;
create policy "Whisper photos are publicly readable"
  on storage.objects for select
  using (bucket_id = 'whisper-photos');

drop policy if exists "Users can upload their own whisper photos" on storage.objects;
create policy "Users can upload their own whisper photos"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'whisper-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users can delete their own whisper photos" on storage.objects;
create policy "Users can delete their own whisper photos"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'whisper-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop function if exists public.get_whispers_v4(text, text, uuid);
create function public.get_whispers_v4(p_search text default '', p_tag text default '', p_parent_id uuid default null)
returns table(
  id uuid, body text, color text, tags text[], is_anonymous boolean,
  author_username text, author_avatar_url text, like_count bigint,
  liked_by_me boolean, reply_count bigint, attached_music jsonb,
  image_path text, created_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  return query
  select
    w.id, w.body, w.color, w.tags, w.is_anonymous,
    case when w.is_anonymous then null else p.username end,
    case when w.is_anonymous then null else p.avatar_url end,
    (select count(*) from public.whisper_likes wl where wl.whisper_id = w.id),
    case when me is null then false else exists (
      select 1 from public.whisper_likes wl2
      where wl2.whisper_id = w.id and wl2.user_id = me
    ) end,
    (select count(*) from public.whispers r where r.parent_id = w.id),
    w.attached_music, w.image_path, w.created_at
  from public.whispers w
  left join public.profiles p on p.id = w.user_id
  where ((p_parent_id is null and w.parent_id is null) or w.parent_id = p_parent_id)
    and (coalesce(trim(p_search), '') = '' or w.body ilike '%' || trim(p_search) || '%'
      or (not w.is_anonymous and p.username ilike '%' || trim(p_search) || '%'))
    and (coalesce(trim(p_tag), '') = '' or lower(trim(p_tag)) = any(w.tags))
  order by w.created_at desc
  limit 100;
end;
$$;
grant execute on function public.get_whispers_v4(text, text, uuid) to anon, authenticated;

drop function if exists public.get_whisper_feed(text, text, integer, integer);
create function public.get_whisper_feed(
  p_search text default '', p_tag text default '', p_limit integer default 10, p_offset integer default 0
)
returns table(
  id uuid, body text, color text, tags text[], is_anonymous boolean,
  author_username text, author_avatar_url text, like_count bigint,
  liked_by_me boolean, reply_count bigint, attached_music jsonb,
  image_path text, created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select w.id, w.body, w.color, w.tags, w.is_anonymous,
    case when w.is_anonymous then null else p.username end,
    case when w.is_anonymous then null else p.avatar_url end,
    likes.total,
    case when auth.uid() is null then false else exists (
      select 1 from public.whisper_likes mine
      where mine.whisper_id = w.id and mine.user_id = auth.uid()
    ) end,
    replies.total, w.attached_music, w.image_path, w.created_at
  from public.whispers w
  left join public.profiles p on p.id = w.user_id
  cross join lateral (
    select count(*)::bigint as total from public.whisper_likes wl where wl.whisper_id = w.id
  ) likes
  cross join lateral (
    select count(*)::bigint as total from public.whispers r where r.parent_id = w.id
  ) replies
  cross join lateral (
    select coalesce(sum(tag_scores.weight), 0)::bigint as total
    from (
      select liked_tags.tag, count(*) as weight
      from public.whispers liked
      join public.whisper_likes viewer_likes on viewer_likes.whisper_id = liked.id
      cross join lateral unnest(liked.tags) as liked_tags(tag)
      where viewer_likes.user_id = auth.uid()
      group by liked_tags.tag
    ) tag_scores
    where tag_scores.tag = any(w.tags)
  ) affinity
  where w.parent_id is null
    and (coalesce(trim(p_search), '') = '' or w.body ilike '%' || trim(p_search) || '%'
      or (not w.is_anonymous and p.username ilike '%' || trim(p_search) || '%'))
    and (coalesce(trim(p_tag), '') = '' or lower(trim(p_tag)) = any(w.tags))
  order by ((1 + likes.total * 2 + replies.total * 3 + affinity.total * 4)::numeric
    / power(extract(epoch from (now() - w.created_at)) / 3600.0 + 2, 1.35)) desc,
    w.created_at desc, w.id desc
  limit greatest(1, least(coalesce(p_limit, 10), 30))
  offset greatest(coalesce(p_offset, 0), 0);
$$;
grant execute on function public.get_whisper_feed(text, text, integer, integer) to anon, authenticated;
