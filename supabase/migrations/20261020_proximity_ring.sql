-- Proximity ring: phone rings when a secret admirer is physically near —
-- while the app is open only. Opt-in. Every 60s the open app pings GPS (rounded
-- to ~110 m); the RPC compares coordinates with admirers' fresh locations
-- (500 m radius, 15-minute freshness) and reports hits. No pushes, no
-- background work: both sides must be inside the app for a ring.
-- Run this in the Supabase SQL Editor. Safe to re-run.

-- 1. Opt-in preference on profiles.
alter table public.profiles
  add column if not exists proximity_alerts_enabled boolean not null default false;

-- 2. Fresh device locations (rounded client-side before upload).
create table if not exists public.user_locations (
  user_id uuid primary key references auth.users (id) on delete cascade,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  updated_at timestamptz not null default now()
);

alter table public.user_locations enable row level security;
revoke all on public.user_locations from public, anon, authenticated;
grant select on public.user_locations to authenticated;

-- 3. push_tokens (client registers FCM tokens with onConflict 'token').
create table if not exists public.push_tokens (
  token text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  platform text,
  updated_at timestamptz not null default now()
);
create index if not exists push_tokens_user_idx on public.push_tokens (user_id);

alter table public.push_tokens enable row level security;
drop policy if exists "Users can view their own push tokens" on public.push_tokens;
create policy "Users can view their own push tokens"
  on public.push_tokens for select
  using (auth.uid() = user_id);
drop policy if exists "Users can insert their own push tokens" on public.push_tokens;
create policy "Users can insert their own push tokens"
  on public.push_tokens for insert
  with check (auth.uid() = user_id);
drop policy if exists "Users can update their own push tokens" on public.push_tokens;
create policy "Users can update their own push tokens"
  on public.push_tokens for update
  using (auth.uid() = user_id);

-- 4. Distance helper (meters, haversine). Immutable + pure params.
create or replace function public._haversine_m(
  p_lat1 double precision, p_lng1 double precision,
  p_lat2 double precision, p_lng2 double precision
)
returns double precision
language sql
immutable
as $$
  select 6371000 * 2 * asin(sqrt(
    power(sin(radians(p_lat2 - p_lat1) / 2), 2) +
    cos(radians(p_lat1)) * cos(radians(p_lat2)) *
    power(sin(radians(p_lng2 - p_lng1) / 2), 2)
  ));
$$;

-- 5. Toggle the feature. Turning it off wipes the device location.
create or replace function public.set_proximity_alerts(p_enabled boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;
  if p_enabled is null then
    raise exception 'Enabled flag required';
  end if;

  update public.profiles
  set proximity_alerts_enabled = p_enabled
  where id = me;

  if not p_enabled then
    delete from public.user_locations where user_id = me;
  end if;
end;
$$;

-- 6. Ping: store my rounded coordinates, then check whether any admirer
--    (someone whose crush is me) inside the radius has a fresh location.
--    Returns the count; the client rings when it is > 0.
--    Constants: RADIUS 500 m, LOCATION FRESHNESS 15 min.
create or replace function public.update_my_location(p_lat double precision, p_lng double precision)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  v_lat double precision := round(p_lat::numeric, 3)::double precision;
  v_lng double precision := round(p_lng::numeric, 3)::double precision;
  admirers_nearby integer := 0;
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;
  if p_lat is null or p_lng is null
     or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'Invalid coordinates';
  end if;
  if not exists (select 1 from profiles where id = me and proximity_alerts_enabled) then
    return json_build_object('admirers_nearby', 0, 'disabled', true);
  end if;

  -- Housekeeping: forget stale devices (privacy).
  delete from public.user_locations where updated_at < now() - interval '24 hours';

  insert into public.user_locations (user_id, lat, lng, updated_at)
  values (me, v_lat, v_lng, now())
  on conflict (user_id) do update set lat = excluded.lat, lng = excluded.lng, updated_at = now();

  -- My admirers, opted in, with a fresh location within the radius.
  select count(*)::integer into admirers_nearby
  from public.crushes c
  join public.profiles tp on tp.id = me
  join public.user_locations ul on ul.user_id = c.sender_id
  where c.target_username = tp.username
    and ul.updated_at > now() - interval '15 minutes'
    and public._haversine_m(v_lat, v_lng, ul.lat, ul.lng) <= 500
    and c.sender_id <> me
    and exists (select 1 from profiles ap where ap.id = c.sender_id and ap.proximity_alerts_enabled);

  return json_build_object('admirers_nearby', admirers_nearby);
end;
$$;

revoke all on function public.set_proximity_alerts(boolean) from public, anon;
revoke all on function public.update_my_location(double precision, double precision) from public, anon;
grant execute on function public.set_proximity_alerts(boolean) to authenticated;
grant execute on function public.update_my_location(double precision, double precision) to authenticated;
