-- ============================================================
-- Pets: multiple companions (up to 3), purchasable habitat
-- slots, and pet levels/XP.
--
-- The original pet feature stored one row per owner in public.pets
-- (owner_id was the primary key). This migration gives every pet its
-- own id, frees owner_id for multiple rows, and adds the v2 RPCs the
-- pet page uses. The original single-pet RPCs are left in place; the
-- updated client uses the v2 functions for all pet actions.
-- ============================================================

-- ------------------------------------------------------------
-- 1. Habitat capacity on the profile (1 by default, max 3)
-- ------------------------------------------------------------

alter table public.profiles add column if not exists pet_slots integer;
update public.profiles set pet_slots = 1 where pet_slots is null;
alter table public.profiles alter column pet_slots set default 1;
alter table public.profiles alter column pet_slots set not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.profiles'::regclass
      and conname = 'profiles_pet_slots_check'
  ) then
    alter table public.profiles
      add constraint profiles_pet_slots_check check (pet_slots between 1 and 3);
  end if;
end $$;

-- ------------------------------------------------------------
-- 2. Pets: per-pet id + level + XP
-- ------------------------------------------------------------

-- The live project already has this table (the original pet feature
-- was rolled out outside this repo). Defining it here keeps a fresh
-- database from failing at the ALTERs below.
create table if not exists public.pets (
  owner_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  species text not null,
  hunger integer not null default 100,
  happiness integer not null default 100,
  health integer not null default 100,
  is_sick boolean not null default false,
  is_alive boolean not null default true,
  last_fed_at timestamptz,
  last_played_at timestamptz,
  last_tick_at timestamptz not null default now(),
  last_yield_date date,
  died_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (owner_id)
);

alter table public.pets add column if not exists id uuid;
update public.pets set id = gen_random_uuid() where id is null;
alter table public.pets alter column id set default gen_random_uuid();
alter table public.pets alter column id set not null;

alter table public.pets add column if not exists level integer;
update public.pets set level = 1 where level is null or level < 1;
alter table public.pets alter column level set default 1;
alter table public.pets alter column level set not null;

alter table public.pets add column if not exists xp integer;
update public.pets set xp = 0 where xp is null or xp < 0;
alter table public.pets alter column xp set default 0;
alter table public.pets alter column xp set not null;

-- The old table used owner_id as its primary key, which allows only
-- one pet per account. Drop any primary/unique constraint that keys
-- on owner_id so multiple pets can share the same owner.
do $$
declare
  c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.pets'::regclass
      and contype in ('p', 'u')
      and pg_get_constraintdef(oid) ilike '%(owner_id)%'
  loop
    execute format('alter table public.pets drop constraint %I', c.conname);
  end loop;
end $$;

-- Some setups create a plain unique index instead of a constraint.
do $$
declare
  r record;
begin
  for r in
    select indexname
    from pg_indexes
    where schemaname = 'public'
      and tablename = 'pets'
      and indexdef ilike '%unique%'
      and indexdef ilike '%(owner_id)%'
  loop
    execute format('drop index if exists public.%I', r.indexname);
  end loop;
end $$;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.pets'::regclass
      and contype = 'p'
  ) then
    alter table public.pets
      add constraint pets_pkey primary key (id);
  end if;
end $$;

create index if not exists pets_owner_idx on public.pets (owner_id);

-- ------------------------------------------------------------
-- 3. Level helpers
-- ------------------------------------------------------------

create or replace function public.pet_level_for_xp(p_xp integer)
returns integer
language sql
immutable
as $$
  select greatest(
    1,
    floor(sqrt(greatest(coalesce(p_xp, 0), 0)::numeric / 25))::integer + 1
  );
$$;

-- Applies passive decay since the last tick, then returns the fresh
-- row. Kills a pet whose health reaches zero. Internal helper only.
create or replace function public.pet_tick(p_pet_id uuid)
returns public.pets
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pet public.pets;
  v_steps integer;
begin
  select *
  into v_pet
  from public.pets
  where id = p_pet_id
    and owner_id = auth.uid()
  for update;

  if not found then
    raise exception 'Pet not found.';
  end if;

  if not coalesce(v_pet.is_alive, false) then
    return v_pet;
  end if;

  v_steps := least(
    greatest(
      floor(
        extract(epoch from (now() - coalesce(v_pet.last_tick_at, v_pet.created_at, now()))) / 3600
      )::integer,
      0
    ),
    24 * 14
  );

  if v_steps > 0 then
    update public.pets
    set
      hunger = greatest(0, coalesce(hunger, 0) - v_steps * 2),
      happiness = greatest(0, coalesce(happiness, 0) - v_steps * 2),
      health = greatest(0, coalesce(health, 0) - v_steps * (case when is_sick then 3 else 1 end)),
      last_tick_at = coalesce(last_tick_at, created_at, now()) + (v_steps * interval '1 hour')
    where id = v_pet.id
    returning * into v_pet;
  end if;

  -- An empty belly or a lonely heart makes a pet sick. Sickness then
  -- speeds up health decay until medicine is used.
  if (coalesce(v_pet.hunger, 0) <= 0 or coalesce(v_pet.happiness, 0) <= 0)
     and not coalesce(v_pet.is_sick, false) then
    update public.pets
    set is_sick = true
    where id = v_pet.id
    returning * into v_pet;
  end if;

  if coalesce(v_pet.health, 0) <= 0 and coalesce(v_pet.is_alive, false) then
    update public.pets
    set is_alive = false, died_at = coalesce(died_at, now())
    where id = v_pet.id
    returning * into v_pet;
  end if;

  return v_pet;
end;
$$;

-- ------------------------------------------------------------
-- 4. Read + capacity RPCs
-- ------------------------------------------------------------

create or replace function public.get_my_pets()
returns setof public.pets
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  v_pet public.pets;
begin
  -- Tick each pet so decay and deaths are reflected the moment the
  -- page loads, exactly like the original single-pet getter did.
  for r in
    select id
    from public.pets
    where owner_id = auth.uid()
    order by created_at asc nulls last, id asc
  loop
    v_pet := public.pet_tick(r.id);
    return next v_pet;
  end loop;
end;
$$;

create or replace function public.buy_pet_slot()
returns table (pet_slots integer, coins integer, cost integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_slots integer;
  v_coins integer;
  v_cost integer;
begin
  select p.pet_slots, p.coins
  into v_slots, v_coins
  from public.profiles p
  where p.id = auth.uid()
  for update;

  if not found then
    raise exception 'Profile not found.';
  end if;

  v_slots := coalesce(v_slots, 1);
  v_coins := coalesce(v_coins, 0);

  if v_slots >= 3 then
    raise exception 'Your habitat already has all 3 slots.';
  end if;

  v_cost := 100 * v_slots;

  if v_coins < v_cost then
    raise exception 'You need % coins to add a habitat slot.', v_cost;
  end if;

  update public.profiles
  set pet_slots = v_slots + 1,
      coins = v_coins - v_cost
  where id = auth.uid();

  return query select v_slots + 1, v_coins - v_cost, v_cost;
end;
$$;

-- ------------------------------------------------------------
-- 5. Care RPCs (per pet, award XP)
-- ------------------------------------------------------------

create or replace function public.feed_pet_v2(p_pet_id uuid)
returns setof public.pets
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pet public.pets;
  v_coins integer;
  v_xp integer;
begin
  -- Lock the profile before the pet everywhere so care and adoption
  -- requests can't deadlock each other.
  select p.coins into v_coins
  from public.profiles p
  where p.id = auth.uid()
  for update;

  if not found then
    raise exception 'Profile not found.';
  end if;

  if coalesce(v_coins, 0) < 5 then
    raise exception 'Not enough coins — feeding costs 5.';
  end if;

  v_pet := public.pet_tick(p_pet_id);

  if not coalesce(v_pet.is_alive, false) then
    raise exception 'This pet has passed away.';
  end if;

  if coalesce(v_pet.hunger, 0) >= 100 then
    raise exception 'This pet is already full.';
  end if;

  update public.profiles
  set coins = v_coins - 5
  where id = auth.uid();

  v_xp := coalesce(v_pet.xp, 0) + 8;

  update public.pets
  set hunger = least(100, coalesce(hunger, 0) + 25),
      xp = v_xp,
      level = public.pet_level_for_xp(v_xp),
      last_fed_at = now()
  where id = v_pet.id
  returning * into v_pet;

  return next v_pet;
end;
$$;

create or replace function public.play_with_pet_v2(p_pet_id uuid)
returns setof public.pets
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pet public.pets;
  v_coins integer;
  v_xp integer;
begin
  select p.coins into v_coins
  from public.profiles p
  where p.id = auth.uid()
  for update;

  if not found then
    raise exception 'Profile not found.';
  end if;

  if coalesce(v_coins, 0) < 5 then
    raise exception 'Not enough coins — playtime costs 5.';
  end if;

  v_pet := public.pet_tick(p_pet_id);

  if not coalesce(v_pet.is_alive, false) then
    raise exception 'This pet has passed away.';
  end if;

  if coalesce(v_pet.hunger, 0) < 10 then
    raise exception 'Too hungry to play — feed this pet first.';
  end if;

  update public.profiles
  set coins = v_coins - 5
  where id = auth.uid();

  v_xp := coalesce(v_pet.xp, 0) + 10;

  update public.pets
  set hunger = greatest(0, coalesce(hunger, 0) - 8),
      happiness = least(100, coalesce(happiness, 0) + 20),
      xp = v_xp,
      level = public.pet_level_for_xp(v_xp),
      last_played_at = now()
  where id = v_pet.id
  returning * into v_pet;

  return next v_pet;
end;
$$;

create or replace function public.heal_pet_v2(p_pet_id uuid)
returns setof public.pets
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pet public.pets;
  v_coins integer;
  v_xp integer;
begin
  select p.coins into v_coins
  from public.profiles p
  where p.id = auth.uid()
  for update;

  if not found then
    raise exception 'Profile not found.';
  end if;

  if coalesce(v_coins, 0) < 15 then
    raise exception 'Not enough coins — medicine costs 15.';
  end if;

  v_pet := public.pet_tick(p_pet_id);

  if not coalesce(v_pet.is_alive, false) then
    raise exception 'This pet has passed away.';
  end if;

  if not coalesce(v_pet.is_sick, false) then
    raise exception 'This pet is not sick right now.';
  end if;

  update public.profiles
  set coins = v_coins - 15
  where id = auth.uid();

  v_xp := coalesce(v_pet.xp, 0) + 12;

  update public.pets
  set is_sick = false,
      health = least(100, coalesce(health, 0) + 35),
      xp = v_xp,
      level = public.pet_level_for_xp(v_xp)
  where id = v_pet.id
  returning * into v_pet;

  return next v_pet;
end;
$$;

create or replace function public.claim_pet_yield_v2(p_pet_id uuid)
returns table (reward_kind text, amount integer, item_type text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pet public.pets;
  v_amount integer := 0;
  v_item text := null;
  v_kind text := 'coins';
  v_xp integer;
  v_balance integer;
begin
  -- Serialize against adoption/purchases (profile first, then pet).
  select p.coins into v_balance
  from public.profiles p
  where p.id = auth.uid()
  for update;

  if not found then
    raise exception 'Profile not found.';
  end if;

  v_pet := public.pet_tick(p_pet_id);

  if not coalesce(v_pet.is_alive, false) then
    raise exception 'This pet has passed away.';
  end if;

  if v_pet.last_yield_date = current_date then
    raise exception 'This pet already gave you a gift today.';
  end if;

  if coalesce(v_pet.hunger, 0) <= 0 or coalesce(v_pet.happiness, 0) <= 0 then
    raise exception 'Too neglected to produce today — feed and play first.';
  end if;

  v_xp := coalesce(v_pet.xp, 0) + 6;

  update public.pets
  set last_yield_date = current_date,
      xp = v_xp,
      level = public.pet_level_for_xp(v_xp)
  where id = v_pet.id;

  case v_pet.species
    when 'dog' then
      v_kind := 'coins';
      v_amount := 2;
      update public.profiles set coins = coalesce(coins, 0) + v_amount where id = auth.uid();

    when 'cat' then
      v_kind := 'fame';
      v_amount := 2;
      update public.profiles set fame = coalesce(fame, 0) + v_amount where id = auth.uid();

    when 'bunny' then
      v_kind := 'coins';
      v_amount := 1 + floor(random() * 3)::integer;
      update public.profiles set coins = coalesce(coins, 0) + v_amount where id = auth.uid();

    when 'dragon' then
      if random() < 0.5 then
        v_kind := 'item';
        v_item := 'fire';
        insert into public.inventory_items (owner_id, item_type)
        values (auth.uid(), v_item);
      else
        v_kind := 'coins';
        v_amount := 10;
        update public.profiles set coins = coalesce(coins, 0) + v_amount where id = auth.uid();
      end if;

    when 'chick' then
      v_kind := 'item';
      v_item := (array['pettreat', 'pettoy', 'petmedicine', 'clover'])[1 + floor(random() * 4)::integer];
      insert into public.inventory_items (owner_id, item_type)
      values (auth.uid(), v_item);

    else
      v_kind := 'coins';
      v_amount := 2;
      update public.profiles set coins = coalesce(coins, 0) + v_amount where id = auth.uid();
  end case;

  return query select v_kind, v_amount, v_item;
end;
$$;

-- ------------------------------------------------------------
-- 6. Adoption + release (per pet)
-- ------------------------------------------------------------

create or replace function public.adopt_pet_v2(p_name text, p_species text)
returns setof public.pets
language plpgsql
security definer
set search_path = public
as $$
declare
  v_slots integer;
  v_coins integer;
  v_has_adopted boolean;
  v_alive integer;
  v_cost integer;
  v_pet public.pets;
begin
  if p_name is null or length(btrim(p_name)) < 1 or length(btrim(p_name)) > 20 then
    raise exception 'Name must be between 1 and 20 characters.';
  end if;

  if p_species is null or p_species not in ('dog', 'cat', 'bunny', 'dragon', 'chick') then
    raise exception 'Unknown pet species.';
  end if;

  select coalesce(p.pet_slots, 1),
         coalesce(p.coins, 0),
         coalesce(p.has_adopted_pet, false)
  into v_slots, v_coins, v_has_adopted
  from public.profiles p
  where p.id = auth.uid()
  for update;

  if not found then
    raise exception 'Profile not found.';
  end if;

  select count(*) into v_alive
  from public.pets
  where owner_id = auth.uid()
    and is_alive;

  if v_alive >= v_slots then
    raise exception 'Your habitat is full. Expand it to adopt more companions.';
  end if;

  v_cost := case when v_has_adopted then 10 else 0 end;

  if v_cost > 0 and v_coins < v_cost then
    raise exception 'You need % coins to adopt another companion.', v_cost;
  end if;

  update public.profiles
  set coins = v_coins - v_cost,
      has_adopted_pet = true
  where id = auth.uid();

  -- Memorial pets don't occupy a habitat slot; clear them out as the
  -- new companion moves in (only after the capacity check passes).
  delete from public.pets
  where owner_id = auth.uid()
    and not is_alive;

  insert into public.pets (
    owner_id, name, species, hunger, happiness, health,
    is_sick, is_alive, last_fed_at, last_tick_at, level, xp, created_at
  )
  values (
    auth.uid(), btrim(p_name), p_species, 80, 80, 100,
    false, true, now(), now(), 1, 0, now()
  )
  returning * into v_pet;

  return next v_pet;
end;
$$;

create or replace function public.abandon_pet_v2(p_pet_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted integer;
begin
  delete from public.pets
  where id = p_pet_id
    and owner_id = auth.uid();

  get diagnostics v_deleted = row_count;

  if v_deleted = 0 then
    raise exception 'Pet not found.';
  end if;
end;
$$;

-- ------------------------------------------------------------
-- 7. Normalise existing levels + grants
-- ------------------------------------------------------------

update public.pets
set level = public.pet_level_for_xp(coalesce(xp, 0))
where level is distinct from public.pet_level_for_xp(coalesce(xp, 0));

revoke all on function public.pet_level_for_xp(integer) from public, anon;
revoke all on function public.pet_tick(uuid) from public, anon, authenticated;

revoke all on function public.get_my_pets() from public, anon;
revoke all on function public.buy_pet_slot() from public, anon;
revoke all on function public.feed_pet_v2(uuid) from public, anon;
revoke all on function public.play_with_pet_v2(uuid) from public, anon;
revoke all on function public.heal_pet_v2(uuid) from public, anon;
revoke all on function public.claim_pet_yield_v2(uuid) from public, anon;
revoke all on function public.adopt_pet_v2(text, text) from public, anon;
revoke all on function public.abandon_pet_v2(uuid) from public, anon;

grant execute on function public.get_my_pets() to authenticated;
grant execute on function public.buy_pet_slot() to authenticated;
grant execute on function public.feed_pet_v2(uuid) to authenticated;
grant execute on function public.play_with_pet_v2(uuid) to authenticated;
grant execute on function public.heal_pet_v2(uuid) to authenticated;
grant execute on function public.claim_pet_yield_v2(uuid) to authenticated;
grant execute on function public.adopt_pet_v2(text, text) to authenticated;
grant execute on function public.abandon_pet_v2(uuid) to authenticated;
