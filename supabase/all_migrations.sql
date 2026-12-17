-- Consolidated Supabase migrations
-- Generated from supabase/migrations/*.sql in filename order.
-- Apply this after the baseline schema from supabase/schema.sql.
-- Original timestamped migration files are retained for Supabase migration tracking.


-- =========================================================
-- Source: 20260928_whisper_photos.sql
-- =========================================================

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

-- =========================================================
-- Source: 20260928_whisper_ranked_feed.sql
-- =========================================================

drop function if exists public.get_whisper_feed(text, text, integer, integer);
create function public.get_whisper_feed(
  p_search text default '',
  p_tag text default '',
  p_limit integer default 10,
  p_offset integer default 0
)
returns table(
  id uuid,
  body text,
  color text,
  tags text[],
  is_anonymous boolean,
  author_username text,
  author_avatar_url text,
  like_count bigint,
  liked_by_me boolean,
  reply_count bigint,
  attached_music jsonb,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    w.id,
    w.body,
    w.color,
    w.tags,
    w.is_anonymous,
    case when w.is_anonymous then null else p.username end,
    case when w.is_anonymous then null else p.avatar_url end,
    likes.total,
    case when auth.uid() is null then false else exists (
      select 1 from public.whisper_likes mine
      where mine.whisper_id = w.id and mine.user_id = auth.uid()
    ) end,
    replies.total,
    w.attached_music,
    w.created_at
  from public.whispers w
  left join public.profiles p on p.id = w.user_id
  cross join lateral (
    select count(*)::bigint as total
    from public.whisper_likes wl
    where wl.whisper_id = w.id
  ) likes
  cross join lateral (
    select count(*)::bigint as total
    from public.whispers r
    where r.parent_id = w.id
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
    and (
      coalesce(trim(p_search), '') = ''
      or w.body ilike '%' || trim(p_search) || '%'
      or (not w.is_anonymous and p.username ilike '%' || trim(p_search) || '%')
    )
    and (coalesce(trim(p_tag), '') = '' or lower(trim(p_tag)) = any(w.tags))
  order by
    (
      (1 + likes.total * 2 + replies.total * 3 + affinity.total * 4)::numeric
      / power(extract(epoch from (now() - w.created_at)) / 3600.0 + 2, 1.35)
    ) desc,
    w.created_at desc,
    w.id desc
  limit greatest(1, least(coalesce(p_limit, 10), 30))
  offset greatest(coalesce(p_offset, 0), 0);
$$;

grant execute on function public.get_whisper_feed(text, text, integer, integer)
  to anon, authenticated;

-- =========================================================
-- Source: 20260928_whisper_stats.sql
-- =========================================================

-- Timestamp new likes so daily rankings don't treat old likes as today's.
alter table public.whisper_likes add column if not exists created_at timestamptz;
create index if not exists whisper_likes_created_at_idx on public.whisper_likes (created_at desc);

create or replace function public.like_whisper(p_whisper_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'Not authenticated'; end if;
  if exists (select 1 from public.whisper_likes where whisper_id = p_whisper_id and user_id = me) then
    delete from public.whisper_likes where whisper_id = p_whisper_id and user_id = me;
    return false;
  else
    insert into public.whisper_likes (whisper_id, user_id, created_at)
    values (p_whisper_id, me, now());
    return true;
  end if;
end;
$$;

create table if not exists public.whisper_search_stats (
  term text not null,
  searched_on date not null,
  search_count bigint not null default 0,
  primary key (term, searched_on)
);
create index if not exists whisper_search_stats_date_idx
  on public.whisper_search_stats (searched_on desc);
alter table public.whisper_search_stats enable row level security;
revoke all on public.whisper_search_stats from anon, authenticated;

create or replace function public.record_whisper_search(p_query text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  search_word text;
begin
  if auth.uid() is null or p_query is null or char_length(trim(p_query)) < 2 then return; end if;

  for search_word in
    select distinct token
    from regexp_split_to_table(left(lower(trim(p_query)), 120), '[^[:alnum:]]+') as words(token)
    where char_length(token) between 3 and 32
      and token not in ('about', 'after', 'again', 'also', 'and', 'are', 'but', 'for', 'from', 'how', 'into', 'its', 'not', 'our', 'that', 'the', 'their', 'then', 'there', 'these', 'they', 'this', 'those', 'too', 'was', 'what', 'when', 'where', 'which', 'who', 'with', 'you', 'your')
  loop
    insert into public.whisper_search_stats (term, searched_on, search_count)
    values (search_word, (now() at time zone 'UTC')::date, 1)
    on conflict (term, searched_on) do update
      set search_count = public.whisper_search_stats.search_count + 1;
  end loop;

  delete from public.whisper_search_stats
  where searched_on < (now() at time zone 'UTC')::date - 90;
end;
$$;
revoke all on function public.record_whisper_search(text) from public, anon;
grant execute on function public.record_whisper_search(text) to authenticated;

create or replace function public.get_whisper_stats()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'sounds', coalesce((
      select jsonb_agg(to_jsonb(sound_rows) order by sound_rows.usage_count desc, sound_rows.title asc)
      from (
        select min(w.attached_music->>'title') as title,
          min(w.attached_music->>'artist') as artist,
          count(*)::bigint as usage_count
        from public.whispers w
        where coalesce(trim(w.attached_music->>'title'), '') <> ''
        group by lower(trim(w.attached_music->>'title')), lower(trim(coalesce(w.attached_music->>'artist', '')))
        order by usage_count desc, lower(min(w.attached_music->>'title'))
        limit 10
      ) sound_rows
    ), '[]'::jsonb),
    'search_terms', coalesce((
      select jsonb_agg(to_jsonb(term_rows) order by term_rows.search_count desc, term_rows.term asc)
      from (
        select term, sum(search_count)::bigint as search_count
        from public.whisper_search_stats
        where searched_on >= (now() at time zone 'UTC')::date - 29
        group by term
        order by search_count desc, term asc
        limit 10
      ) term_rows
    ), '[]'::jsonb),
    'top_posts', coalesce((
      select jsonb_agg(to_jsonb(post_rows) order by post_rows.daily_likes desc, post_rows.created_at desc)
      from (
        select w.id, w.body, w.is_anonymous,
          case when w.is_anonymous then null else p.username end as author_username,
          count(*)::bigint as daily_likes,
          w.created_at
        from public.whispers w
        join public.whisper_likes wl on wl.whisper_id = w.id
        left join public.profiles p on p.id = w.user_id
        where w.parent_id is null
          and wl.created_at >= (date_trunc('day', now() at time zone 'UTC') at time zone 'UTC')
          and wl.created_at < ((date_trunc('day', now() at time zone 'UTC') + interval '1 day') at time zone 'UTC')
        group by w.id, p.username
        order by daily_likes desc, w.created_at desc
        limit 5
      ) post_rows
    ), '[]'::jsonb)
  );
$$;
revoke all on function public.get_whisper_stats() from public, anon;
grant execute on function public.get_whisper_stats() to authenticated;

select cron.schedule(
  'cleanup-whisper-search-stats-daily',
  '0 4 * * *',
  $$delete from public.whisper_search_stats where searched_on < (now() at time zone 'UTC')::date - 90;$$
);

-- =========================================================
-- Source: 20260928_wishlist_game_recipient_details.sql
-- =========================================================

alter table public.wishlists
  add column if not exists mlbb_user_id text,
  add column if not exists mlbb_zone_id text,
  add column if not exists recipient_id text,
  add column if not exists recipient_server text;

update public.wishlists
set recipient_id = mlbb_user_id,
    recipient_server = mlbb_zone_id
where game_name = 'Mobile Legends'
  and recipient_id is null;

-- =========================================================
-- Source: 20260928_wishlist_gift_delivery.sql
-- =========================================================

alter table public.wishlists
  add column if not exists has_gift_delivery boolean not null default false;

create table if not exists public.wishlist_delivery_details (
  wishlist_id uuid primary key references public.wishlists(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  recipient_name text not null,
  recipient_phone text not null,
  delivery_address text not null,
  created_at timestamptz not null default now()
);

alter table public.wishlist_delivery_details enable row level security;

drop policy if exists "Wish owners can read gift delivery details" on public.wishlist_delivery_details;
create policy "Wish owners can read gift delivery details"
  on public.wishlist_delivery_details for select
  to authenticated
  using (owner_id = auth.uid());

drop policy if exists "Wish owners can save gift delivery details" on public.wishlist_delivery_details;
create policy "Wish owners can save gift delivery details"
  on public.wishlist_delivery_details for insert
  to authenticated
  with check (
    owner_id = auth.uid()
    and exists (
      select 1 from public.wishlists w
      where w.id = wishlist_id
        and w.poster_id = auth.uid()::text
        and w.type = 'shopee'
        and w.has_gift_delivery = true
    )
  );

drop policy if exists "Wish owners can update gift delivery details" on public.wishlist_delivery_details;
create policy "Wish owners can update gift delivery details"
  on public.wishlist_delivery_details for update
  to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists "Wish owners can delete gift delivery details" on public.wishlist_delivery_details;
create policy "Wish owners can delete gift delivery details"
  on public.wishlist_delivery_details for delete
  to authenticated
  using (owner_id = auth.uid());

revoke all on public.wishlist_delivery_details from anon, authenticated;
grant select, insert, update, delete on public.wishlist_delivery_details to authenticated;

create or replace function public.get_wishlist_delivery_details(p_wishlist_id uuid)
returns table(recipient_name text, recipient_phone text, delivery_address text)
language sql
stable
security definer
set search_path = ''
as $$
  select d.recipient_name, d.recipient_phone, d.delivery_address
  from public.wishlist_delivery_details d
  join public.wishlists w on w.id = d.wishlist_id
  where d.wishlist_id = p_wishlist_id
    and auth.uid() is not null
    and w.type = 'shopee'
    and w.status = 'active'
    and w.has_gift_delivery = true;
$$;

revoke all on function public.get_wishlist_delivery_details(uuid) from public, anon;
grant execute on function public.get_wishlist_delivery_details(uuid) to authenticated;

-- =========================================================
-- Source: 20260928_wishlist_mlbb_recipient_ids.sql
-- =========================================================

alter table public.wishlists
  add column if not exists mlbb_user_id text,
  add column if not exists mlbb_zone_id text;

-- =========================================================
-- Source: 20260928_wishlist_owner_delete.sql
-- =========================================================

grant delete on public.wishlists to authenticated;

drop policy if exists "Wish owners can delete wishlists" on public.wishlists;
create policy "Wish owners can delete wishlists"
  on public.wishlists for delete
  to authenticated
  using (poster_id = auth.uid()::text);

-- =========================================================
-- Source: 20260929_anime_character_battle.sql
-- =========================================================

create table if not exists public.anime_character_battle_state (
  slot smallint primary key check (slot = 1),
  round_id uuid not null,
  characters jsonb not null check (jsonb_typeof(characters) = 'array' and jsonb_array_length(characters) = 2),
  ends_at timestamptz not null,
  last_result jsonb
);

create table if not exists public.anime_character_battle_votes (
  round_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  character_id bigint not null,
  created_at timestamptz not null default now(),
  primary key (round_id, user_id)
);

create index if not exists anime_character_battle_votes_round_idx
  on public.anime_character_battle_votes (round_id, character_id);

alter table public.anime_character_battle_state enable row level security;
alter table public.anime_character_battle_votes enable row level security;
revoke all on public.anime_character_battle_state from anon, authenticated;
revoke all on public.anime_character_battle_votes from anon, authenticated;

create or replace function public.get_anime_character_battle(p_candidates jsonb default '[]'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  battle public.anime_character_battle_state%rowtype;
  new_characters jsonb;
  new_round_id uuid;
  previous_result jsonb;
  vote_counts jsonb;
  my_vote bigint;
  first_id bigint;
  second_id bigint;
  first_votes bigint;
  second_votes bigint;
begin
  perform pg_advisory_xact_lock(hashtextextended('anime-character-battle', 0));
  select * into battle from public.anime_character_battle_state where slot = 1 for update;

  if battle.slot is null or battle.ends_at <= now() then
    if jsonb_typeof(p_candidates) is distinct from 'array' then
      raise exception 'A valid pair of characters from different anime is required to start a battle';
    end if;
    if jsonb_array_length(p_candidates) <> 2 or octet_length(p_candidates::text) > 5000
      or coalesce((p_candidates->0->>'id')::bigint, 0) <= 0
      or coalesce((p_candidates->1->>'id')::bigint, 0) <= 0
      or p_candidates->0->>'id' = p_candidates->1->>'id'
      or nullif(trim(p_candidates->0->>'showId'), '') is null
      or nullif(trim(p_candidates->1->>'showId'), '') is null
      or p_candidates->0->>'showId' = p_candidates->1->>'showId'
      or nullif(trim(p_candidates->0->>'name'), '') is null
      or nullif(trim(p_candidates->1->>'name'), '') is null
      or nullif(trim(p_candidates->0->>'show'), '') is null
      or nullif(trim(p_candidates->1->>'show'), '') is null
      or coalesce(p_candidates->0->>'image', '') not like 'https://%'
      or coalesce(p_candidates->1->>'image', '') not like 'https://%'
    then
      raise exception 'A valid pair of characters from different anime is required to start a battle';
    end if;

    previous_result := battle.last_result;
    if battle.slot is not null then
      first_id := (battle.characters->0->>'id')::bigint;
      second_id := (battle.characters->1->>'id')::bigint;
      select count(*) into first_votes from public.anime_character_battle_votes
        where round_id = battle.round_id and character_id = first_id;
      select count(*) into second_votes from public.anime_character_battle_votes
        where round_id = battle.round_id and character_id = second_id;
      if first_votes = second_votes then
        previous_result := jsonb_build_object('tie', true, 'first', battle.characters->0, 'second', battle.characters->1,
          'first_votes', first_votes, 'second_votes', second_votes);
      elsif first_votes > second_votes then
        previous_result := jsonb_build_object('tie', false, 'winner', battle.characters->0, 'votes', first_votes);
      else
        previous_result := jsonb_build_object('tie', false, 'winner', battle.characters->1, 'votes', second_votes);
      end if;
    end if;

    new_round_id := extensions.gen_random_uuid();
    insert into public.anime_character_battle_state (slot, round_id, characters, ends_at, last_result)
    values (1, new_round_id, p_candidates, now() + interval '24 hours', previous_result)
    on conflict (slot) do update set round_id = excluded.round_id, characters = excluded.characters,
      ends_at = excluded.ends_at, last_result = excluded.last_result
    returning * into battle;
  end if;

  select coalesce(jsonb_object_agg(counts.character_id::text, counts.total), '{}'::jsonb)
    into vote_counts
    from (select character_id, count(*)::bigint as total
      from public.anime_character_battle_votes where round_id = battle.round_id group by character_id) counts;
  select v.character_id into my_vote from public.anime_character_battle_votes v
    where v.round_id = battle.round_id and v.user_id = auth.uid();

  return jsonb_build_object('round_id', battle.round_id, 'characters', battle.characters,
    'ends_at', battle.ends_at, 'votes', vote_counts, 'my_vote', my_vote, 'last_result', battle.last_result);
end;
$$;

create or replace function public.vote_anime_character_battle(p_character_id bigint)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  battle public.anime_character_battle_state%rowtype;
begin
  if auth.uid() is null then raise exception 'Sign in to vote in Character Battle'; end if;
  select * into battle from public.anime_character_battle_state where slot = 1 for update;
  if battle.slot is null or battle.ends_at <= now() then raise exception 'This battle has ended. Refresh to see the next matchup.'; end if;
  if not exists (select 1 from jsonb_array_elements(battle.characters) c where (c->>'id')::bigint = p_character_id) then
    raise exception 'That character is not in the current battle';
  end if;
  insert into public.anime_character_battle_votes (round_id, user_id, character_id)
    values (battle.round_id, auth.uid(), p_character_id)
    on conflict (round_id, user_id) do nothing;
  if not found then raise exception 'You have already voted in this battle'; end if;
  return true;
end;
$$;

revoke all on function public.get_anime_character_battle(jsonb) from public;
revoke all on function public.vote_anime_character_battle(bigint) from public, anon;
grant execute on function public.get_anime_character_battle(jsonb) to anon, authenticated;
grant execute on function public.vote_anime_character_battle(bigint) to authenticated;

-- =========================================================
-- Source: 20260929_anime_character_battle_comment_expiry.sql
-- =========================================================

-- Remove discussion content as soon as a battle rolls over, and clean up
-- expired rounds even if nobody visits the Anime page to start the next one.
create or replace function public.delete_previous_anime_character_battle_comments()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.round_id is distinct from new.round_id then
    delete from public.anime_character_battle_comments where round_id = old.round_id;
  end if;
  return new;
end;
$$;

revoke all on function public.delete_previous_anime_character_battle_comments() from public, anon, authenticated;

drop trigger if exists anime_character_battle_clear_previous_comments
  on public.anime_character_battle_state;
create trigger anime_character_battle_clear_previous_comments
after update of round_id on public.anime_character_battle_state
for each row
when (old.round_id is distinct from new.round_id)
execute function public.delete_previous_anime_character_battle_comments();

create or replace function public.cleanup_expired_anime_character_battle_comments()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  removed_count bigint;
begin
  delete from public.anime_character_battle_comments c
  where c.round_id <> coalesce(
    (select s.round_id from public.anime_character_battle_state s where s.slot = 1 and s.ends_at > now()),
    '00000000-0000-0000-0000-000000000000'::uuid
  );
  get diagnostics removed_count = row_count;
  return removed_count;
end;
$$;

revoke all on function public.cleanup_expired_anime_character_battle_comments() from public, anon, authenticated;

do $schedule$
declare
  existing_job_id bigint;
begin
  select jobid into existing_job_id
  from cron.job
  where jobname = 'cleanup-anime-character-battle-comments';

  if existing_job_id is not null then
    perform cron.unschedule(existing_job_id);
  end if;

  perform cron.schedule(
    'cleanup-anime-character-battle-comments',
    '* * * * *',
    $command$select public.cleanup_expired_anime_character_battle_comments();$command$
  );
end;
$schedule$;

-- =========================================================
-- Source: 20260929_anime_character_battle_comments.sql
-- =========================================================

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

-- =========================================================
-- Source: 20260929_suggested_products.sql
-- =========================================================

create table if not exists public.suggested_products (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(trim(title)) between 1 and 120),
  description text check (description is null or char_length(description) <= 240),
  image_url text,
  affiliate_url text not null check (affiliate_url ~ '^https://'),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint suggested_products_image_https check (image_url is null or image_url ~ '^https://')
);

create index if not exists suggested_products_created_at_idx
  on public.suggested_products (created_at desc);

alter table public.suggested_products enable row level security;

drop policy if exists "Suggested products are publicly readable" on public.suggested_products;
create policy "Suggested products are publicly readable"
  on public.suggested_products for select
  using (true);

drop policy if exists "Admins can add suggested products" on public.suggested_products;
create policy "Admins can add suggested products"
  on public.suggested_products for insert to authenticated
  with check (
    created_by = auth.uid()
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin = true)
  );

drop policy if exists "Admins can remove suggested products" on public.suggested_products;
create policy "Admins can remove suggested products"
  on public.suggested_products for delete to authenticated
  using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin = true));

grant select on public.suggested_products to anon, authenticated;
grant insert, delete on public.suggested_products to authenticated;

-- =========================================================
-- Source: 20260929_whisper_reposts.sql
-- =========================================================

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

-- =========================================================
-- Source: 20260929_whisper_reposts_stats.sql
-- =========================================================

create or replace function public.get_whisper_stats()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'repost_aware', true,
    'sounds', coalesce((
      select jsonb_agg(to_jsonb(sound_rows) order by sound_rows.usage_count desc, sound_rows.title asc)
      from (
        select min(w.attached_music->>'title') as title,
          min(w.attached_music->>'artist') as artist,
          sum(activity.repost_weight)::bigint as usage_count
        from public.whispers w
        cross join lateral (
          select 1::bigint + count(*)::bigint as repost_weight
          from public.whisper_reposts r where r.whisper_id = w.id
        ) activity
        where coalesce(trim(w.attached_music->>'title'), '') <> ''
        group by lower(trim(w.attached_music->>'title')), lower(trim(coalesce(w.attached_music->>'artist', '')))
        order by usage_count desc, lower(min(w.attached_music->>'title'))
        limit 10
      ) sound_rows
    ), '[]'::jsonb),
    'search_terms', coalesce((
      select jsonb_agg(to_jsonb(term_rows) order by term_rows.search_count desc, term_rows.term asc)
      from (
        select term, sum(search_count)::bigint as search_count
        from public.whisper_search_stats
        where searched_on >= (now() at time zone 'UTC')::date - 29
        group by term
        order by search_count desc, term asc
        limit 10
      ) term_rows
    ), '[]'::jsonb),
    'top_hashtags', coalesce((
      select jsonb_agg(to_jsonb(tag_rows) order by tag_rows.usage_count desc, tag_rows.tag asc)
      from (
        select lower(trim(activity.tag_value)) as tag, count(*)::bigint as usage_count
        from (
          select tags.tag_value, w.created_at as activity_at
          from public.whispers w, lateral unnest(w.tags) as tags(tag_value)
          union all
          select tags.tag_value, r.created_at as activity_at
          from public.whisper_reposts r
          join public.whispers w on w.id = r.whisper_id
          cross join lateral unnest(w.tags) as tags(tag_value)
        ) activity
        where coalesce(trim(activity.tag_value), '') <> ''
          and (activity.activity_at >= now() - interval '24 hours' or (
            not exists (select 1 from public.whispers recent where recent.created_at >= now() - interval '24 hours')
            and not exists (select 1 from public.whisper_reposts recent where recent.created_at >= now() - interval '24 hours')
          ))
        group by lower(trim(activity.tag_value))
        order by usage_count desc, tag asc
        limit 10
      ) tag_rows
    ), '[]'::jsonb),
    'top_reposts', coalesce((
      select jsonb_agg(to_jsonb(repost_rows) order by repost_rows.repost_count desc, repost_rows.latest_repost_at desc)
      from (
        select w.id, w.body, w.is_anonymous,
          case when w.is_anonymous then null else p.username end as author_username,
          count(r.id)::bigint as repost_count,
          max(r.created_at) as latest_repost_at
        from public.whisper_reposts r
        join public.whispers w on w.id = r.whisper_id
        left join public.profiles p on p.id = w.user_id
        where w.parent_id is null
        group by w.id, p.username
        order by repost_count desc, latest_repost_at desc
        limit 10
      ) repost_rows
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.get_whisper_stats() from public, anon;
grant execute on function public.get_whisper_stats() to anon, authenticated;

-- =========================================================
-- Source: 20260929_whisper_z_follows.sql
-- =========================================================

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

-- =========================================================
-- Source: 20260930_track_search_phrases.sql
-- =========================================================

-- Count each submitted search query as one entry in the community trends.
create or replace function public.record_whisper_search(p_query text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  search_phrase text;
begin
  if auth.uid() is null or p_query is null or char_length(trim(p_query)) < 2 then return; end if;

  search_phrase := left(
    trim(regexp_replace(
      regexp_replace(lower(trim(p_query)), '[^[:alnum:]_]+', ' ', 'g'),
      '[[:space:]]+', ' ', 'g'
    )),
    120
  );
  if char_length(search_phrase) < 2 then return; end if;

  insert into public.whisper_search_stats (term, searched_on, search_count)
  values (search_phrase, (now() at time zone 'UTC')::date, 1)
  on conflict (term, searched_on) do update
    set search_count = public.whisper_search_stats.search_count + 1;

  delete from public.whisper_search_stats
  where searched_on < (now() at time zone 'UTC')::date - 90;
end;
$$;
revoke all on function public.record_whisper_search(text) from public, anon;
grant execute on function public.record_whisper_search(text) to authenticated;

-- Include one-word and multiword searches in the trends.
create or replace function public.get_whisper_stats()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'repost_aware', true,
    'sounds', coalesce((
      select jsonb_agg(to_jsonb(sound_rows) order by sound_rows.usage_count desc, sound_rows.title asc)
      from (
        select min(w.attached_music->>'title') as title,
          min(w.attached_music->>'artist') as artist,
          sum(activity.repost_weight)::bigint as usage_count
        from public.whispers w
        cross join lateral (
          select 1::bigint + count(*)::bigint as repost_weight
          from public.whisper_reposts r where r.whisper_id = w.id
        ) activity
        where coalesce(trim(w.attached_music->>'title'), '') <> ''
        group by lower(trim(w.attached_music->>'title')), lower(trim(coalesce(w.attached_music->>'artist', '')))
        order by usage_count desc, lower(min(w.attached_music->>'title'))
        limit 10
      ) sound_rows
    ), '[]'::jsonb),
    'search_terms', coalesce((
      select jsonb_agg(to_jsonb(term_rows) order by term_rows.search_count desc, term_rows.term asc)
      from (
        select term, sum(search_count)::bigint as search_count
        from public.whisper_search_stats
        where searched_on >= (now() at time zone 'UTC')::date - 29
        group by term
        order by search_count desc, term asc
        limit 10
      ) term_rows
    ), '[]'::jsonb),
    'top_hashtags', coalesce((
      select jsonb_agg(to_jsonb(tag_rows) order by tag_rows.usage_count desc, tag_rows.tag asc)
      from (
        select lower(trim(activity.tag_value)) as tag, count(*)::bigint as usage_count
        from (
          select tags.tag_value, w.created_at as activity_at
          from public.whispers w, lateral unnest(w.tags) as tags(tag_value)
          union all
          select tags.tag_value, r.created_at as activity_at
          from public.whisper_reposts r
          join public.whispers w on w.id = r.whisper_id
          cross join lateral unnest(w.tags) as tags(tag_value)
        ) activity
        where coalesce(trim(activity.tag_value), '') <> ''
          and (activity.activity_at >= now() - interval '24 hours' or (
            not exists (select 1 from public.whispers recent where recent.created_at >= now() - interval '24 hours')
            and not exists (select 1 from public.whisper_reposts recent where recent.created_at >= now() - interval '24 hours')
          ))
        group by lower(trim(activity.tag_value))
        order by usage_count desc, tag asc
        limit 10
      ) tag_rows
    ), '[]'::jsonb),
    'top_reposts', coalesce((
      select jsonb_agg(to_jsonb(repost_rows) order by repost_rows.repost_count desc, repost_rows.latest_repost_at desc)
      from (
        select w.id, w.body, w.is_anonymous,
          case when w.is_anonymous then null else p.username end as author_username,
          count(r.id)::bigint as repost_count,
          max(r.created_at) as latest_repost_at
        from public.whisper_reposts r
        join public.whispers w on w.id = r.whisper_id
        left join public.profiles p on p.id = w.user_id
        where w.parent_id is null
        group by w.id, p.username
        order by repost_count desc, latest_repost_at desc
        limit 10
      ) repost_rows
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.get_whisper_stats() from public, anon;
grant execute on function public.get_whisper_stats() to authenticated;

-- =========================================================
-- Source: 20260930_word_based_whisper_search.sql
-- =========================================================

-- Match each word in a search query so multiword searches can find posts
-- that contain only part of the query. Results remain ordered by the feed's
-- existing recency or ranking rules.

create or replace function public.get_whispers_v4(
  p_search text default '', p_tag text default '', p_parent_id uuid default null
)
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
    and (
      coalesce(trim(p_search), '') = ''
      or exists (
        select 1
        from unnest(regexp_split_to_array(lower(trim(p_search)), '[^[:alnum:]_]+')) as tokens(term)
        where char_length(term) >= 2
          and (
            w.body ilike '%' || term || '%'
            or (not w.is_anonymous and p.username ilike '%' || term || '%')
          )
      )
    )
    and (coalesce(trim(p_tag), '') = '' or lower(trim(p_tag)) = any(w.tags))
  order by w.created_at desc
  limit 100;
end;
$$;

grant execute on function public.get_whispers_v4(text, text, uuid) to anon, authenticated;

create or replace function public.get_whisper_feed(
  p_search text default '', p_tag text default '', p_limit integer default 10, p_offset integer default 0
)
returns table(
  id uuid, body text, color text, tags text[], is_anonymous boolean,
  author_username text, author_avatar_url text, like_count bigint,
  liked_by_me boolean, reply_count bigint, attached_music jsonb,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    w.id,
    w.body,
    w.color,
    w.tags,
    w.is_anonymous,
    case when w.is_anonymous then null else p.username end,
    case when w.is_anonymous then null else p.avatar_url end,
    likes.total,
    case when auth.uid() is null then false else exists (
      select 1 from public.whisper_likes mine
      where mine.whisper_id = w.id and mine.user_id = auth.uid()
    ) end,
    replies.total,
    w.attached_music,
    w.created_at
  from public.whispers w
  left join public.profiles p on p.id = w.user_id
  cross join lateral (
    select count(*)::bigint as total
    from public.whisper_likes wl where wl.whisper_id = w.id
  ) likes
  cross join lateral (
    select count(*)::bigint as total
    from public.whispers r where r.parent_id = w.id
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
    and (
      coalesce(trim(p_search), '') = ''
      or exists (
        select 1
        from unnest(regexp_split_to_array(lower(trim(p_search)), '[^[:alnum:]_]+')) as tokens(term)
        where char_length(term) >= 2
          and (
            w.body ilike '%' || term || '%'
            or (not w.is_anonymous and p.username ilike '%' || term || '%')
          )
      )
    )
    and (coalesce(trim(p_tag), '') = '' or lower(trim(p_tag)) = any(w.tags))
  order by
    (
      (1 + likes.total * 2 + replies.total * 3 + affinity.total * 4)::numeric
      / power(extract(epoch from (now() - w.created_at)) / 3600.0 + 2, 1.35)
    ) desc,
    w.created_at desc,
    w.id desc
  limit greatest(1, least(coalesce(p_limit, 10), 30))
  offset greatest(coalesce(p_offset, 0), 0);
$$;

grant execute on function public.get_whisper_feed(text, text, integer, integer)
  to anon, authenticated;

-- =========================================================
-- Source: 20261001_search_submit_tracking.sql
-- =========================================================

-- Reapply search query counting changes for projects that already ran earlier search migrations.
-- Count each submitted search query as one entry in the community trends.
create or replace function public.record_whisper_search(p_query text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  search_phrase text;
begin
  if auth.uid() is null or p_query is null or char_length(trim(p_query)) < 2 then return; end if;

  search_phrase := left(
    trim(regexp_replace(
      regexp_replace(lower(trim(p_query)), '[^[:alnum:]_]+', ' ', 'g'),
      '[[:space:]]+', ' ', 'g'
    )),
    120
  );
  if char_length(search_phrase) < 2 then return; end if;

  insert into public.whisper_search_stats (term, searched_on, search_count)
  values (search_phrase, (now() at time zone 'UTC')::date, 1)
  on conflict (term, searched_on) do update
    set search_count = public.whisper_search_stats.search_count + 1;

  delete from public.whisper_search_stats
  where searched_on < (now() at time zone 'UTC')::date - 90;
end;
$$;
revoke all on function public.record_whisper_search(text) from public, anon;
grant execute on function public.record_whisper_search(text) to authenticated;

-- Include one-word and multiword searches in the trends.
create or replace function public.get_whisper_stats()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'repost_aware', true,
    'sounds', coalesce((
      select jsonb_agg(to_jsonb(sound_rows) order by sound_rows.usage_count desc, sound_rows.title asc)
      from (
        select min(w.attached_music->>'title') as title,
          min(w.attached_music->>'artist') as artist,
          sum(activity.repost_weight)::bigint as usage_count
        from public.whispers w
        cross join lateral (
          select 1::bigint + count(*)::bigint as repost_weight
          from public.whisper_reposts r where r.whisper_id = w.id
        ) activity
        where coalesce(trim(w.attached_music->>'title'), '') <> ''
        group by lower(trim(w.attached_music->>'title')), lower(trim(coalesce(w.attached_music->>'artist', '')))
        order by usage_count desc, lower(min(w.attached_music->>'title'))
        limit 10
      ) sound_rows
    ), '[]'::jsonb),
    'search_terms', coalesce((
      select jsonb_agg(to_jsonb(term_rows) order by term_rows.search_count desc, term_rows.term asc)
      from (
        select term, sum(search_count)::bigint as search_count
        from public.whisper_search_stats
        where searched_on >= (now() at time zone 'UTC')::date - 29
        group by term
        order by search_count desc, term asc
        limit 10
      ) term_rows
    ), '[]'::jsonb),
    'top_hashtags', coalesce((
      select jsonb_agg(to_jsonb(tag_rows) order by tag_rows.usage_count desc, tag_rows.tag asc)
      from (
        select lower(trim(activity.tag_value)) as tag, count(*)::bigint as usage_count
        from (
          select tags.tag_value, w.created_at as activity_at
          from public.whispers w, lateral unnest(w.tags) as tags(tag_value)
          union all
          select tags.tag_value, r.created_at as activity_at
          from public.whisper_reposts r
          join public.whispers w on w.id = r.whisper_id
          cross join lateral unnest(w.tags) as tags(tag_value)
        ) activity
        where coalesce(trim(activity.tag_value), '') <> ''
          and (activity.activity_at >= now() - interval '24 hours' or (
            not exists (select 1 from public.whispers recent where recent.created_at >= now() - interval '24 hours')
            and not exists (select 1 from public.whisper_reposts recent where recent.created_at >= now() - interval '24 hours')
          ))
        group by lower(trim(activity.tag_value))
        order by usage_count desc, tag asc
        limit 10
      ) tag_rows
    ), '[]'::jsonb),
    'top_reposts', coalesce((
      select jsonb_agg(to_jsonb(repost_rows) order by repost_rows.repost_count desc, repost_rows.latest_repost_at desc)
      from (
        select w.id, w.body, w.is_anonymous,
          case when w.is_anonymous then null else p.username end as author_username,
          count(r.id)::bigint as repost_count,
          max(r.created_at) as latest_repost_at
        from public.whisper_reposts r
        join public.whispers w on w.id = r.whisper_id
        left join public.profiles p on p.id = w.user_id
        where w.parent_id is null
        group by w.id, p.username
        order by repost_count desc, latest_repost_at desc
        limit 10
      ) repost_rows
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.get_whisper_stats() from public, anon;
grant execute on function public.get_whisper_stats() to authenticated;

-- =========================================================
-- Source: 20261010_crush_earthquake_notification.sql
-- =========================================================

-- Notify someone when the person they have a crush on sends a heart elsewhere.
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (
  type in (
    'admirer', 'admin_message', 'mention', 'fame_gift', 'priority', 'fame_loss',
    'heart_pink', 'heart_red', 'heart_purple', 'heart_messy', 'heart_green',
    'heart_attractive', 'heart_golden', 'heart_earthquake'
  )
);

create or replace function public.get_my_heart_popups()
returns table (
  id uuid,
  type text,
  title text,
  body text,
  link text,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'Not authenticated'; end if;
  return query
  select n.id, n.type, n.title, n.body, n.link, n.created_at
  from public.notifications n
  where n.recipient_id = me
    and n.read_at is null
    and n.type in (
      'heart_red', 'heart_purple', 'heart_messy', 'heart_green',
      'heart_attractive', 'heart_golden', 'heart_earthquake'
    )
    and coalesce(n.body, '') <> 'Someone marked you as their partner.'
  order by n.created_at asc, n.id asc
  limit 100;
end;
$$;

revoke all on function public.get_my_heart_popups() from public, anon;
grant execute on function public.get_my_heart_popups() to authenticated;

create or replace function public.notify_crush_earthquake()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  sender_username text;
  sender_name text;
begin
  if tg_op = 'UPDATE' and old.target_username is not distinct from new.target_username then
    return new;
  end if;

  select p.username, coalesce(nullif(p.display_name, ''), p.username, 'Someone')
    into sender_username, sender_name
  from public.profiles p
  where p.id = new.sender_id;

  if sender_username is null then
    return new;
  end if;

  insert into public.notifications (recipient_id, type, title, body, link)
  select c.sender_id,
    'heart_earthquake',
    coalesce(sender_name, 'Your crush') || ' sent a heart to someone else',
    'Your crush just sent a heart to someone else. Brace yourself!',
    '/feelings'
  from public.crushes c
  join public.profiles recipient on recipient.id = c.sender_id
  where c.target_username = sender_username
    and recipient.username <> new.target_username
    and c.sender_id <> new.sender_id;

  return new;
end;
$$;

revoke all on function public.notify_crush_earthquake() from public, anon, authenticated;

drop trigger if exists crush_earthquake_notification on public.crushes;
create trigger crush_earthquake_notification
  after insert or update of target_username on public.crushes
  for each row
  execute function public.notify_crush_earthquake();

-- =========================================================
-- Source: 20261010_blue_hearts.sql
-- =========================================================

-- Anonymous blue hearts: one descriptive word per sender/recipient pair.
create table if not exists public.blue_hearts (
  id uuid not null default gen_random_uuid() unique,
  sender_id uuid not null references auth.users(id) on delete cascade,
  target_id uuid not null references auth.users(id) on delete cascade,
  word text not null check (
    char_length(word) between 1 and 32 and word !~ '[[:space:]]'
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (sender_id, target_id),
  constraint blue_hearts_no_self check (sender_id <> target_id)
);

create index if not exists blue_hearts_target_created_idx
  on public.blue_hearts (target_id, created_at desc);

alter table public.blue_hearts enable row level security;
revoke all on public.blue_hearts from public, anon, authenticated;

create or replace function public.send_blue_heart(p_username text, p_word text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  clean_username text := lower(trim(coalesce(p_username, '')));
  clean_word text := trim(coalesce(p_word, ''));
  target_id uuid;
begin
  if me is null then raise exception 'Not authenticated'; end if;
  if clean_word = '' or char_length(clean_word) > 32 or clean_word ~ '[[:space:]]' then
    raise exception 'Enter a single descriptive word (up to 32 characters)';
  end if;

  select p.id into target_id
  from public.profiles p
  where p.username = clean_username
    and p.id <> me;

  if target_id is null then
    raise exception 'Choose a registered username other than your own';
  end if;

  insert into public.blue_hearts (sender_id, target_id, word)
  values (me, target_id, clean_word)
  on conflict (sender_id, target_id) do update
    set word = excluded.word, created_at = now(), updated_at = now();
end;
$$;

create or replace function public.get_my_received_blue_hearts()
returns table (id uuid, word text, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'Not authenticated'; end if;

  return query
  select bh.id, bh.word, bh.created_at
  from public.blue_hearts bh
  where bh.target_id = me
  order by bh.created_at desc;
end;
$$;

revoke all on function public.send_blue_heart(text, text) from public, anon;
revoke all on function public.get_my_received_blue_hearts() from public, anon;
grant execute on function public.send_blue_heart(text, text) to authenticated;
grant execute on function public.get_my_received_blue_hearts() to authenticated;

-- =========================================================
-- Source: 20261011_arrow_hit_popup.sql
-- =========================================================

-- Show persisted fame-loss notifications in the popup queue so arrow hits
-- animate immediately for online users and after sign-in for offline users.
create or replace function public.get_my_heart_popups()
returns table (
  id uuid,
  type text,
  title text,
  body text,
  link text,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'Not authenticated'; end if;

  return query
  select n.id, n.type, n.title, n.body, n.link, n.created_at
  from public.notifications n
  where n.recipient_id = me
    and n.read_at is null
    and n.type in (
      'heart_red', 'heart_purple', 'heart_messy', 'heart_green',
      'heart_attractive', 'heart_golden', 'heart_earthquake', 'fame_loss'
    )
    and coalesce(n.body, '') <> 'Someone marked you as their partner.'
  order by n.created_at asc, n.id asc
  limit 100;
end;
$$;

revoke all on function public.get_my_heart_popups() from public, anon;
grant execute on function public.get_my_heart_popups() to authenticated;


-- Source: 20261210_business_accounts.sql
-- Business accounts
-- Users can turn their account into a business page (cafe, sari-sari store,
-- mall, and so on), publish updates, and collect hearts from the community.

create table if not exists public.businesses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references public.profiles(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 2 and 80),
  category text not null check (
    category in (
      'cafe',
      'sari-sari store',
      'mall',
      'restaurant',
      'bakery',
      'barbershop',
      'salon',
      'grocery',
      'online shop',
      'service',
      'other'
    )
  ),
  description text check (description is null or char_length(description) <= 600),
  address text check (address is null or char_length(address) <= 200),
  contact text check (contact is null or char_length(contact) <= 80),
  image_url text check (image_url is null or image_url ~ '^https://'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists businesses_category_idx on public.businesses (category);
create index if not exists businesses_created_at_idx on public.businesses (created_at desc);

create table if not exists public.business_posts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  title text check (title is null or char_length(title) <= 120),
  body text not null check (char_length(trim(body)) between 1 and 1000),
  image_url text check (image_url is null or image_url ~ '^https://'),
  created_at timestamptz not null default now()
);

create index if not exists business_posts_business_idx
  on public.business_posts (business_id, created_at desc);

create table if not exists public.business_hearts (
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (business_id, user_id)
);

create index if not exists business_hearts_user_idx
  on public.business_hearts (user_id);

create table if not exists public.business_post_hearts (
  post_id uuid not null references public.business_posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create index if not exists business_post_hearts_user_idx
  on public.business_post_hearts (user_id);

-- Keep updated_at fresh whenever a business edits its page.
create or replace function public.touch_business_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists businesses_touch_updated_at on public.businesses;
create trigger businesses_touch_updated_at
  before update on public.businesses
  for each row execute function public.touch_business_updated_at();

alter table public.businesses enable row level security;
alter table public.business_posts enable row level security;
alter table public.business_hearts enable row level security;
alter table public.business_post_hearts enable row level security;

-- Businesses: everyone can browse, only the owner can create/edit/remove.
drop policy if exists "Businesses are readable by everyone" on public.businesses;
create policy "Businesses are readable by everyone"
  on public.businesses for select
  using (true);

drop policy if exists "Users can create their own business" on public.businesses;
create policy "Users can create their own business"
  on public.businesses for insert to authenticated
  with check (owner_id = auth.uid());

drop policy if exists "Owners can update their business" on public.businesses;
create policy "Owners can update their business"
  on public.businesses for update to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists "Owners can delete their business" on public.businesses;
create policy "Owners can delete their business"
  on public.businesses for delete to authenticated
  using (owner_id = auth.uid());

-- Business posts: anyone can read, only the business owner can publish.
drop policy if exists "Business posts are readable by everyone" on public.business_posts;
create policy "Business posts are readable by everyone"
  on public.business_posts for select
  using (true);

drop policy if exists "Owners can publish business posts" on public.business_posts;
create policy "Owners can publish business posts"
  on public.business_posts for insert to authenticated
  with check (
    author_id = auth.uid()
    and exists (
      select 1 from public.businesses b
      where b.id = business_id and b.owner_id = auth.uid()
    )
  );

drop policy if exists "Owners can update business posts" on public.business_posts;
create policy "Owners can update business posts"
  on public.business_posts for update to authenticated
  using (
    exists (
      select 1 from public.businesses b
      where b.id = business_id and b.owner_id = auth.uid()
    )
  )
  with check (
    author_id = auth.uid()
    and exists (
      select 1 from public.businesses b
      where b.id = business_id and b.owner_id = auth.uid()
    )
  );

drop policy if exists "Owners can delete business posts" on public.business_posts;
create policy "Owners can delete business posts"
  on public.business_posts for delete to authenticated
  using (
    exists (
      select 1 from public.businesses b
      where b.id = business_id and b.owner_id = auth.uid()
    )
  );

-- Hearts on a business page.
drop policy if exists "Business hearts are readable by everyone" on public.business_hearts;
create policy "Business hearts are readable by everyone"
  on public.business_hearts for select
  using (true);

drop policy if exists "Users can heart a business" on public.business_hearts;
create policy "Users can heart a business"
  on public.business_hearts for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "Users can remove their business heart" on public.business_hearts;
create policy "Users can remove their business heart"
  on public.business_hearts for delete to authenticated
  using (user_id = auth.uid());

-- Hearts on a business update/post.
drop policy if exists "Business post hearts are readable by everyone" on public.business_post_hearts;
create policy "Business post hearts are readable by everyone"
  on public.business_post_hearts for select
  using (true);

drop policy if exists "Users can heart a business post" on public.business_post_hearts;
create policy "Users can heart a business post"
  on public.business_post_hearts for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "Users can remove their business post heart" on public.business_post_hearts;
create policy "Users can remove their business post heart"
  on public.business_post_hearts for delete to authenticated
  using (user_id = auth.uid());

grant select on public.businesses to anon, authenticated;
grant insert, update, delete on public.businesses to authenticated;

grant select on public.business_posts to anon, authenticated;
grant insert, update, delete on public.business_posts to authenticated;

grant select on public.business_hearts to anon, authenticated;
grant insert, delete on public.business_hearts to authenticated;

grant select on public.business_post_hearts to anon, authenticated;
grant insert, delete on public.business_post_hearts to authenticated;

comment on table public.businesses is 'Business pages owned by a user account (cafe, sari-sari store, mall, etc.).';
comment on table public.business_posts is 'Updates published by a business owner on their business page.';
comment on table public.business_hearts is 'Hearts/ratings given by users to a business page.';
comment on table public.business_post_hearts is 'Hearts given by users to a business update.';
