-- Reward Diamonds: a server-verified loyalty currency that is deliberately
-- separate from coins, gems, premium purchases, or any other paid in-app
-- currency. Reward Diamonds cannot be bought, transferred between users, or
-- spent on chance/gacha mechanics. The only debit path is a cash-out request;
-- the only credit paths are verified AdMob SSV, deterministic daily check-in,
-- and referral milestones processed by trusted server code.
--
-- Security model:
--   * Clients may only SELECT their own wallet, ledger, and payout rows.
--   * Clients cannot INSERT/UPDATE/DELETE any of these tables.
--   * Every balance change goes through a SECURITY DEFINER function.
--   * AdMob credits arrive through the verify-admob-reward Edge Function,
--     which calls apply_admob_reward() with the service-role key.
--   * request-payout calls create_payout_request() as the signed-in user.
--
-- Safe to run more than once.

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
do $$
begin
  create type public.diamond_ledger_source as enum (
    'admob_rewarded',
    'daily_checkin',
    'referral_milestone',
    'payout_request',
    'payout_refund'
  );
exception
  when duplicate_object then null;
end $$;

do $$
begin
  create type public.payout_method as enum ('GCash', 'Maya', 'Bank');
exception
  when duplicate_object then null;
end $$;

do $$
begin
  create type public.payout_status as enum ('pending', 'processing', 'completed', 'rejected');
exception
  when duplicate_object then null;
end $$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table if not exists public.user_wallets (
  user_id uuid primary key references auth.users(id) on delete cascade,
  reward_diamonds integer not null default 0 check (reward_diamonds >= 0),
  device_id text,
  updated_at timestamptz not null default now()
);

comment on table public.user_wallets is
  'Reward Diamond balances. Separate from paid currency. Writes are server-only.';
comment on column public.user_wallets.reward_diamonds is
  'Loyalty balance. Never purchasable or transferable between users.';

create table if not exists public.diamond_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  amount integer not null check (amount <> 0),
  source public.diamond_ledger_source not null,
  reference_id text not null unique,
  device_id text,
  created_at timestamptz not null default now(),
  constraint diamond_ledger_amount_matches_source check (
    (source = 'payout_request' and amount < 0)
    or (source <> 'payout_request' and amount > 0)
  )
);

comment on table public.diamond_ledger is
  'Append-only Reward Diamond ledger. Positive = earn, negative = cash-out debit.';

create table if not exists public.payout_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  diamonds_deducted integer not null
    check (diamonds_deducted >= 5000 and diamonds_deducted % 1000 = 0),
  php_amount numeric(12, 2) not null
    check (php_amount >= 50.00 and php_amount = (diamonds_deducted::numeric / 100.0)),
  method public.payout_method not null,
  account_name text not null
    check (char_length(btrim(account_name)) between 2 and 120),
  account_number text not null
    check (char_length(btrim(account_number)) between 4 and 64),
  status public.payout_status not null default 'pending',
  rejection_reason text,
  created_at timestamptz not null default now()
);

comment on table public.payout_requests is
  'Cash-out requests. Processing takes 3-7 business days. One open request per user.';

create index if not exists diamond_ledger_user_created_idx
  on public.diamond_ledger (user_id, created_at desc);
create index if not exists diamond_ledger_source_created_idx
  on public.diamond_ledger (source, created_at desc);
create index if not exists diamond_ledger_device_created_idx
  on public.diamond_ledger (device_id, created_at desc)
  where device_id is not null;
create index if not exists payout_requests_user_created_idx
  on public.payout_requests (user_id, created_at desc);

-- A user may have at most one payout that has not reached a terminal state.
create unique index if not exists payout_requests_one_open_per_user_idx
  on public.payout_requests (user_id)
  where status in ('pending', 'processing');

-- ---------------------------------------------------------------------------
-- updated_at trigger
-- ---------------------------------------------------------------------------
create or replace function public.set_reward_wallet_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists set_user_wallets_updated_at on public.user_wallets;
create trigger set_user_wallets_updated_at
  before update on public.user_wallets
  for each row execute function public.set_reward_wallet_updated_at();

-- ---------------------------------------------------------------------------
-- Create a wallet for every new auth user and backfill existing users.
-- ---------------------------------------------------------------------------
create or replace function public.create_reward_wallet_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.user_wallets (user_id)
  values (new.id)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_reward_wallet on auth.users;
create trigger on_auth_user_created_reward_wallet
  after insert on auth.users
  for each row execute function public.create_reward_wallet_for_new_user();

insert into public.user_wallets (user_id)
select u.id
from auth.users u
on conflict (user_id) do nothing;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.user_wallets enable row level security;
alter table public.diamond_ledger enable row level security;
alter table public.payout_requests enable row level security;

revoke all on table public.user_wallets from public, anon, authenticated;
revoke all on table public.diamond_ledger from public, anon, authenticated;
revoke all on table public.payout_requests from public, anon, authenticated;

grant select on table public.user_wallets to authenticated;
grant select on table public.diamond_ledger to authenticated;
grant select on table public.payout_requests to authenticated;

grant all on table public.user_wallets to service_role;
grant all on table public.diamond_ledger to service_role;
grant all on table public.payout_requests to service_role;

drop policy if exists "Users read their own reward wallet" on public.user_wallets;
create policy "Users read their own reward wallet"
  on public.user_wallets for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users read their own diamond ledger" on public.diamond_ledger;
create policy "Users read their own diamond ledger"
  on public.diamond_ledger for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users read their own payout requests" on public.payout_requests;
create policy "Users read their own payout requests"
  on public.payout_requests for select
  to authenticated
  using (auth.uid() = user_id);

-- No insert/update/delete policies exist on purpose. Supabase's table grants
-- are also revoked above, so a client cannot mutate a balance even by crafting
-- a direct PostgREST request.

-- ---------------------------------------------------------------------------
-- Internal: Asia/Manila calendar day, used for ad limits and check-in streaks.
-- ---------------------------------------------------------------------------
create or replace function public.reward_day_manila()
returns date
language sql
stable
as $$
  select (now() at time zone 'Asia/Manila')::date;
$$;

-- ---------------------------------------------------------------------------
-- Server-only: credit one verified AdMob SSV reward.
--
-- Called by the verify-admob-reward Edge Function with the service-role key.
-- The advisory lock serializes all wallet mutations for a user, which makes
-- the cooldown, daily limit, uniqueness check, ledger insert, and wallet
-- increment a single atomic operation.
-- ---------------------------------------------------------------------------
create or replace function public.apply_admob_reward(
  p_user_id uuid,
  p_device_id text,
  p_reference_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today date := public.reward_day_manila();
  v_amount constant integer := 5;
  v_device text := nullif(btrim(coalesce(p_device_id, '')), '');
  v_existing uuid;
  v_last timestamptz;
  v_ads_today integer := 0;
  v_balance integer := 0;
  v_retry integer := 0;
begin
  if p_user_id is null then
    raise exception 'Missing user id';
  end if;
  if p_reference_id is null or char_length(btrim(p_reference_id)) < 8 then
    raise exception 'Invalid reference id';
  end if;
  if v_device is not null and char_length(v_device) > 128 then
    raise exception 'Invalid device id';
  end if;
  if not exists (select 1 from auth.users where id = p_user_id) then
    raise exception 'Unknown user';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('reward_wallet:' || p_user_id::text, 0));

  -- Replayed SSV callback: acknowledge it without granting again.
  select id into v_existing
  from public.diamond_ledger
  where reference_id = btrim(p_reference_id)
  limit 1;

  if v_existing is not null then
    select reward_diamonds into v_balance
    from public.user_wallets
    where user_id = p_user_id;
    return jsonb_build_object(
      'status', 'duplicate',
      'credited', 0,
      'balance', coalesce(v_balance, 0)
    );
  end if;

  insert into public.user_wallets (user_id, device_id)
  values (p_user_id, v_device)
  on conflict (user_id) do update
    set device_id = coalesce(excluded.device_id, user_wallets.device_id),
        updated_at = now();

  -- 30-second cooldown per user or device.
  select max(l.created_at) into v_last
  from public.diamond_ledger l
  where l.source = 'admob_rewarded'
    and (
      l.user_id = p_user_id
      or (v_device is not null and l.device_id = v_device)
    );

  if v_last is not null and v_last > now() - interval '30 seconds' then
    v_retry := greatest(
      1,
      ceil(extract(epoch from (v_last + interval '30 seconds' - now())))::integer
    );
    return jsonb_build_object(
      'status', 'cooldown',
      'credited', 0,
      'retry_after_seconds', v_retry
    );
  end if;

  -- 15 rewarded ads per user or device per Manila calendar day.
  select count(*)::integer into v_ads_today
  from public.diamond_ledger l
  where l.source = 'admob_rewarded'
    and (l.created_at at time zone 'Asia/Manila')::date = v_today
    and (
      l.user_id = p_user_id
      or (v_device is not null and l.device_id = v_device)
    );

  if v_ads_today >= 15 then
    return jsonb_build_object(
      'status', 'daily_limit_reached',
      'credited', 0,
      'ads_used_today', v_ads_today,
      'ads_remaining', 0
    );
  end if;

  begin
    insert into public.diamond_ledger (
      user_id, amount, source, reference_id, device_id
    ) values (
      p_user_id, v_amount, 'admob_rewarded', btrim(p_reference_id), v_device
    );
  exception
    when unique_violation then
      select reward_diamonds into v_balance
      from public.user_wallets
      where user_id = p_user_id;
      return jsonb_build_object(
        'status', 'duplicate',
        'credited', 0,
        'balance', coalesce(v_balance, 0)
      );
  end;

  update public.user_wallets
     set reward_diamonds = reward_diamonds + v_amount,
         device_id = coalesce(v_device, device_id),
         updated_at = now()
   where user_id = p_user_id
  returning reward_diamonds into v_balance;

  return jsonb_build_object(
    'status', 'credited',
    'credited', v_amount,
    'balance', v_balance,
    'ads_used_today', v_ads_today + 1,
    'ads_remaining', greatest(0, 15 - (v_ads_today + 1))
  );
end;
$$;

revoke all on function public.apply_admob_reward(uuid, text, text) from public, anon, authenticated;
grant execute on function public.apply_admob_reward(uuid, text, text) to service_role;

-- ---------------------------------------------------------------------------
-- Deterministic 7-day daily check-in. No wheel, no random prize, no chance.
-- Rewards by streak day: 10, 15, 20, 25, 30, 40, 50 Diamonds.
-- ---------------------------------------------------------------------------
create or replace function public.claim_daily_checkin()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  v_today date := public.reward_day_manila();
  v_rewards integer[] := array[10, 15, 20, 25, 30, 40, 50];
  v_dates date[];
  v_cursor date;
  v_streak integer := 0;
  v_next_day integer;
  v_amount integer;
  v_balance integer := 0;
  v_claimed boolean := false;
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('reward_wallet:' || me::text, 0));

  insert into public.user_wallets (user_id)
  values (me)
  on conflict (user_id) do nothing;

  select array_agg(d order by d desc) into v_dates
  from (
    select distinct (l.created_at at time zone 'Asia/Manila')::date as d
    from public.diamond_ledger l
    where l.user_id = me
      and l.source = 'daily_checkin'
    order by d desc
    limit 30
  ) days;

  if v_dates is null then
    v_dates := array[]::date[];
  end if;

  v_claimed := v_today = any(v_dates);
  v_cursor := case when v_claimed then v_today else v_today - 1 end;

  while v_cursor = any(v_dates) loop
    v_streak := v_streak + 1;
    v_cursor := v_cursor - 1;
  end loop;

  if v_claimed then
    select reward_diamonds into v_balance
    from public.user_wallets
    where user_id = me;

    return jsonb_build_object(
      'status', 'already_claimed',
      'awarded', false,
      'amount', 0,
      'streak_days', v_streak,
      'next_day', (v_streak % 7) + 1,
      'balance', coalesce(v_balance, 0)
    );
  end if;

  v_next_day := (v_streak % 7) + 1;
  v_amount := v_rewards[v_next_day];

  insert into public.diamond_ledger (
    user_id, amount, source, reference_id, device_id
  ) values (
    me,
    v_amount,
    'daily_checkin',
    'daily_checkin:' || me::text || ':' || v_today::text,
    null
  );

  update public.user_wallets
     set reward_diamonds = reward_diamonds + v_amount,
         updated_at = now()
   where user_id = me
  returning reward_diamonds into v_balance;

  return jsonb_build_object(
    'status', 'credited',
    'awarded', true,
    'amount', v_amount,
    'day', v_next_day,
    'streak_days', v_streak + 1,
    'balance', v_balance
  );
end;
$$;

revoke all on function public.claim_daily_checkin() from public, anon;
grant execute on function public.claim_daily_checkin() to authenticated;

-- ---------------------------------------------------------------------------
-- Authenticated dashboard snapshot. One call gives the UI every server-owned
-- number it needs (balance, ad limits, check-in state, open payout).
-- ---------------------------------------------------------------------------
create or replace function public.get_reward_dashboard(p_device_id text default null)
returns table (
  reward_diamonds integer,
  php_equivalent numeric,
  min_payout_diamonds integer,
  min_payout_php numeric,
  ads_used_today integer,
  ad_daily_limit integer,
  cooldown_seconds integer,
  checkin_streak integer,
  checkin_claimed_today boolean,
  checkin_today_day integer,
  checkin_rewards integer[],
  pending_payout_id uuid
)
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  v_today date := public.reward_day_manila();
  v_device text := nullif(btrim(coalesce(p_device_id, '')), '');
  v_balance integer := 0;
  v_ads_today integer := 0;
  v_cooldown integer := 0;
  v_dates date[];
  v_cursor date;
  v_streak integer := 0;
  v_claimed boolean := false;
  v_today_day integer := 1;
  v_pending uuid;
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;

  insert into public.user_wallets (user_id, device_id)
  values (me, v_device)
  on conflict (user_id) do nothing;

  select w.reward_diamonds into v_balance
  from public.user_wallets w
  where w.user_id = me;

  select count(*)::integer into v_ads_today
  from public.diamond_ledger l
  where l.source = 'admob_rewarded'
    and (l.created_at at time zone 'Asia/Manila')::date = v_today
    and (
      l.user_id = me
      or (v_device is not null and l.device_id = v_device)
    );

  select coalesce(
           greatest(
             0,
             30 - floor(extract(epoch from (now() - max(l.created_at))))::integer
           ),
           0
         )
    into v_cooldown
  from public.diamond_ledger l
  where l.source = 'admob_rewarded'
    and (
      l.user_id = me
      or (v_device is not null and l.device_id = v_device)
    );

  select array_agg(d order by d desc) into v_dates
  from (
    select distinct (l.created_at at time zone 'Asia/Manila')::date as d
    from public.diamond_ledger l
    where l.user_id = me
      and l.source = 'daily_checkin'
    order by d desc
    limit 30
  ) days;

  if v_dates is null then
    v_dates := array[]::date[];
  end if;

  v_claimed := v_today = any(v_dates);
  v_cursor := case when v_claimed then v_today else v_today - 1 end;

  while v_cursor = any(v_dates) loop
    v_streak := v_streak + 1;
    v_cursor := v_cursor - 1;
  end loop;

  v_today_day := case
    when v_claimed then ((v_streak - 1) % 7) + 1
    else (v_streak % 7) + 1
  end;

  select p.id into v_pending
  from public.payout_requests p
  where p.user_id = me
    and p.status in ('pending', 'processing')
  order by p.created_at desc
  limit 1;

  return query
  select
    coalesce(v_balance, 0),
    round(coalesce(v_balance, 0)::numeric / 100.0, 2),
    5000,
    50.00::numeric,
    v_ads_today,
    15,
    v_cooldown,
    v_streak,
    v_claimed,
    v_today_day,
    array[10, 15, 20, 25, 30, 40, 50]::integer[],
    v_pending;
end;
$$;

revoke all on function public.get_reward_dashboard(text) from public, anon;
grant execute on function public.get_reward_dashboard(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Atomic cash-out request. Fixed rate: 1,000 Diamonds = PHP 10.00.
-- Deducts whole 1,000-Diamond blocks, writes the negative ledger row, and
-- creates the pending payout in the same transaction.
-- ---------------------------------------------------------------------------
create or replace function public.create_payout_request(
  p_diamonds integer,
  p_method text,
  p_account_name text,
  p_account_number text,
  p_age_confirmed boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  v_balance integer := 0;
  v_php numeric(12, 2);
  v_method public.payout_method;
  v_name text := btrim(coalesce(p_account_name, ''));
  v_number text := btrim(coalesce(p_account_number, ''));
  v_id uuid := gen_random_uuid();
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;

  if p_age_confirmed is not true then
    raise exception 'You must confirm that you are 18 or older and accept the Rewards Terms of Service.';
  end if;

  if p_method is null or p_method not in ('GCash', 'Maya', 'Bank') then
    raise exception 'Choose a valid payout method.';
  end if;
  v_method := p_method::public.payout_method;

  if p_diamonds is null
     or p_diamonds < 5000
     or p_diamonds % 1000 <> 0 then
    raise exception 'Cash-out starts at 5,000 Reward Diamonds and uses 1,000-Diamond increments.';
  end if;

  if char_length(v_name) < 2 or char_length(v_name) > 120 then
    raise exception 'Enter the full account name.';
  end if;

  if char_length(v_number) < 4 or char_length(v_number) > 64 then
    raise exception 'Enter a valid mobile or account number.';
  end if;

  -- Serialize wallet mutations for this user, then lock the wallet row.
  perform pg_advisory_xact_lock(hashtextextended('reward_wallet:' || me::text, 0));

  insert into public.user_wallets (user_id)
  values (me)
  on conflict (user_id) do nothing;

  select reward_diamonds into v_balance
  from public.user_wallets
  where user_id = me
  for update;

  if v_balance < p_diamonds then
    raise exception 'Not enough Reward Diamonds for this cash-out.';
  end if;

  if exists (
    select 1
    from public.payout_requests
    where user_id = me
      and status in ('pending', 'processing')
  ) then
    raise exception 'You already have a cash-out in progress.';
  end if;

  v_php := round(p_diamonds::numeric / 100.0, 2);

  begin
    insert into public.payout_requests (
      id, user_id, diamonds_deducted, php_amount, method,
      account_name, account_number, status
    ) values (
      v_id, me, p_diamonds, v_php, v_method,
      v_name, v_number, 'pending'
    );
  exception
    when unique_violation then
      raise exception 'You already have a cash-out in progress.';
  end;

  insert into public.diamond_ledger (
    user_id, amount, source, reference_id, device_id
  ) values (
    me,
    -p_diamonds,
    'payout_request',
    'payout:' || v_id::text,
    null
  );

  update public.user_wallets
     set reward_diamonds = reward_diamonds - p_diamonds,
         updated_at = now()
   where user_id = me
  returning reward_diamonds into v_balance;

  return jsonb_build_object(
    'id', v_id,
    'status', 'pending',
    'diamonds_deducted', p_diamonds,
    'php_amount', v_php,
    'method', v_method,
    'new_balance', v_balance,
    'created_at', now()
  );
end;
$$;

revoke all on function public.create_payout_request(integer, text, text, text, boolean) from public, anon;
grant execute on function public.create_payout_request(integer, text, text, text, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Service-only: return the Diamonds for a rejected cash-out. An administrator
-- sets payout_requests.status = 'rejected' (and optionally rejection_reason),
-- then calls this once. The reference id makes the refund idempotent.
-- ---------------------------------------------------------------------------
create or replace function public.refund_payout_request(
  p_payout_id uuid,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_request public.payout_requests%ROWTYPE;
  v_balance integer := 0;
  v_existing uuid;
begin
  if p_payout_id is null then
    raise exception 'Missing payout id';
  end if;

  select * into v_request
  from public.payout_requests
  where id = p_payout_id
  for update;

  if not found then
    raise exception 'Payout request not found';
  end if;

  if v_request.status <> 'rejected' then
    raise exception 'Only rejected payouts can be refunded';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended('reward_wallet:' || v_request.user_id::text, 0)
  );

  insert into public.user_wallets (user_id)
  values (v_request.user_id)
  on conflict (user_id) do nothing;

  select id into v_existing
  from public.diamond_ledger
  where reference_id = 'payout_refund:' || v_request.id::text
  limit 1;

  if v_existing is not null then
    select reward_diamonds into v_balance
    from public.user_wallets
    where user_id = v_request.user_id;
    return jsonb_build_object(
      'status', 'duplicate',
      'refunded', 0,
      'balance', coalesce(v_balance, 0)
    );
  end if;

  insert into public.diamond_ledger (
    user_id, amount, source, reference_id, device_id
  ) values (
    v_request.user_id,
    v_request.diamonds_deducted,
    'payout_refund',
    'payout_refund:' || v_request.id::text,
    null
  );

  update public.user_wallets
     set reward_diamonds = reward_diamonds + v_request.diamonds_deducted,
         updated_at = now()
   where user_id = v_request.user_id
  returning reward_diamonds into v_balance;

  if p_reason is not null and btrim(p_reason) <> '' then
    update public.payout_requests
       set rejection_reason = left(btrim(p_reason), 500)
     where id = v_request.id;
  end if;

  return jsonb_build_object(
    'status', 'refunded',
    'refunded', v_request.diamonds_deducted,
    'balance', v_balance
  );
end;
$$;

revoke all on function public.refund_payout_request(uuid, text) from public, anon, authenticated;
grant execute on function public.refund_payout_request(uuid, text) to service_role;
