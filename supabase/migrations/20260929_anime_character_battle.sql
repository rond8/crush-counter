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
