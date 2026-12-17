-- ============================================================
-- Pet trading
--
-- Lets a pet owner offer one of their living companions to another
-- user by username. The recipient accepts or declines the offer, and
-- accepting transfers ownership of the pet row. Offers are capped at
-- one pending trade per pet and acceptance is refused when the
-- recipient has no free habitat slot.
--
-- All access goes through security-definer RPCs, so the client never
-- reads or writes the table directly.
-- ============================================================

create table if not exists public.pet_trades (
  id uuid primary key default gen_random_uuid(),
  pet_id uuid not null references public.pets (id) on delete cascade,
  sender_id uuid not null references auth.users (id) on delete cascade,
  recipient_id uuid not null references auth.users (id) on delete cascade,
  message text check (message is null or char_length(message) <= 160),
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'declined', 'cancelled')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  check (sender_id <> recipient_id)
);

-- A pet can only be offered to one person at a time.
create unique index if not exists pet_trades_pending_pet_idx
  on public.pet_trades (pet_id)
  where status = 'pending';

create index if not exists pet_trades_sender_idx
  on public.pet_trades (sender_id, status, created_at desc);

create index if not exists pet_trades_recipient_idx
  on public.pet_trades (recipient_id, status, created_at desc);

alter table public.pet_trades enable row level security;

-- No direct table access: every operation is validated by an RPC.
revoke all on table public.pet_trades from public, anon, authenticated;

-- ------------------------------------------------------------
-- Send an offer
-- ------------------------------------------------------------
create or replace function public.send_pet_trade(
  p_pet_id uuid,
  p_recipient_username text,
  p_message text default null
)
returns table (trade_id uuid, recipient_username text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_username text := lower(trim(coalesce(p_recipient_username, '')));
  v_recipient public.profiles;
  v_pet public.pets;
  v_trade_id uuid;
  v_message text := nullif(trim(coalesce(p_message, '')), '');
begin
  if v_me is null then
    raise exception 'Not authenticated.';
  end if;

  if v_username = '' then
    raise exception 'Enter the username of the person you want to trade with.';
  end if;

  if v_message is not null and char_length(v_message) > 160 then
    raise exception 'Keep the trade note under 160 characters.';
  end if;

  select * into v_pet
  from public.pets
  where id = p_pet_id
    and owner_id = v_me
  for update;

  if not found then
    raise exception 'Pet not found.';
  end if;

  if not coalesce(v_pet.is_alive, false) then
    raise exception 'This pet has passed away and cannot be traded.';
  end if;

  select * into v_recipient
  from public.profiles
  where username = v_username;

  if not found then
    raise exception 'No user named @% was found.', v_username;
  end if;

  if v_recipient.id = v_me then
    raise exception 'You cannot trade a pet to yourself.';
  end if;

  if exists (
    select 1
    from public.pet_trades t
    where t.pet_id = v_pet.id
      and t.status = 'pending'
  ) then
    raise exception 'This pet already has a pending trade offer.';
  end if;

  insert into public.pet_trades (pet_id, sender_id, recipient_id, message)
  values (v_pet.id, v_me, v_recipient.id, v_message)
  returning id into v_trade_id;

  return query select v_trade_id, v_recipient.username;
end;
$$;

-- ------------------------------------------------------------
-- List my pending + recent offers
-- ------------------------------------------------------------
create or replace function public.get_my_pet_trades()
returns table (
  trade_id uuid,
  pet_id uuid,
  pet_name text,
  species text,
  pet_level integer,
  sender_id uuid,
  sender_username text,
  recipient_id uuid,
  recipient_username text,
  direction text,
  status text,
  message text,
  created_at timestamptz,
  can_accept boolean,
  blocked_reason text
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_slots integer;
  v_alive integer;
begin
  if v_me is null then
    raise exception 'Not authenticated.';
  end if;

  select coalesce(p.pet_slots, 1)
  into v_slots
  from public.profiles p
  where p.id = v_me;

  select count(*)
  into v_alive
  from public.pets
  where owner_id = v_me
    and is_alive;

  return query
  select
    t.id,
    t.pet_id,
    pet.name,
    pet.species,
    pet.level,
    t.sender_id,
    sender.username,
    t.recipient_id,
    recipient.username,
    case when t.sender_id = v_me then 'outgoing' else 'incoming' end,
    t.status,
    t.message,
    t.created_at,
    (
      t.recipient_id = v_me
      and t.status = 'pending'
      and pet.owner_id = t.sender_id
      and pet.is_alive
      and v_alive < v_slots
    ),
    case
      when t.recipient_id = v_me and t.status = 'pending' and not pet.is_alive
        then 'This pet has passed away.'
      when t.recipient_id = v_me and t.status = 'pending' and pet.owner_id <> t.sender_id
        then 'This offer is no longer available.'
      when t.recipient_id = v_me and t.status = 'pending' and v_alive >= v_slots
        then 'Your habitat is full. Free a slot to accept.'
      else null
    end
  from public.pet_trades t
  join public.pets pet on pet.id = t.pet_id
  join public.profiles sender on sender.id = t.sender_id
  join public.profiles recipient on recipient.id = t.recipient_id
  where (t.sender_id = v_me or t.recipient_id = v_me)
    and (
      t.status = 'pending'
      or t.resolved_at >= now() - interval '7 days'
    )
  order by
    case when t.status = 'pending' then 0 else 1 end,
    t.created_at desc
  limit 40;
end;
$$;

-- ------------------------------------------------------------
-- Accept or decline
-- ------------------------------------------------------------
create or replace function public.respond_pet_trade(
  p_trade_id uuid,
  p_accept boolean
)
returns table (status text, pet_name text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_trade public.pet_trades;
  v_pet public.pets;
  v_slots integer;
  v_alive integer;
begin
  if v_me is null then
    raise exception 'Not authenticated.';
  end if;

  select * into v_trade
  from public.pet_trades
  where id = p_trade_id
    and recipient_id = v_me
  for update;

  if not found then
    raise exception 'Trade offer not found.';
  end if;

  if v_trade.status <> 'pending' then
    raise exception 'This offer has already been answered.';
  end if;

  select * into v_pet
  from public.pets
  where id = v_trade.pet_id
  for update;

  if not found or v_pet.owner_id <> v_trade.sender_id then
    raise exception 'This offer is no longer available.';
  end if;

  if p_accept then
    if not coalesce(v_pet.is_alive, false) then
      raise exception 'This pet has passed away and cannot be traded.';
    end if;

    select coalesce(p.pet_slots, 1)
    into v_slots
    from public.profiles p
    where p.id = v_me
    for update;

    if not found then
      raise exception 'Profile not found.';
    end if;

    select count(*)
    into v_alive
    from public.pets
    where owner_id = v_me
      and is_alive;

    if v_alive >= v_slots then
      raise exception 'Your habitat is full. Free a slot before accepting this pet.';
    end if;

    update public.pets
    set owner_id = v_me
    where id = v_pet.id;

    update public.pet_trades
    set status = 'accepted',
        resolved_at = now()
    where id = v_trade.id;

    return query select 'accepted'::text, v_pet.name;
  end if;

  update public.pet_trades
  set status = 'declined',
      resolved_at = now()
  where id = v_trade.id;

  return query select 'declined'::text, v_pet.name;
end;
$$;

-- ------------------------------------------------------------
-- Sender cancels a pending offer
-- ------------------------------------------------------------
create or replace function public.cancel_pet_trade(p_trade_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_updated integer;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated.';
  end if;

  update public.pet_trades
  set status = 'cancelled',
      resolved_at = now()
  where id = p_trade_id
    and sender_id = auth.uid()
    and status = 'pending';

  get diagnostics v_updated = row_count;

  if v_updated = 0 then
    raise exception 'Pending trade offer not found.';
  end if;
end;
$$;

-- ------------------------------------------------------------
-- Grants
-- ------------------------------------------------------------
revoke all on function public.send_pet_trade(uuid, text, text) from public, anon;
revoke all on function public.get_my_pet_trades() from public, anon;
revoke all on function public.respond_pet_trade(uuid, boolean) from public, anon;
revoke all on function public.cancel_pet_trade(uuid) from public, anon;

grant execute on function public.send_pet_trade(uuid, text, text) to authenticated;
grant execute on function public.get_my_pet_trades() to authenticated;
grant execute on function public.respond_pet_trade(uuid, boolean) to authenticated;
grant execute on function public.cancel_pet_trade(uuid) to authenticated;
