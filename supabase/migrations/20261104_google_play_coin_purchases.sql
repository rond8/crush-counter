-- Idempotent fulfillment ledger for the consumable Google Play coin pack.
-- The purchase token is unique so a replay after an app crash cannot grant
-- the same purchase twice before the client consumes it.
create table if not exists public.google_play_coin_purchases (
  purchase_token text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  product_id text not null,
  coins_awarded integer not null check (coins_awarded > 0),
  created_at timestamptz not null default now()
);

alter table public.google_play_coin_purchases enable row level security;
revoke all on table public.google_play_coin_purchases from public, anon, authenticated;

create or replace function public.grant_google_play_coins(
  p_product_id text,
  p_purchase_token text
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  awarded integer;
  new_balance integer;
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;
  if p_product_id <> 'coins_100' or nullif(trim(p_purchase_token), '') is null then
    raise exception 'Invalid Google Play coin purchase';
  end if;

  -- Product configuration is server-owned; clients cannot choose the amount.
  awarded := 100;

  insert into public.google_play_coin_purchases (
    purchase_token, user_id, product_id, coins_awarded
  ) values (
    p_purchase_token, me, p_product_id, awarded
  ) on conflict (purchase_token) do nothing;

  if not found then
    select coins into new_balance from public.profiles where id = me;
    return new_balance;
  end if;

  update public.profiles
  set coins = coalesce(coins, 0) + awarded
  where id = me
  returning coins into new_balance;

  return new_balance;
end;
$$;

revoke all on function public.grant_google_play_coins(text, text) from public, anon;
grant execute on function public.grant_google_play_coins(text, text) to authenticated;
