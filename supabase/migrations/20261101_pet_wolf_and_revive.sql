-- ============================================================
-- Pets: wolf fame heists + rewarded-ad revival
--
-- 1. Wolves get a once-a-day "fame heist": pick a username and the
--    wolf sniffs out some of their fame. The victim is notified.
-- 2. A companion that has passed away can be brought back by
--    watching a rewarded ad (the client only calls this after the ad
--    SDK reports a completed view; the same trust model as the other
--    claim_ad_reward rewards).
-- ============================================================

-- ------------------------------------------------------------
-- 1. New columns
-- ------------------------------------------------------------
alter table public.pets add column if not exists last_fame_steal_date date;
alter table public.pets add column if not exists last_revive_date date;

-- ------------------------------------------------------------
-- 2. Adoption accepts wolves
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

  if p_species is null or p_species not in ('dog', 'cat', 'bunny', 'dragon', 'chick', 'wolf') then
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

-- ------------------------------------------------------------
-- 3. Wolf fame heist
-- ------------------------------------------------------------
create or replace function public.steal_fame_with_wolf(
  p_pet_id uuid,
  p_target_username text
)
returns table (
  stolen integer,
  my_fame integer,
  target_fame integer,
  target_username text
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_pet public.pets;
  v_target public.profiles;
  v_username text := lower(trim(coalesce(p_target_username, '')));
  v_my_name text;
  v_amount integer;
  v_my_fame integer;
  v_target_fame integer;
  v_xp integer;
begin
  if v_me is null then
    raise exception 'Not authenticated.';
  end if;

  if v_username = '' then
    raise exception 'Enter the username of the rival you want to hunt.';
  end if;

  v_pet := public.pet_tick(p_pet_id);

  if not coalesce(v_pet.is_alive, false) then
    raise exception 'This pet has passed away.';
  end if;

  if v_pet.species <> 'wolf' then
    raise exception 'Only a wolf can hunt for fame.';
  end if;

  if coalesce(v_pet.is_sick, false) then
    raise exception 'Your wolf is sick and needs medicine before it can hunt.';
  end if;

  if coalesce(v_pet.hunger, 0) <= 0 or coalesce(v_pet.happiness, 0) <= 0 then
    raise exception 'Your wolf is too neglected to hunt. Feed and play with it first.';
  end if;

  if v_pet.last_fame_steal_date = current_date then
    raise exception 'Your wolf already hunted today. Come back tomorrow.';
  end if;

  select * into v_target
  from public.profiles
  where username = v_username
  for update;

  if not found then
    raise exception 'No user named @% was found.', v_username;
  end if;

  if v_target.id = v_me then
    raise exception 'Your wolf cannot hunt its own household.';
  end if;

  select username into v_my_name
  from public.profiles
  where id = v_me;

  if coalesce(v_target.fame, 0) <= 0 then
    raise exception '@% has no fame to steal right now.', v_username;
  end if;

  -- Level-scaled heist: 2 to 4 fame at level 1, growing to ~10 at
  -- high levels, and never more than the target currently has.
  v_amount := least(
    coalesce(v_target.fame, 0),
    least(10, 2 + (greatest(1, coalesce(v_pet.level, 1)) / 4) + floor(random() * 3)::integer)
  );

  update public.profiles
  set fame = greatest(0, coalesce(fame, 0) - v_amount)
  where id = v_target.id
  returning fame into v_target_fame;

  update public.profiles
  set fame = coalesce(fame, 0) + v_amount
  where id = v_me
  returning fame into v_my_fame;

  v_xp := coalesce(v_pet.xp, 0) + 8;

  update public.pets
  set xp = v_xp,
      level = public.pet_level_for_xp(v_xp),
      last_fame_steal_date = current_date
  where id = v_pet.id;

  insert into public.notifications (recipient_id, type, title, body, link)
  values (
    v_target.id,
    'fame_loss',
    'A wolf hunted your fame',
    format('@%s''s wolf stole %s fame from you. Send a wolf of your own to get it back.', v_my_name, v_amount),
    '/leaderboard'
  );

  return query select v_amount, v_my_fame, v_target_fame, v_target.username;
end;
$$;

-- ------------------------------------------------------------
-- 4. Rewarded-ad revival
-- ------------------------------------------------------------
create or replace function public.revive_pet_with_ad(p_pet_id uuid)
returns setof public.pets
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pet public.pets;
  v_slots integer;
  v_alive integer;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated.';
  end if;

  select *
  into v_pet
  from public.pets
  where id = p_pet_id
    and owner_id = auth.uid()
  for update;

  if not found then
    raise exception 'Pet not found.';
  end if;

  if coalesce(v_pet.is_alive, false) then
    raise exception 'This companion is already awake.';
  end if;

  if v_pet.last_revive_date = current_date then
    raise exception 'You already brought this companion back today. Try again tomorrow.';
  end if;

  -- A revived companion needs a free habitat slot, just like a new
  -- adoption. Locking the profile keeps two revives racing for the last
  -- slot from both succeeding.
  select coalesce(pet_slots, 1)
  into v_slots
  from public.profiles
  where id = auth.uid()
  for update;

  if not found then
    raise exception 'Profile not found.';
  end if;

  select count(*) into v_alive
  from public.pets
  where owner_id = auth.uid()
    and is_alive;

  if v_alive >= v_slots then
    raise exception 'Your habitat is full. Free a slot before bringing this companion back.';
  end if;

  update public.pets
  set is_alive = true,
      is_sick = false,
      health = 45,
      hunger = greatest(40, coalesce(hunger, 0)),
      happiness = greatest(40, coalesce(happiness, 0)),
      died_at = null,
      last_tick_at = now(),
      last_revive_date = current_date
  where id = v_pet.id
  returning * into v_pet;

  return next v_pet;
end;
$$;

-- ------------------------------------------------------------
-- 5. Grants
-- ------------------------------------------------------------
revoke all on function public.adopt_pet_v2(text, text) from public, anon;
revoke all on function public.steal_fame_with_wolf(uuid, text) from public, anon;
revoke all on function public.revive_pet_with_ad(uuid) from public, anon;

grant execute on function public.adopt_pet_v2(text, text) to authenticated;
grant execute on function public.steal_fame_with_wolf(uuid, text) to authenticated;
grant execute on function public.revive_pet_with_ad(uuid) to authenticated;
