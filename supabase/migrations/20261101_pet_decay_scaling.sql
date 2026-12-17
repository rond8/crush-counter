-- ============================================================
-- Pets: slower stat decay as a pet levels up
--
-- The original tick decayed hunger, happiness and health every hour,
-- no matter how bonded the pet was. Higher-level companions are now
-- more self-sufficient: the interval between decay ticks grows with
-- level, so a level 15 pet loses stats roughly three times slower.
--
--   level  1-9   -> tick every 1 hour   (baseline)
--   level 10-14  -> tick every 2 hours
--   level 15+    -> tick every 3 hours
--
-- Fractional slowdowns are rounded to a whole number of hours, which
-- keeps every stat an integer and avoids losing partial ticks when the
-- page is opened often.
-- ============================================================

create or replace function public.pet_tick(p_pet_id uuid)
returns public.pets
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pet public.pets;
  v_slowdown numeric;
  v_interval integer;
  v_hours integer;
  v_ticks integer;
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

  -- Each level past 1 stretches the decay interval. The 0.35 floor
  -- caps the benefit so very high levels still need some care.
  v_slowdown := greatest(0.35, 1 - 0.045 * (greatest(1, coalesce(v_pet.level, 1)) - 1));
  v_interval := greatest(1, round(1 / v_slowdown)::integer);

  v_hours := least(
    greatest(
      floor(
        extract(epoch from (now() - coalesce(v_pet.last_tick_at, v_pet.created_at, now()))) / 3600
      )::integer,
      0
    ),
    24 * 14
  );

  v_ticks := v_hours / v_interval;

  if v_ticks > 0 then
    update public.pets
    set
      hunger = greatest(0, coalesce(hunger, 0) - v_ticks * 2),
      happiness = greatest(0, coalesce(happiness, 0) - v_ticks * 2),
      health = greatest(0, coalesce(health, 0) - v_ticks * (case when is_sick then 3 else 1 end)),
      last_tick_at = coalesce(last_tick_at, created_at, now())
        + (v_ticks * v_interval) * interval '1 hour'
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

revoke all on function public.pet_tick(uuid) from public, anon, authenticated;
