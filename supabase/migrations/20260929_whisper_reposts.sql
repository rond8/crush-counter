create table if not exists public.whisper_reposts (
  id uuid primary key default gen_random_uuid(),
  whisper_id uuid not null references public.whispers(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (whisper_id, user_id)
);

create index if not exists whisper_reposts_created_at_idx
  on public.whisper_reposts (created_at desc);

alter table public.whisper_reposts enable row level security;
drop policy if exists "Whisper reposts are publicly readable" on public.whisper_reposts;
create policy "Whisper reposts are publicly readable"
  on public.whisper_reposts for select using (true);
grant select on public.whisper_reposts to anon, authenticated;
revoke insert, update, delete on public.whisper_reposts from anon, authenticated;

create or replace function public.toggle_whisper_repost(p_whisper_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  target_parent uuid;
begin
  if me is null then raise exception 'Not authenticated'; end if;
  select parent_id into target_parent from public.whispers where id = p_whisper_id;
  if not found then raise exception 'Whisper not found'; end if;
  if target_parent is not null then raise exception 'Replies cannot be reposted'; end if;

  if exists (
    select 1 from public.whisper_reposts
    where whisper_id = p_whisper_id and user_id = me
  ) then
    delete from public.whisper_reposts
    where whisper_id = p_whisper_id and user_id = me;
    return false;
  end if;

  insert into public.whisper_reposts (whisper_id, user_id)
  values (p_whisper_id, me)
  on conflict (whisper_id, user_id) do nothing;
  return true;
end;
$$;
revoke all on function public.toggle_whisper_repost(uuid) from public, anon;

create or replace function public.delete_whisper_repost(p_repost_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  delete from public.whisper_reposts
  where id = p_repost_id and user_id = auth.uid();
end;
$$;
revoke all on function public.delete_whisper_repost(uuid) from public, anon;

drop function if exists public.get_whisper_feed(text, text, integer, integer);
create function public.get_whisper_feed(
  p_search text default '', p_tag text default '', p_limit integer default 10, p_offset integer default 0
)
returns table(
  feed_entry_id uuid, id uuid, author_id uuid, body text, color text, tags text[], is_anonymous boolean,
  author_username text, author_avatar_url text, like_count bigint,
  liked_by_me boolean, reply_count bigint, attached_music jsonb,
  image_path text, created_at timestamptz, is_repost boolean,
  reposted_by_username text, reposted_by_avatar_url text, reposted_by_me boolean,
  repost_count bigint
)
language sql stable security definer set search_path = ''
as $$
  with feed_items as (
    select w.id as feed_entry_id, w.id as whisper_id, false as is_repost,
      null::uuid as reposter_id, w.created_at as feed_created_at
    from public.whispers w where w.parent_id is null
    union all
    select r.id as feed_entry_id, r.whisper_id, true as is_repost,
      r.user_id as reposter_id, r.created_at as feed_created_at
    from public.whisper_reposts r
    join public.whispers original on original.id = r.whisper_id
    where original.parent_id is null
  )
  select f.feed_entry_id, w.id, w.user_id, w.body, w.color, w.tags, w.is_anonymous,
    case when w.is_anonymous then null else p.username end,
    case when w.is_anonymous then null else p.avatar_url end,
    likes.total,
    case when auth.uid() is null then false else exists (
      select 1 from public.whisper_likes mine
      where mine.whisper_id = w.id and mine.user_id = auth.uid()
    ) end,
    replies.total, w.attached_music, w.image_path, f.feed_created_at, f.is_repost,
    case when f.is_repost then reposter.username else null end,
    case when f.is_repost then reposter.avatar_url else null end,
    case when auth.uid() is null then false else exists (
      select 1 from public.whisper_reposts mine
      where mine.whisper_id = w.id and mine.user_id = auth.uid()
    ) end,
    reposts.total
  from feed_items f
  join public.whispers w on w.id = f.whisper_id
  left join public.profiles p on p.id = w.user_id
  left join public.profiles reposter on reposter.id = f.reposter_id
  cross join lateral (
    select count(*)::bigint as total
    from public.whisper_likes wl where wl.whisper_id = w.id
  ) likes
  cross join lateral (
    select count(*)::bigint as total
    from public.whispers r where r.parent_id = w.id
  ) replies
  cross join lateral (
    select count(*)::bigint as total
    from public.whisper_reposts r where r.whisper_id = w.id
  ) reposts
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
  order by ((1 + likes.total * 2 + replies.total * 3 + reposts.total * 2 + affinity.total * 4)::numeric
    / power(extract(epoch from (now() - f.feed_created_at)) / 3600.0 + 2, 1.35)) desc,
    f.feed_created_at desc, f.feed_entry_id desc
  limit greatest(1, least(coalesce(p_limit, 10), 30))
  offset greatest(coalesce(p_offset, 0), 0);
$$;

grant execute on function public.get_whisper_feed(text, text, integer, integer) to anon, authenticated;
grant execute on function public.toggle_whisper_repost(uuid) to authenticated;
grant execute on function public.delete_whisper_repost(uuid) to authenticated;
