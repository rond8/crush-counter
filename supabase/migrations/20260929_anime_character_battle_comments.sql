create table if not exists public.anime_character_battle_comments (
  id uuid primary key default extensions.gen_random_uuid(),
  round_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  parent_id uuid references public.anime_character_battle_comments(id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 500),
  vote_character_id bigint not null,
  created_at timestamptz not null default now()
);

create index if not exists anime_character_battle_comments_round_created_idx
  on public.anime_character_battle_comments (round_id, created_at asc);

create table if not exists public.anime_character_battle_comment_likes (
  comment_id uuid not null references public.anime_character_battle_comments(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (comment_id, user_id)
);

alter table public.anime_character_battle_comments enable row level security;
alter table public.anime_character_battle_comment_likes enable row level security;
revoke all on public.anime_character_battle_comments from anon, authenticated;
revoke all on public.anime_character_battle_comment_likes from anon, authenticated;

create or replace function public.get_anime_character_battle_comments(p_round_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id,
    'parent_id', c.parent_id,
    'body', c.body,
    'created_at', c.created_at,
    'username', p.username,
    'display_name', p.display_name,
    'avatar_url', p.avatar_url,
    'vote_character_id', c.vote_character_id,
    'like_count', (select count(*) from public.anime_character_battle_comment_likes l where l.comment_id = c.id),
    'liked_by_me', exists (select 1 from public.anime_character_battle_comment_likes l where l.comment_id = c.id and l.user_id = auth.uid())
  ) order by c.created_at asc), '[]'::jsonb)
  from public.anime_character_battle_comments c
  join public.profiles p on p.id = c.user_id
  join public.anime_character_battle_state s on s.slot = 1 and s.round_id = c.round_id
  where c.round_id = p_round_id;
$$;

create or replace function public.post_anime_character_battle_comment(p_round_id uuid, p_body text, p_parent_id uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  battle public.anime_character_battle_state%rowtype;
  chosen_character bigint;
  new_comment_id uuid;
begin
  if me is null then raise exception 'Sign in to comment'; end if;
  if char_length(trim(coalesce(p_body, ''))) not between 1 and 500 then
    raise exception 'Comments must be between 1 and 500 characters';
  end if;
  select * into battle from public.anime_character_battle_state where slot = 1 for update;
  if battle.slot is null or battle.round_id <> p_round_id or battle.ends_at <= now() then
    raise exception 'This battle has ended';
  end if;
  select v.character_id into chosen_character from public.anime_character_battle_votes v
    where v.round_id = p_round_id and v.user_id = me;
  if chosen_character is null then raise exception 'Vote in this battle before commenting'; end if;
  if p_parent_id is not null and not exists (
    select 1 from public.anime_character_battle_comments c
    where c.id = p_parent_id and c.round_id = p_round_id and c.parent_id is null
  ) then raise exception 'Replies must belong to a comment in this battle'; end if;

  insert into public.anime_character_battle_comments (round_id, user_id, parent_id, body, vote_character_id)
  values (p_round_id, me, p_parent_id, trim(p_body), chosen_character)
  returning id into new_comment_id;
  return new_comment_id;
end;
$$;

create or replace function public.toggle_anime_character_battle_comment_like(p_comment_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  battle public.anime_character_battle_state%rowtype;
begin
  if me is null then raise exception 'Sign in to like comments'; end if;
  select * into battle from public.anime_character_battle_state where slot = 1 for update;
  if battle.slot is null or battle.ends_at <= now() then raise exception 'This battle has ended'; end if;
  if not exists (
    select 1 from public.anime_character_battle_comments c
    where c.id = p_comment_id and c.round_id = battle.round_id
  ) then raise exception 'Comment not found in the active battle'; end if;

  insert into public.anime_character_battle_comment_likes (comment_id, user_id)
  values (p_comment_id, me) on conflict do nothing;
  if found then return true; end if;
  delete from public.anime_character_battle_comment_likes where comment_id = p_comment_id and user_id = me;
  return false;
end;
$$;

revoke all on function public.get_anime_character_battle_comments(uuid) from public;
revoke all on function public.post_anime_character_battle_comment(uuid, text, uuid) from public, anon;
revoke all on function public.toggle_anime_character_battle_comment_like(uuid) from public, anon;
grant execute on function public.get_anime_character_battle_comments(uuid) to anon, authenticated;
grant execute on function public.post_anime_character_battle_comment(uuid, text, uuid) to authenticated;
grant execute on function public.toggle_anime_character_battle_comment_like(uuid) to authenticated;
