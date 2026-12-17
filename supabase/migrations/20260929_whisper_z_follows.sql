-- One-way follows control which reposts appear in a user's whisper feed.
create table if not exists public.user_follows (
  follower_id uuid not null references auth.users(id) on delete cascade,
  followed_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, followed_id),
  check (follower_id <> followed_id)
);
create index if not exists user_follows_followed_idx on public.user_follows (followed_id, created_at desc);
alter table public.user_follows enable row level security;
revoke all on public.user_follows from anon, authenticated;

create or replace function public.get_follow_status(p_target_id uuid)
returns table(is_following boolean, follower_count bigint, following_count bigint)
language sql stable security definer set search_path = ''
as $$
  select
    exists(select 1 from public.user_follows f where f.follower_id = auth.uid() and f.followed_id = p_target_id),
    (select count(*) from public.user_follows f where f.followed_id = p_target_id),
    (select count(*) from public.user_follows f where f.follower_id = p_target_id);
$$;
revoke all on function public.get_follow_status(uuid) from public, anon;
grant execute on function public.get_follow_status(uuid) to anon, authenticated;

create or replace function public.toggle_follow(p_target_id uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Not authenticated'; end if;
  if p_target_id = me then raise exception 'You cannot follow yourself'; end if;
  if not exists(select 1 from public.profiles p where p.id = p_target_id) then raise exception 'User not found'; end if;
  if exists(select 1 from public.user_follows f where f.follower_id = me and f.followed_id = p_target_id) then
    delete from public.user_follows f where f.follower_id = me and f.followed_id = p_target_id;
    return false;
  end if;
  insert into public.user_follows(follower_id, followed_id) values (me, p_target_id) on conflict do nothing;
  return true;
end;
$$;
revoke all on function public.toggle_follow(uuid) from public, anon;
grant execute on function public.toggle_follow(uuid) to authenticated;

-- Reposts appear to their reposter, original author, and people following the reposter.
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
  repost_count bigint, is_my_repost_entry boolean
)
language sql stable security definer set search_path = ''
as $$
  with feed_items as (
    select w.id as feed_entry_id, w.id as whisper_id, false as is_repost,
      null::uuid as reposter_id, w.created_at as feed_created_at
    from public.whispers w where w.parent_id is null
    union all
    select r.id, r.whisper_id, true, r.user_id, r.created_at
    from public.whisper_reposts r
    join public.whispers original on original.id = r.whisper_id
    where original.parent_id is null
      and (r.user_id = auth.uid() or original.user_id = auth.uid() or exists (
        select 1 from public.user_follows followed
        where followed.follower_id = auth.uid() and followed.followed_id = r.user_id
      ))
  )
  select f.feed_entry_id, w.id, w.user_id, w.body, w.color, w.tags, w.is_anonymous,
    case when w.is_anonymous then null else p.username end,
    case when w.is_anonymous then null else p.avatar_url end,
    likes.total,
    case when auth.uid() is null then false else exists (
      select 1 from public.whisper_likes mine where mine.whisper_id = w.id and mine.user_id = auth.uid()
    ) end,
    replies.total, w.attached_music, w.image_path, f.feed_created_at, f.is_repost,
    case when f.is_repost then reposter.username else null end,
    case when f.is_repost then reposter.avatar_url else null end,
    case when auth.uid() is null then false else exists (
      select 1 from public.whisper_reposts mine where mine.whisper_id = w.id and mine.user_id = auth.uid()
    ) end,
    reposts.total, f.is_repost and f.reposter_id = auth.uid()
  from feed_items f
  join public.whispers w on w.id = f.whisper_id
  left join public.profiles p on p.id = w.user_id
  left join public.profiles reposter on reposter.id = f.reposter_id
  cross join lateral (select count(*)::bigint as total from public.whisper_likes wl where wl.whisper_id = w.id) likes
  cross join lateral (select count(*)::bigint as total from public.whispers r where r.parent_id = w.id) replies
  cross join lateral (select count(*)::bigint as total from public.whisper_reposts r where r.whisper_id = w.id) reposts
  cross join lateral (
    select coalesce(sum(tag_scores.weight), 0)::bigint as total
    from (
      select liked_tags.tag, count(*) as weight
      from public.whispers liked
      join public.whisper_likes viewer_likes on viewer_likes.whisper_id = liked.id
      cross join lateral unnest(liked.tags) as liked_tags(tag)
      where viewer_likes.user_id = auth.uid()
      group by liked_tags.tag
    ) tag_scores where tag_scores.tag = any(w.tags)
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

-- Enforce owner-only deletion even when callers bypass UI checks.
create or replace function public.delete_whisper(p_whisper_id uuid)
returns void language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  if not exists (select 1 from public.whispers where id = p_whisper_id and user_id = auth.uid()) then
    raise exception 'Only the whisper owner can delete this post';
  end if;
  delete from public.whispers where id = p_whisper_id and user_id = auth.uid();
end;
$$;
grant execute on function public.delete_whisper(uuid) to authenticated;
