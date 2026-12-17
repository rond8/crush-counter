-- ============================================================
-- Small, server-capped coin rewards for completed arcade games.
-- One coin per completed game, with a maximum of ten per user/day.
-- ============================================================

create table if not exists public.game_coin_rewards (
  user_id uuid not null references auth.users(id) on delete cascade,
  reward_date date not null default current_date,
  coins_awarded integer not null default 0 check (coins_awarded between 0 and 10),
  primary key (user_id, reward_date)
);

alter table public.game_coin_rewards enable row level security;
revoke all on table public.game_coin_rewards from public, anon, authenticated;

create or replace function public.claim_game_coin_reward(p_game_key text)
returns table (awarded integer, new_balance integer, daily_total integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_daily integer;
  v_balance integer;
  v_allowed text[] := array[
    'chess', 'heart_match', 'think_same', 'tic_tac_toe',
    'reflex', 'emoji_riddle', 'block_blast'
  ];
begin
  if v_me is null then
    raise exception 'Not authenticated.';
  end if;

  if p_game_key is null or not (p_game_key = any(v_allowed)) then
    raise exception 'Unknown game.';
  end if;

  insert into public.game_coin_rewards (user_id, reward_date, coins_awarded)
  values (v_me, current_date, 0)
  on conflict (user_id, reward_date) do nothing;

  select coins_awarded into v_daily
  from public.game_coin_rewards
  where user_id = v_me and reward_date = current_date
  for update;

  if v_daily >= 10 then
    select coalesce(coins, 0) into v_balance from public.profiles where id = v_me;
    return query select 0, v_balance, v_daily;
    return;
  end if;

  update public.profiles
  set coins = coalesce(coins, 0) + 1
  where id = v_me
  returning coins into v_balance;

  if not found then
    raise exception 'Profile not found.';
  end if;

  update public.game_coin_rewards
  set coins_awarded = coins_awarded + 1
  where user_id = v_me and reward_date = current_date
  returning coins_awarded into v_daily;

  return query select 1, v_balance, v_daily;
end;
$$;

revoke all on function public.claim_game_coin_reward(text) from public, anon;
grant execute on function public.claim_game_coin_reward(text) to authenticated;
