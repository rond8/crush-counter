-- =========================================================
-- Living Flag (reputation) — v1
--
-- Run this in the Supabase SQL Editor. Safe to re-run.
--
-- Every profile owns one slowly-turning flag. Its score (0-100) is
-- moved by Green/Red Flags received from other users, decays 1 point
-- per day towards 50, and maps to five visual tiers.
--
-- Notes for this app:
--   * The app is React + Capacitor, so there is no Kotlin WorkManager.
--     Decay is scheduled server-side with pg_cron (when available) AND
--     caught up lazily every time a flag score is read/opened. The
--     lazy catch-up means decay still works on projects without pg_cron.
--   * "users" in the spec maps to the existing public.profiles table.
--   * Shield items already exist in inventory_items (item_type = 'shield')
--     and are consumed automatically when sending a Red Flag.
-- =========================================================

-- ---------------------------------------------------------
-- 1. Score + colour on profiles
-- ---------------------------------------------------------
alter table public.profiles
  add column if not exists flag_score integer not null default 50,
  add column if not exists flag_color text not null default 'neutral',
  add column if not exists flag_updated_at timestamptz not null default now(),
  add column if not exists flag_decayed_at timestamptz not null default now(),
  add column if not exists flag_ad_credits integer not null default 0;

update public.profiles set flag_score = 50 where flag_score is null;
update public.profiles set flag_color = 'neutral' where flag_color is null;

alter table public.profiles drop constraint if exists profiles_flag_score_check;
alter table public.profiles add constraint profiles_flag_score_check
  check (flag_score between 0 and 100);

alter table public.profiles drop constraint if exists profiles_flag_color_check;
alter table public.profiles add constraint profiles_flag_color_check
  check (flag_color in ('full_red', 'half_red', 'neutral', 'half_green', 'full_green'));

-- ---------------------------------------------------------
-- 2. Flags + flag reports
-- ---------------------------------------------------------
create table if not exists public.flags (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references auth.users (id) on delete cascade,
  receiver_id uuid not null references auth.users (id) on delete cascade,
  type text not null check (type in ('green', 'red')),
  tag text not null check (tag in (
    'loyal', 'funny', 'good_listener', 'kind', 'honest',
    'dry_texter', 'ghosts', 'plays_games', 'rude', 'selfish'
  )),
  created_at timestamptz not null default now(),
  is_anonymous boolean not null default true,
  is_paid boolean not null default false,
  coins_spent integer not null default 0,
  via_ad boolean not null default false,
  shield_used boolean not null default false,
  score_delta integer not null default 0,
  report_count integer not null default 0,
  is_hidden boolean not null default false,
  constraint flags_no_self check (sender_id <> receiver_id),
  constraint flags_tag_matches_type check (
    (type = 'green' and tag in ('loyal', 'funny', 'good_listener', 'kind', 'honest'))
    or
    (type = 'red' and tag in ('dry_texter', 'ghosts', 'plays_games', 'rude', 'selfish'))
  )
);

create index if not exists flags_receiver_idx on public.flags (receiver_id, created_at desc);
create index if not exists flags_sender_receiver_idx on public.flags (sender_id, receiver_id, created_at desc);
create index if not exists flags_sender_day_idx on public.flags (sender_id, created_at desc);

create table if not exists public.flag_reports (
  id uuid primary key default gen_random_uuid(),
  flag_id uuid not null references public.flags (id) on delete cascade,
  reporter_id uuid not null references auth.users (id) on delete cascade,
  reason text not null,
  details text,
  created_at timestamptz not null default now(),
  constraint flag_reports_one_per_user unique (flag_id, reporter_id)
);

create index if not exists flag_reports_flag_idx on public.flag_reports (flag_id);

alter table public.flags enable row level security;
alter table public.flag_reports enable row level security;

drop policy if exists "Admins can view flags" on public.flags;
create policy "Admins can view flags"
  on public.flags for select
  using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin));

drop policy if exists "Admins can view flag reports" on public.flag_reports;
create policy "Admins can view flag reports"
  on public.flag_reports for select
  using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin));

drop policy if exists "Reporters can view their flag reports" on public.flag_reports;
create policy "Reporters can view their flag reports"
  on public.flag_reports for select
  using (auth.uid() = reporter_id);

revoke all on public.flags from public, anon, authenticated;
revoke all on public.flag_reports from public, anon, authenticated;
grant select on public.flags to authenticated;
grant select on public.flag_reports to authenticated;

-- ---------------------------------------------------------
-- 3. Colour mapping
-- ---------------------------------------------------------
create or replace function public.flag_color_for_score(p_score integer)
returns text
language sql
immutable
as $$
  select case
    when coalesce(p_score, 50) <= 25 then 'full_red'
    when p_score <= 40 then 'half_red'
    when p_score <= 60 then 'neutral'
    when p_score <= 85 then 'half_green'
    else 'full_green'
  end;
$$;

update public.profiles set flag_color = public.flag_color_for_score(flag_score);

-- ---------------------------------------------------------
-- 4. Daily decay (1 point towards 50 per 24h without a flag)
-- ---------------------------------------------------------
create or replace function public.apply_flag_decay(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_score integer;
  v_decayed_at timestamptz;
  v_days integer;
  v_new integer;
  v_old_color text;
  v_new_color text;
begin
  if p_user_id is null then
    return;
  end if;

  select flag_score, flag_decayed_at
    into v_score, v_decayed_at
    from public.profiles
   where id = p_user_id;

  if v_score is null then
    return;
  end if;

  if v_decayed_at is null then
    update public.profiles set flag_decayed_at = now() where id = p_user_id;
    return;
  end if;

  v_days := floor(extract(epoch from (now() - v_decayed_at)) / 86400)::integer;
  if v_days <= 0 then
    return;
  end if;

  if v_score = 50 then
    update public.profiles
       set flag_decayed_at = flag_decayed_at + (v_days || ' days')::interval
     where id = p_user_id;
    return;
  end if;

  v_new := case
    when v_score > 50 then greatest(50, v_score - v_days)
    else least(50, v_score + v_days)
  end;

  v_old_color := public.flag_color_for_score(v_score);
  v_new_color := public.flag_color_for_score(v_new);

  update public.profiles
     set flag_score = v_new,
         flag_color = v_new_color,
         flag_decayed_at = flag_decayed_at + (v_days || ' days')::interval,
         flag_updated_at = now()
   where id = p_user_id;

  -- Only notify on the crossing out of green, so users don't get a
  -- notification every single day they stay in the neutral zone.
  if v_old_color in ('half_green', 'full_green') and v_new <= 60 then
    insert into public.notifications (recipient_id, type, title, body, link)
    values (
      p_user_id,
      'flag',
      'Your flag is fading to yellow...',
      'Get a Green Flag to stay green!',
      '/profile'
    );
  end if;
end;
$$;

create or replace function public.decay_flag_scores()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
begin
  for r in
    select id from public.profiles
     where flag_decayed_at <= now() - interval '1 day'
  loop
    perform public.apply_flag_decay(r.id);
  end loop;
end;
$$;

revoke all on function public.apply_flag_decay(uuid) from public, anon, authenticated;
revoke all on function public.decay_flag_scores() from public, anon, authenticated;

-- Schedule the server-side daily pass when pg_cron is available.
-- If it isn't, the lazy catch-up in get_flag_score() still applies decay.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    begin
      execute 'create extension if not exists pg_cron';
      execute $cron$
        select cron.unschedule('living-flag-daily-decay')
        where exists (select 1 from cron.job where jobname = 'living-flag-daily-decay')
      $cron$;
      execute $cron$
        select cron.schedule(
          'living-flag-daily-decay',
          '17 0 * * *',
          'select public.decay_flag_scores();'
        )
      $cron$;
    exception when others then
      -- pg_cron may be unavailable or restricted on shared projects.
      raise notice 'Living flag cron schedule skipped: %', sqlerrm;
    end;
  end if;
end;
$$;

-- ---------------------------------------------------------
-- 5. Reading scores
-- ---------------------------------------------------------
create or replace function public.get_flag_score(p_user_id uuid default null)
returns table(
  user_id uuid,
  score integer,
  color text,
  green_count integer,
  red_count integer,
  updated_at timestamptz,
  next_decay_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_target uuid := coalesce(p_user_id, auth.uid());
begin
  if v_target is null then
    raise exception 'Not authenticated';
  end if;

  perform public.apply_flag_decay(v_target);

  return query
  select
    p.id,
    p.flag_score,
    p.flag_color,
    coalesce((select count(*)::integer from public.flags f
               where f.receiver_id = p.id and f.type = 'green' and not f.is_hidden), 0),
    coalesce((select count(*)::integer from public.flags f
               where f.receiver_id = p.id and f.type = 'red' and not f.is_hidden), 0),
    p.flag_updated_at,
    p.flag_decayed_at + interval '1 day'
  from public.profiles p
  where p.id = v_target;
end;
$$;

create or replace function public.get_my_flag_score()
returns table(
  user_id uuid,
  score integer,
  color text,
  green_count integer,
  red_count integer,
  updated_at timestamptz,
  next_decay_at timestamptz
)
language sql
security definer
set search_path = public
as $$
  select * from public.get_flag_score(auth.uid());
$$;

create or replace function public.get_flag_usage()
returns table(
  coins integer,
  green_free_used boolean,
  red_free_used boolean,
  ad_credits integer,
  shield_count integer
)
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

  return query
  select
    p.coins,
    exists (select 1 from public.flags f
             where f.sender_id = me and f.type = 'green' and not f.is_paid
               and f.created_at >= date_trunc('day', now())),
    exists (select 1 from public.flags f
             where f.sender_id = me and f.type = 'red' and not f.is_paid
               and f.created_at >= date_trunc('day', now())),
    p.flag_ad_credits,
    coalesce((select count(*)::integer from public.inventory_items i
               where i.owner_id = me and i.item_type = 'shield' and i.used_at is null), 0)
  from public.profiles p
  where p.id = me;
end;
$$;

-- History is RPC-only so anonymous senders are never leaked by a
-- direct table select.
create or replace function public.get_flag_history(p_user_id uuid default null, p_limit integer default 50)
returns table(
  id uuid,
  type text,
  tag text,
  created_at timestamptz,
  is_anonymous boolean,
  is_hidden boolean,
  report_count integer,
  sender_username text,
  receiver_username text,
  score_delta integer,
  sender_flag_color text
)
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  v_target uuid := coalesce(p_user_id, auth.uid());
  v_is_admin boolean := exists (select 1 from public.profiles p where p.id = me and p.is_admin);
  v_limit integer := greatest(1, least(coalesce(p_limit, 50), 100));
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;
  if v_target is null then
    raise exception 'No user selected';
  end if;

  perform public.apply_flag_decay(v_target);

  return query
  select
    f.id,
    f.type,
    f.tag,
    f.created_at,
    f.is_anonymous,
    f.is_hidden,
    f.report_count,
    case
      when f.is_anonymous and f.sender_id <> me then null
      else sp.username
    end as sender_username,
    rp.username as receiver_username,
    f.score_delta,
    sp.flag_color as sender_flag_color
  from public.flags f
  join public.profiles sp on sp.id = f.sender_id
  join public.profiles rp on rp.id = f.receiver_id
  where (f.receiver_id = v_target or (v_is_admin and f.sender_id = v_target))
    and (not f.is_hidden or v_is_admin)
  order by f.created_at desc
  limit v_limit;
end;
$$;

-- ---------------------------------------------------------
-- 6. Sending a flag
-- ---------------------------------------------------------
create or replace function public.send_flag(
  p_receiver_id uuid,
  p_type text,
  p_tag text,
  p_is_anonymous boolean default true,
  p_use_ad boolean default false
)
returns table(
  flag_id uuid,
  new_score integer,
  new_color text,
  score_delta integer,
  cost integer,
  used_free boolean,
  used_shield boolean,
  used_ad boolean
)
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  v_type text := lower(trim(coalesce(p_type, '')));
  v_tag text := lower(trim(coalesce(p_tag, '')));
  v_sender_score integer;
  v_sender_name text;
  v_receiver_score integer;
  v_receiver_name text;
  v_coins integer;
  v_new integer;
  v_delta integer;
  v_cost integer := 0;
  v_used_free boolean := false;
  v_is_paid boolean := false;
  v_shield_item uuid;
  v_used_shield boolean := false;
  v_used_ad boolean := false;
  v_credits integer;
  v_green_used boolean;
  v_red_used boolean;
  v_flag_id uuid;
  v_tag_label text;
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;
  if p_receiver_id is null then
    raise exception 'Pick someone to flag';
  end if;
  if p_receiver_id = me then
    raise exception 'You cannot flag yourself';
  end if;
  if v_type not in ('green', 'red') then
    raise exception 'Invalid flag type';
  end if;

  if v_tag not in ('loyal', 'funny', 'good_listener', 'kind', 'honest',
                   'dry_texter', 'ghosts', 'plays_games', 'rude', 'selfish') then
    raise exception 'Invalid flag tag';
  end if;
  if not (
    (v_type = 'green' and v_tag in ('loyal', 'funny', 'good_listener', 'kind', 'honest'))
    or
    (v_type = 'red' and v_tag in ('dry_texter', 'ghosts', 'plays_games', 'rude', 'selfish'))
  ) then
    raise exception 'That tag does not match the flag type';
  end if;

  perform public.apply_flag_decay(me);
  perform public.apply_flag_decay(p_receiver_id);

  select p.flag_score, p.coins, p.username
    into v_sender_score, v_coins, v_sender_name
    from public.profiles p where p.id = me;

  select p.flag_score, p.username
    into v_receiver_score, v_receiver_name
    from public.profiles p where p.id = p_receiver_id;

  if v_sender_score is null then
    raise exception 'Your profile could not be found';
  end if;
  if v_receiver_score is null then
    raise exception 'That user does not exist';
  end if;

  -- One sender can only affect one receiver once per 72 hours.
  if exists (
    select 1 from public.flags f
     where f.sender_id = me
       and f.receiver_id = p_receiver_id
       and f.created_at > now() - interval '72 hours'
  ) then
    raise exception 'You already flagged this person in the last 72 hours';
  end if;

  -- 1 free Green + 1 free Red per user per day, then 5 coins each.
  select
    exists (select 1 from public.flags f
             where f.sender_id = me and f.type = 'green' and not f.is_paid
               and f.created_at >= date_trunc('day', now())),
    exists (select 1 from public.flags f
             where f.sender_id = me and f.type = 'red' and not f.is_paid
               and f.created_at >= date_trunc('day', now()))
    into v_green_used, v_red_used;

  if (v_type = 'green' and v_green_used) or (v_type = 'red' and v_red_used) then
    if coalesce(v_coins, 0) < 5 then
      raise exception 'This extra flag costs 5 coins, but you only have %', coalesce(v_coins, 0);
    end if;
    v_cost := 5;
    v_is_paid := true;
  else
    v_used_free := true;
  end if;

  -- Red flags always need protection: a Shield item, or a rewarded ad.
  if v_type = 'red' then
    select i.id into v_shield_item
      from public.inventory_items i
     where i.owner_id = me
       and i.item_type = 'shield'
       and i.used_at is null
     order by i.acquired_at asc
     limit 1;

    if v_shield_item is not null then
      update public.inventory_items set used_at = now() where id = v_shield_item;
      v_used_shield := true;
    else
      select p.flag_ad_credits into v_credits from public.profiles p where p.id = me;
      if p_use_ad and coalesce(v_credits, 0) > 0 then
        update public.profiles
           set flag_ad_credits = flag_ad_credits - 1
         where id = me;
        v_used_ad := true;
      else
        raise exception 'A Red Flag needs a Shield from the shop or a rewarded ad';
      end if;
    end if;
  end if;

  if v_cost > 0 then
    update public.profiles set coins = coins - v_cost where id = me;
  end if;

  v_delta := case
    when v_type = 'green' then 2
    when v_sender_score < 30 then -1   -- low-reputation senders have less power
    else -3
  end;

  v_new := greatest(0, least(100, v_receiver_score + v_delta));
  v_delta := v_new - v_receiver_score; -- real delta after clamping

  update public.profiles
     set flag_score = v_new,
         flag_color = public.flag_color_for_score(v_new),
         flag_updated_at = now(),
         flag_decayed_at = now()
   where id = p_receiver_id;

  insert into public.flags (
    sender_id, receiver_id, type, tag, is_anonymous, is_paid,
    coins_spent, via_ad, shield_used, score_delta
  )
  values (
    me, p_receiver_id, v_type, v_tag, coalesce(p_is_anonymous, true), v_is_paid,
    v_cost, v_used_ad, v_used_shield, v_delta
  )
  returning id into v_flag_id;

  v_tag_label := replace(v_tag, '_', ' ');

  insert into public.notifications (recipient_id, type, title, body, link)
  values (
    p_receiver_id,
    'flag',
    case when v_type = 'green' then '💚 You received a Green Flag' else '🚩 You received a Red Flag' end,
    (case when coalesce(p_is_anonymous, true) then 'Someone' else '@' || v_sender_name end)
      || ' flagged you as ' || v_tag_label || '.',
    '/profile'
  );

  -- Celebrate crossing into FULL GREEN exactly once.
  if v_new >= 86 and v_receiver_score < 86 and v_type = 'green' then
    insert into public.notifications (recipient_id, type, title, body, link)
    values (
      p_receiver_id,
      'flag',
      "You turned FULL GREEN! You're top 5% in your area!",
      'Your Living Flag reached ' || v_new || '%. Keep it glowing.',
      '/profile'
    );
  end if;

  return query
  select v_flag_id, v_new, public.flag_color_for_score(v_new), v_delta,
         v_cost, v_used_free, v_used_shield, v_used_ad;
end;
$$;

-- ---------------------------------------------------------
-- 7. Reporting a flag (3 reports = auto-hide for review)
-- ---------------------------------------------------------
create or replace function public.report_flag(
  p_flag_id uuid,
  p_reason text,
  p_details text default null
)
returns table(report_count integer, hidden boolean)
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  v_sender uuid;
  v_receiver uuid;
  v_inserted boolean := false;
  v_count integer;
  v_hidden boolean;
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;
  if trim(coalesce(p_reason, '')) = '' then
    raise exception 'A reason is required';
  end if;

  select f.sender_id, f.receiver_id, f.report_count, f.is_hidden
    into v_sender, v_receiver, v_count, v_hidden
    from public.flags f
   where f.id = p_flag_id;

  if v_sender is null then
    raise exception 'Flag not found';
  end if;
  if v_sender = me then
    raise exception 'You cannot report your own flag';
  end if;

  insert into public.flag_reports (flag_id, reporter_id, reason, details)
  values (p_flag_id, me, trim(p_reason), nullif(trim(coalesce(p_details, '')), ''))
  on conflict (flag_id, reporter_id) do nothing;

  if found then
    v_inserted := true;
  end if;

  if v_inserted then
    update public.flags f
       set report_count = f.report_count + 1,
           is_hidden = (f.report_count + 1) >= 3
     where f.id = p_flag_id
     returning f.report_count, f.is_hidden into v_count, v_hidden;
  end if;

  return query select coalesce(v_count, 0), coalesce(v_hidden, false);
end;
$$;

-- ---------------------------------------------------------
-- 8. Ad credits for Red Flags
-- ---------------------------------------------------------
-- Extend the existing rewarded-ad claim with a 'flag' reward type.
-- The reward is stored as a credit, then consumed by send_flag().
create or replace function public.claim_ad_reward(p_reward_type text)
returns table(new_coins integer, new_free_spins integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  daily_cap constant integer := 5;
  coin_reward constant integer := 5;
  today_count integer;
  last_date date;
  coins_out integer;
  spins_out integer;
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;
  if p_reward_type not in ('coins', 'spin', 'flag') then
    raise exception 'Invalid reward type';
  end if;

  select ad_rewards_today, ad_rewards_date into today_count, last_date
    from public.profiles where id = me;
  if last_date is null or last_date < current_date then
    today_count := 0;
  end if;
  if today_count >= daily_cap then
    raise exception 'Daily ad reward limit reached — try again tomorrow';
  end if;

  if p_reward_type = 'coins' then
    update public.profiles
       set coins = coins + coin_reward,
           ad_rewards_today = today_count + 1,
           ad_rewards_date = current_date
     where id = me
     returning coins, ad_free_spins into coins_out, spins_out;
  elsif p_reward_type = 'spin' then
    update public.profiles
       set ad_free_spins = ad_free_spins + 1,
           ad_rewards_today = today_count + 1,
           ad_rewards_date = current_date
     where id = me
     returning coins, ad_free_spins into coins_out, spins_out;
  else
    update public.profiles
       set flag_ad_credits = flag_ad_credits + 1,
           ad_rewards_today = today_count + 1,
           ad_rewards_date = current_date
     where id = me
     returning coins, ad_free_spins into coins_out, spins_out;
  end if;

  return query select coins_out, spins_out;
end;
$$;

-- ---------------------------------------------------------
-- 9. Expose flag colour on the fame leaderboard and inbox
-- ---------------------------------------------------------
drop function if exists public.get_leaderboard();
create or replace function public.get_leaderboard()
returns table(
  username text,
  avatar_url text,
  fame integer,
  gender text,
  relationship_status text,
  flag_score integer,
  flag_color text
)
language sql
security definer
set search_path = public
as $$
  select p.username, p.avatar_url, p.fame, p.gender, p.relationship_status,
         p.flag_score, p.flag_color
  from public.profiles p
  where p.leaderboard_opt_in = true
    and (select count(*) from public.profiles) >= 25
  order by p.fame desc, p.username asc
  limit 10;
$$;

-- Recreate the received-messages RPC with the sender's Living Flag so
-- the inbox can show flag colour and let green senders rise to the top.
drop function if exists public.get_my_messages();
create or replace function public.get_my_messages()
returns table(
  id uuid,
  body text,
  created_at timestamptz,
  from_username text,
  is_priority boolean,
  sender_flag_score integer,
  sender_flag_color text
)
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  my_username text;
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;
  select p.username into my_username from public.profiles p where p.id = me;

  return query
  select
    m.id,
    m.body,
    m.created_at,
    case
      when
        exists (
          select 1 from public.crushes their_crush
          where their_crush.sender_id = m.sender_id
            and their_crush.target_username = my_username
        )
        and exists (
          select 1 from public.crushes my_crush
          where my_crush.sender_id = me
            and my_crush.target_username = sender_p.username
        )
      then sender_p.username
      else null
    end as from_username,
    exists (
      select 1 from public.crushes sender_crush
      where sender_crush.sender_id = m.sender_id
        and sender_crush.target_username = my_username
        and sender_crush.priority_until is not null
        and sender_crush.priority_until > now()
    ) as is_priority,
    sender_p.flag_score,
    sender_p.flag_color
  from public.messages m
  join public.profiles sender_p on sender_p.id = m.sender_id
  where m.target_username = my_username
  order by
    is_priority desc,
    case
      when sender_p.flag_score >= 61 then 0
      when sender_p.flag_score >= 41 then 1
      else 2
    end asc,
    m.created_at desc;
end;
$$;

-- ---------------------------------------------------------
-- 10. Notification type + grants
-- ---------------------------------------------------------
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (
  type in (
    'admirer', 'admin_message', 'mention', 'fame_gift', 'priority', 'fame_loss',
    'heart_pink', 'heart_red', 'heart_purple', 'heart_messy', 'heart_green',
    'heart_attractive', 'heart_golden', 'heart_earthquake', 'heart_missyou',
    'heart_question', 'punch', 'flag'
  )
);

grant execute on function public.flag_color_for_score(integer) to authenticated;
grant execute on function public.get_flag_score(uuid) to authenticated;
grant execute on function public.get_my_flag_score() to authenticated;
grant execute on function public.get_flag_usage() to authenticated;
grant execute on function public.get_flag_history(uuid, integer) to authenticated;
grant execute on function public.send_flag(uuid, text, text, boolean, boolean) to authenticated;
grant execute on function public.report_flag(uuid, text, text) to authenticated;
grant execute on function public.claim_ad_reward(text) to authenticated;
grant execute on function public.get_leaderboard() to anon, authenticated;
grant execute on function public.get_my_messages() to authenticated;
