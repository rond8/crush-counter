-- =========================================================
-- Crush Counter â€” Supabase schema
-- Run this in the Supabase SQL Editor (SQL Editor > New query)
-- =========================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------
-- Tables
-- ---------------------------------------------------------

create table if not exists profiles (
  id uuid references auth.users on delete cascade primary key,
  username text unique not null check (username = lower(username)),
  display_name text,
  avatar_url text,
  cover_url text,
  cover_type text check (cover_type is null or cover_type in ('photo', 'flag')),
  gender text,
  relationship_status text,
  age integer check (age is null or (age >= 18 and age <= 120)),
  birthday date check (birthday is null or birthday <= (current_date - interval '18 years')),
  location text,
  bio text check (bio is null or char_length(bio) <= 300),
  created_at timestamptz not null default now()
);

-- If you're running this on a project that already has a profiles
-- table from an earlier version of this schema, these fill in the gaps:
alter table profiles add column if not exists avatar_url text;
alter table profiles add column if not exists cover_url text;
alter table profiles add column if not exists cover_type text check (cover_type is null or cover_type in ('photo', 'flag'));
alter table profiles add column if not exists gender text;
alter table profiles add column if not exists relationship_status text;
alter table profiles add column if not exists age integer;
alter table profiles add column if not exists birthday date;
alter table profiles add column if not exists location text;
alter table profiles add column if not exists bio text;
alter table profiles add column if not exists last_seen timestamptz;
alter table profiles add column if not exists coins integer not null default 0;
alter table profiles add column if not exists fame integer not null default 0;
alter table profiles add column if not exists last_daily_reward date;
alter table profiles add column if not exists last_seen_admirer_count integer not null default 0;
alter table profiles add column if not exists leaderboard_opt_in boolean;
alter table profiles add column if not exists is_verified boolean not null default false;
alter table profiles add column if not exists has_adopted_pet boolean not null default false;
alter table profiles add column if not exists last_password_reset timestamptz;
alter table profiles add column if not exists hobbies text;
alter table profiles add column if not exists likes text;
alter table profiles add column if not exists favorite_artist text;
alter table profiles add column if not exists premium_unlocked boolean not null default false;
alter table profiles add column if not exists social_links jsonb;

create table if not exists crushes (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid references auth.users (id) on delete cascade not null unique,
  target_username text not null check (target_username = lower(target_username)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  priority_until timestamptz
);

alter table crushes add column if not exists priority_until timestamptz;

create index if not exists crushes_target_username_idx on crushes (target_username);
create index if not exists crushes_sender_id_idx on crushes (sender_id);

-- ---------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------
-- profiles: usernames are public (needed to check if a username exists
-- and to show display names on matches). Only the owner can write.
alter table profiles enable row level security;

drop policy if exists "Profiles are publicly readable" on profiles;
create policy "Profiles are publicly readable"
  on profiles for select
  using (true);

drop policy if exists "Users can insert their own profile" on profiles;
create policy "Users can insert their own profile"
  on profiles for insert
  with check (auth.uid() = id);

drop policy if exists "Users can update their own profile" on profiles;
create policy "Users can update their own profile"
  on profiles for update
  using (auth.uid() = id);

-- ---------------------------------------------------------
-- Storage: avatars bucket for profile pictures
-- ---------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('whisper-photos', 'whisper-photos', true, 409600, array['image/webp'])
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Whisper photos are publicly readable" on storage.objects;
create policy "Whisper photos are publicly readable"
  on storage.objects for select
  using (bucket_id = 'whisper-photos');

drop policy if exists "Users can upload their own whisper photos" on storage.objects;
create policy "Users can upload their own whisper photos"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'whisper-photos' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Users can delete their own whisper photos" on storage.objects;
create policy "Users can delete their own whisper photos"
  on storage.objects for delete to authenticated
  using (bucket_id = 'whisper-photos' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Avatar images are publicly accessible" on storage.objects;
create policy "Avatar images are publicly accessible"
  on storage.objects for select
  using (bucket_id = 'avatars');

drop policy if exists "Users can upload their own avatar" on storage.objects;
create policy "Users can upload their own avatar"
  on storage.objects for insert
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users can update their own avatar" on storage.objects;
create policy "Users can update their own avatar"
  on storage.objects for update
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users can delete their own avatar" on storage.objects;
create policy "Users can delete their own avatar"
  on storage.objects for delete
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- crushes: nobody can read this table directly except their own sent
-- rows. All anonymity-preserving reads (admirer count, matches) go
-- through SECURITY DEFINER functions below, which never leak an
-- unmatched sender's identity to the client.
alter table crushes enable row level security;

drop policy if exists "Users can view hearts they personally sent" on crushes;
create policy "Users can view hearts they personally sent"
  on crushes for select
  using (auth.uid() = sender_id);

-- No insert/update/delete policies are defined on purpose â€” all writes
-- go through the send_heart() function so business rules (self-heart
-- blocking, normalization) are always enforced.
revoke insert, update, delete on crushes from authenticated, anon;
revoke insert, update, delete on profiles from anon;

-- ---------------------------------------------------------
-- Base table grants
-- ---------------------------------------------------------
-- RLS policies only decide which ROWS a role can see/change â€” the role
-- also needs a baseline GRANT on the table itself, or every query fails
-- with "permission denied for table X" before RLS is even evaluated.
grant usage on schema public to anon, authenticated;

grant select on profiles to anon, authenticated;
grant insert, update on profiles to authenticated;

grant select on crushes to authenticated;

-- ---------------------------------------------------------
-- Announcements (creator/admin posts, visible to everyone)
-- ---------------------------------------------------------

alter table profiles add column if not exists is_admin boolean not null default false;

create table if not exists announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  author_id uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

alter table announcements enable row level security;

drop policy if exists "Announcements are publicly readable" on announcements;
create policy "Announcements are publicly readable"
  on announcements for select
  using (true);

-- No insert policy on purpose â€” posting always goes through
-- post_announcement() below, so @mentions are reliably detected and
-- notifications sent. No update/delete policy either â€” edit by
-- deleting via the SQL editor directly if you ever need to correct a
-- post.
revoke insert, update, delete on announcements from authenticated, anon;
grant select on announcements to anon, authenticated;

-- After creating your account, make yourself admin by running:
--   update profiles set is_admin = true where username = 'your_username';

-- ---------------------------------------------------------
-- Functions (SECURITY DEFINER â€” bypass RLS deliberately, but
-- each one filters strictly by auth.uid() internally)
-- ---------------------------------------------------------

-- Set (or change) the caller's single crush. Calling this again with a
-- new username replaces the previous one outright â€” there is only ever
-- one active crush per account, but it's freely changeable.
create or replace function set_crush(p_target_username text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  my_username text;
  clean_target text := lower(trim(p_target_username));
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;

  select p.username into my_username from profiles p where p.id = me;
  if my_username is null then
    raise exception 'Profile not found for current user';
  end if;

  if clean_target = '' then
    raise exception 'Username required';
  end if;

  if clean_target = my_username then
    raise exception 'You cannot send a heart to yourself';
  end if;

  insert into crushes (sender_id, target_username, updated_at)
  values (me, clean_target, now())
  on conflict (sender_id)
  do update set target_username = excluded.target_username, updated_at = now();
end;
$$;

-- The caller's current crush (0 or 1 row) with computed status:
--   'yellow'  -> target username isn't registered yet
--   'purple'  -> mutual match (target's crush is also the caller)
--   'green'   -> someone else's current crush is also this target
--   'pending' -> set, no match/competition signal yet
drop function if exists get_my_crush();
drop function if exists get_my_crush();
create or replace function get_my_crush()
returns table(target_username text, status text, updated_at timestamptz, target_last_seen timestamptz, target_avatar_url text)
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
  select p.username into my_username from profiles p where p.id = me;

  return query
  select
    c.target_username,
    case
      when target_profile.id is null then 'yellow'
      when exists (
        select 1 from crushes back
        where back.sender_id = target_profile.id
          and back.target_username = my_username
      ) then 'purple'
      when exists (
        select 1 from crushes other
        where other.target_username = c.target_username
          and other.sender_id <> me
      ) then 'green'
      else 'pending'
    end as status,
    c.updated_at,
    target_profile.last_seen as target_last_seen,
    target_profile.avatar_url as target_avatar_url
  from crushes c
  left join profiles target_profile on target_profile.username = c.target_username
  where c.sender_id = me;
end;
$$;

-- Total number of accounts whose current crush is the caller â€” the
-- headline stat for the profile page. Reveals a count only, never who.
create or replace function get_my_received_count()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  my_username text;
  cnt integer;
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;
  select p.username into my_username from profiles p where p.id = me;

  select count(*) into cnt from crushes where target_username = my_username;
  return coalesce(cnt, 0);
end;
$$;

-- Anonymous count of people who have sent the current user a heart,
-- excluding senders who are already revealed via a mutual match.
drop function if exists get_my_admirer_status();
create or replace function get_my_admirer_status()
returns table(has_admirer boolean, admirer_count int)
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  my_username text;
  cnt int;
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;
  select username into my_username from profiles where id = me;

  select count(*) into cnt
  from crushes received
  join profiles sender on sender.id = received.sender_id
  where received.target_username = my_username
    and received.sender_id <> me
    and not exists (
      select 1 from crushes mine
      where mine.sender_id = me
        and mine.target_username = sender.username
    );

  return query select (cnt > 0), cnt;
end;
$$;

-- Compares the caller's current (non-matched) admirer count against
-- the count last time they checked, so the app can show a "new
-- admirer" notification. Always updates the stored count as a side
-- effect, so each increase is only ever flagged once. Never flags a
-- decrease (e.g. someone changed their crush away) as "new".
drop function if exists check_new_admirers();
create or replace function check_new_admirers()
returns table(has_new boolean, new_count integer, current_count integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  my_username text;
  previous_count integer;
  cnt integer;
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;
  select username, last_seen_admirer_count into my_username, previous_count from profiles where id = me;

  select count(*) into cnt
  from crushes received
  join profiles sender on sender.id = received.sender_id
  where received.target_username = my_username
    and received.sender_id <> me
    and not exists (
      select 1 from crushes mine
      where mine.sender_id = me
        and mine.target_username = sender.username
    );

  update profiles set last_seen_admirer_count = cnt where id = me;

  if cnt > coalesce(previous_count, 0) then
    insert into notifications (recipient_id, type, title, link)
    values (
      me,
      'admirer',
      case
        when (cnt - coalesce(previous_count, 0)) = 1 then 'Someone new has a crush on you'
        else (cnt - coalesce(previous_count, 0))::text || ' new people have a crush on you'
      end,
      '/dashboard'
    );
  end if;

  return query select (cnt > coalesce(previous_count, 0)), greatest(cnt - coalesce(previous_count, 0), 0), cnt;
end;
$$;

-- Anonymized clues about each secret admirer, so the app stays fun to
-- check back on without ever fully identifying anyone. Excludes
-- already-revealed mutual matches (handled by get_my_matches instead).
-- masked_username always shows exactly the first letter + 3 dots, so
-- the true username length is never leaked either.
drop function if exists get_my_admirer_hints();
create or replace function get_my_admirer_hints()
returns table(
  masked_username text,
  gender text,
  age integer,
  location text,
  set_at timestamptz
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
  select p.username into my_username from profiles p where p.id = me;

  return query
  select
    left(sender.username, 1) || 'â€¢â€¢â€¢' as masked_username,
    sender.gender,
    coalesce(sender.age, extract(year from age(sender.birthday))::integer) as age,
    sender.location,
    received.updated_at as set_at
  from crushes received
  join profiles sender on sender.id = received.sender_id
  where received.target_username = my_username
    and received.sender_id <> me
    and not exists (
      select 1 from crushes mine
      where mine.sender_id = me
        and mine.target_username = sender.username
    )
  order by received.updated_at desc;
end;
$$;

-- Usernames of mutual matches. This is the ONLY place a sender's
-- identity is ever revealed, and only once both sides have sent
-- a heart to each other.
-- Dropped first: return columns changed (gained last_seen) since an
-- earlier version of this function.
drop function if exists get_my_matches();
create or replace function get_my_matches()
returns table(username text, display_name text, avatar_url text, last_seen timestamptz)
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
  select p.username into my_username from profiles p where p.id = me;

  return query
  select distinct sender.username, sender.display_name, sender.avatar_url, sender.last_seen
  from crushes received
  join profiles sender on sender.id = received.sender_id
  where received.target_username = my_username
    and exists (
      select 1 from crushes mine
      where mine.sender_id = me
        and mine.target_username = sender.username
    );
end;
$$;

grant execute on function set_crush(text) to authenticated;
grant execute on function get_my_crush() to authenticated;
grant execute on function get_my_received_count() to authenticated;
grant execute on function get_my_admirer_status() to authenticated;
grant execute on function check_new_admirers() to authenticated;
grant execute on function get_my_admirer_hints() to authenticated;
grant execute on function get_my_matches() to authenticated;

-- ---------------------------------------------------------
-- Messages: an admirer can message their current crush.
-- Anonymous to the recipient unless it's a mutual match â€” same rule
-- as everywhere else in the app.
-- ---------------------------------------------------------

create table if not exists messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid references auth.users (id) on delete cascade not null,
  target_username text not null check (target_username = lower(target_username)),
  body text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now()
);

create index if not exists messages_target_username_idx on messages (target_username);
create index if not exists messages_sender_id_idx on messages (sender_id);

alter table messages enable row level security;

-- Senders can see their own sent messages directly (no anonymity
-- concern there â€” they know who they sent them to).
drop policy if exists "Users can view messages they personally sent" on messages;
create policy "Users can view messages they personally sent"
  on messages for select
  using (auth.uid() = sender_id);

-- No insert policy â€” sending always goes through send_message() so it
-- can enforce "you can only message your current crush".
revoke insert, update, delete on messages from authenticated, anon;

grant select on messages to authenticated;

-- Send a message to the caller's current crush. Fails if the caller
-- hasn't set a crush yet.
create or replace function send_message(p_body text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  my_username text;
  my_target text;
  clean_body text := trim(p_body);
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;

  select p.username into my_username from profiles p where p.id = me;
  if my_username is null then
    raise exception 'Profile not found for current user';
  end if;

  if clean_body = '' then
    raise exception 'Message cannot be empty';
  end if;
  if char_length(clean_body) > 500 then
    raise exception 'Message is too long (max 500 characters)';
  end if;

  select target_username into my_target from crushes where sender_id = me;
  if my_target is null then
    raise exception 'Set a crush before sending them a message';
  end if;

  insert into messages (sender_id, target_username, body)
  values (me, my_target, clean_body);
end;
$$;

-- Messages received by the caller. from_username is only populated
-- when it's a current mutual match â€” otherwise the sender stays
-- anonymous, same as the heart-sending logic above. is_priority
-- reflects whether the sender currently has an active "sword" boost
-- (crushes.priority_until) on their crush pointed at the caller â€”
-- computed live, not stamped at send time, since it's just a display
-- ordering hint, not a permanent property of the message.
--
-- Dropped first: Postgres won't let CREATE OR REPLACE change a
-- function's return columns (this one gained is_priority).
drop function if exists get_my_messages();
create or replace function get_my_messages()
returns table(id uuid, body text, created_at timestamptz, from_username text, is_priority boolean)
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
  select p.username into my_username from profiles p where p.id = me;

  return query
  select
    m.id,
    m.body,
    m.created_at,
    case
      when
        exists (
          select 1 from crushes their_crush
          where their_crush.sender_id = m.sender_id
            and their_crush.target_username = my_username
        )
        and exists (
          select 1 from crushes my_crush
          where my_crush.sender_id = me
            and my_crush.target_username = sender_p.username
        )
      then sender_p.username
      else null
    end as from_username,
    exists (
      select 1 from crushes sender_crush
      where sender_crush.sender_id = m.sender_id
        and sender_crush.target_username = my_username
        and sender_crush.priority_until is not null
        and sender_crush.priority_until > now()
    ) as is_priority
  from messages m
  join profiles sender_p on sender_p.id = m.sender_id
  where m.target_username = my_username
  order by is_priority desc, m.created_at desc;
end;
$$;

grant execute on function send_message(text) to authenticated;
grant execute on function get_my_messages() to authenticated;

-- ---------------------------------------------------------
-- Item spin game: coins, fame, and inventory items.
--
--  - Everyone earns coins once per day just for opening the app
--    (claim_daily_coins).
--  - Coins can be spent on a spin (spin_wheel) for a random item:
--      fire    -> boosts your own fame when used
--      lighter -> boosts someone else's fame when used (a gift)
--      sword   -> for 24h, your messages to your current crush are
--                 shown as "priority" at the top of their inbox.
--                 It never blocks or hides anyone else's messages â€”
--                 only elevates yours.
-- ---------------------------------------------------------

create table if not exists inventory_items (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users (id) on delete cascade not null,
  item_type text not null check (item_type in (
    'fire', 'lighter', 'sword', 'punching_gloves',
    'star', 'arrow', 'shield', 'magnet', 'clover', 'mirror', 'spear',
    'pettreat', 'pettoy', 'petmedicine',
    'handshake', 'rose', 'chocolate', 'crown', 'mysterybox', 'shield_gold',
    'coins'
  )),
  acquired_at timestamptz not null default now(),
  used_at timestamptz
);

create index if not exists inventory_items_owner_idx on inventory_items (owner_id);

alter table inventory_items enable row level security;

drop policy if exists "Users can view their own inventory" on inventory_items;
create policy "Users can view their own inventory"
  on inventory_items for select
  using (auth.uid() = owner_id);

-- No direct insert/update â€” everything goes through spin_wheel() and
-- the use_* functions below, so coin/fame accounting can't be bypassed.
revoke insert, update, delete on inventory_items from authenticated, anon;
grant select on inventory_items to authenticated;

-- ---------------------------------------------------------
-- Punching Gloves: tap to punch another profile for 10 seconds.
-- Each punch deals -0.5 fame (one fame per two taps).
-- ---------------------------------------------------------

create table if not exists punch_sessions (
  id uuid primary key default gen_random_uuid(),
  caller_id uuid references auth.users (id) on delete cascade not null,
  target_id uuid references profiles (id) on delete cascade not null,
  punches integer not null default 0,
  started_at timestamptz not null default now(),
  expires_at timestamptz not null,
  completed boolean not null default false
);

create index if not exists punch_sessions_caller_idx on punch_sessions (caller_id);
create index if not exists punch_sessions_target_idx on punch_sessions (target_id);

alter table punch_sessions enable row level security;

drop policy if exists "Callers can view their own punch sessions" on punch_sessions;
create policy "Callers can view their own punch sessions"
  on punch_sessions for select
  using (auth.uid() = caller_id);

revoke insert, update, delete on punch_sessions from authenticated, anon;
grant select on punch_sessions to authenticated;

-- Tunable constants, inlined directly in each function below:
--   daily coin reward   = 10
--   spin cost           = 10 coins
--   fame boost per item = 5

-- Grant the once-per-day coin reward. Safe to call every time the app
-- opens â€” it's a no-op if already claimed today (UTC).
drop function if exists claim_daily_coins();
create or replace function claim_daily_coins()
returns table(awarded boolean, amount integer, new_balance integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  reward_amount constant integer := 10;
  last_reward date;
  balance integer;
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;

  select p.last_daily_reward, p.coins into last_reward, balance from profiles p where p.id = me;

  if last_reward is not null and last_reward >= current_date then
    return query select false, 0, balance;
    return;
  end if;

  update profiles
  set coins = coins + reward_amount, last_daily_reward = current_date
  where id = me
  returning coins into balance;

  return query select true, reward_amount, balance;
end;
$$;

-- Spend coins on a spin. Returns a random item and adds it to the
-- caller's inventory, unused.
drop function if exists spin_wheel();
create or replace function spin_wheel()
returns table(item_type text, new_balance integer, inventory_id uuid)
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  spin_cost constant integer := 10;
  coin_prize constant integer := 3;
  balance integer;
  won_item text;
  new_id uuid;
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;

  select coins into balance from profiles where id = me;
  if balance is null or balance < spin_cost then
    raise exception 'Not enough coins to spin';
  end if;

  won_item := (array['fire', 'lighter', 'sword', 'punching_gloves', 'coins'])[floor(random() * 5 + 1)];

  update profiles set coins = coins - spin_cost where id = me returning coins into balance;

  if won_item = 'coins' then
    -- Applied instantly, not an inventory item to use later.
    update profiles set coins = coins + coin_prize where id = me returning coins into balance;
    new_id := null;
  else
    insert into inventory_items (owner_id, item_type)
    values (me, won_item)
    returning id into new_id;
  end if;

  return query select won_item, balance, new_id;
end;
$$;

-- ---------------------------------------------------------
-- Password management
-- ---------------------------------------------------------

-- Allow a user to update their own password. This is useful for both
-- a standard "change password" feature and the final step of a
-- "forgot password" flow (after the user has logged in via a recovery
-- link).
-- Note: To trigger a password reset email from your application, use:
-- supabase.auth.resetPasswordForEmail(email)
create or replace function update_password(p_new_password text)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  update auth.users
  set encrypted_password = extensions.crypt(p_new_password, extensions.gen_salt('bf')),
      updated_at = now()
  where id = auth.uid();

  update profiles
  set last_password_reset = now()
  where id = auth.uid();

  -- Optional: Notify the user of the change
  insert into notifications (recipient_id, type, title, body)
  values (auth.uid(), 'admin_message', 'Password updated', 'Your account password has been changed successfully.');
end;
$$;

grant execute on function update_password(text) to authenticated;

-- ---------------------------------------------------------
-- Friends system
-- ---------------------------------------------------------

create table if not exists friends (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete cascade not null,
  friend_id uuid references auth.users (id) on delete cascade not null,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  points integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_id, friend_id)
);

create index if not exists friends_user_idx on friends (user_id);
create index if not exists friends_friend_idx on friends (friend_id);

alter table friends enable row level security;

drop policy if exists "Users can view their own friendships" on friends;
create policy "Users can view their own friendships"
  on friends for select
  using (auth.uid() = user_id or auth.uid() = friend_id);

grant select on friends to authenticated;

-- One-way follows, separate from mutual friend requests.
create table if not exists public.user_follows (
  follower_id uuid not null references auth.users(id) on delete cascade,
  followed_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, followed_id),
  check (follower_id <> followed_id)
);
create index if not exists user_follows_followed_idx on public.user_follows (followed_id, created_at desc);
alter table public.user_follows enable row level security;
revoke all on public.user_follows from anon, authenticated;

create or replace function public.get_follow_status(p_target_id uuid)
returns table(is_following boolean, follower_count bigint, following_count bigint)
language sql stable security definer set search_path = ''
as $$
  select
    exists(select 1 from public.user_follows f where f.follower_id = auth.uid() and f.followed_id = p_target_id),
    (select count(*) from public.user_follows f where f.followed_id = p_target_id),
    (select count(*) from public.user_follows f where f.follower_id = p_target_id);
$$;

create or replace function public.toggle_follow(p_target_id uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Not authenticated'; end if;
  if p_target_id = me then raise exception 'You cannot follow yourself'; end if;
  if not exists(select 1 from public.profiles p where p.id = p_target_id) then raise exception 'User not found'; end if;
  if exists(select 1 from public.user_follows f where f.follower_id = me and f.followed_id = p_target_id) then
    delete from public.user_follows f where f.follower_id = me and f.followed_id = p_target_id;
    return false;
  end if;
  insert into public.user_follows(follower_id, followed_id) values (me, p_target_id) on conflict do nothing;
  return true;
end;
$$;
revoke all on function public.get_follow_status(uuid) from public, anon;
grant execute on function public.get_follow_status(uuid) to anon, authenticated;
revoke all on function public.toggle_follow(uuid) from public, anon;
grant execute on function public.toggle_follow(uuid) to authenticated;

-- ---------------------------------------------------------
-- Whispers system (Secret sharing)
-- ---------------------------------------------------------

create table if not exists whispers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete cascade not null,
  body text not null check (char_length(body) between 1 and 1000),
  color text default '#8B5CF6',
  tags text[] default '{}',
  is_anonymous boolean not null default true,
  parent_id uuid references whispers (id) on delete cascade,
  attached_music jsonb,
  image_path text,
  created_at timestamptz not null default now()
);

alter table whispers add column if not exists attached_music jsonb;
alter table whispers add column if not exists image_path text;

create table if not exists whisper_reposts (
  id uuid primary key default gen_random_uuid(),
  whisper_id uuid not null references whispers(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (whisper_id, user_id)
);
create index if not exists whisper_reposts_created_at_idx on whisper_reposts (created_at desc);
alter table whisper_reposts enable row level security;
drop policy if exists "Whisper reposts are publicly readable" on whisper_reposts;
create policy "Whisper reposts are publicly readable" on whisper_reposts for select using (true);
grant select on whisper_reposts to anon, authenticated;
revoke insert, update, delete on whisper_reposts from anon, authenticated;

create index if not exists whispers_user_idx on whispers (user_id);
create index if not exists whispers_parent_idx on whispers (parent_id);

alter table whispers enable row level security;

drop policy if exists "Whispers are publicly readable" on whispers;
create policy "Whispers are publicly readable"
  on whispers for select
  using (true);

grant select on whispers to anon, authenticated;
grant insert on whispers to authenticated;

-- ---------------------------------------------------------
-- Friends system functions
-- ---------------------------------------------------------

create or replace function send_friend_request(p_target_username text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  my_username text;
  target_id uuid;
begin
  if me is null then raise exception 'Not authenticated'; end if;
  select username into my_username from profiles where id = me;
  select id into target_id from profiles where username = lower(trim(p_target_username));

  if target_id is null then raise exception 'User not found'; end if;
  if target_id = me then raise exception 'You cannot friend yourself'; end if;

  insert into friends (user_id, friend_id, status)
  values (me, target_id, 'pending')
  on conflict (user_id, friend_id) do nothing;

  insert into notifications (recipient_id, type, title, body, link)
  values (target_id, 'admin_message', 'ðŸ¤ New friend request', 'From @' || my_username, '/friends');
end;
$$;
drop function if exists get_pending_friend_requests();
create or replace function get_pending_friend_requests()
returns table(id uuid, sender_username text, sender_avatar_url text, created_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
  select f.id, p.username, p.avatar_url, f.created_at
  from friends f
  join profiles p on p.id = f.user_id
  where f.friend_id = auth.uid() and f.status = 'pending';
end;
$$;

create or replace function accept_friend_request(p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sender_id uuid;
  v_recipient_id uuid;
begin
  select user_id, friend_id into v_sender_id, v_recipient_id
  from friends where id = p_request_id;

  if v_recipient_id <> auth.uid() then raise exception 'Unauthorized'; end if;

  update friends set status = 'accepted', updated_at = now() where id = p_request_id;

  -- Create the inverse record so both see each other as friends
  insert into friends (user_id, friend_id, status, updated_at)
  values (v_recipient_id, v_sender_id, 'accepted', now())
  on conflict (user_id, friend_id) do update set status = 'accepted', updated_at = now();
end;
$$;

create or replace function reject_friend_request(p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from friends
  where id = p_request_id
    and (user_id = auth.uid() or friend_id = auth.uid());
end;
$$;

drop function if exists get_friends_list();
create or replace function get_friends_list()
returns table(id uuid, username text, avatar_url text, last_seen timestamptz, points integer)
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
  select p.id, p.username, p.avatar_url, p.last_seen, f.points
  from friends f
  join profiles p on p.id = f.friend_id
  where f.user_id = auth.uid() and f.status = 'accepted'
  order by f.points desc, p.username asc;
end;
$$;

create or replace function poke_user(p_target_username text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  my_username text;
  target_id uuid;
begin
  select username into my_username from profiles where id = me;
  select id into target_id from profiles where username = lower(trim(p_target_username));

  if target_id is null then raise exception 'User not found'; end if;

  insert into notifications (recipient_id, type, title, body)
  values (target_id, 'admin_message', 'ðŸ‘‰ ' || my_username || ' poked you!', 'Say hi back!');

  update friends set points = points + 1
  where (user_id = me and friend_id = target_id) or (user_id = target_id and friend_id = me);
end;
$$;

-- ---------------------------------------------------------
-- Whispers functions
-- ---------------------------------------------------------

drop function if exists get_whispers_v4(text, text, uuid);
create or replace function get_whispers_v4(p_search text default '', p_tag text default '', p_parent_id uuid default null)
returns table(
  id uuid,
  body text,
  color text,
  tags text[],
  is_anonymous boolean,
  author_username text,
  author_avatar_url text,
  like_count bigint,
  liked_by_me boolean,
  reply_count bigint,
  attached_music jsonb,
  image_path text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  return query
  select
    w.id,
    w.body,
    w.color,
    w.tags,
    w.is_anonymous,
    case when w.is_anonymous then null else p.username end as author_username,
    case when w.is_anonymous then null else p.avatar_url end as author_avatar_url,
    (select count(*) from whisper_likes wl where wl.whisper_id = w.id) as like_count,
    case when me is null then false else exists(select 1 from whisper_likes wl2 where wl2.whisper_id = w.id and wl2.user_id = me) end as liked_by_me,
    (select count(*) from whispers r where r.parent_id = w.id) as reply_count,
    w.attached_music,
    w.image_path,
    w.created_at
  from whispers w
  left join profiles p on p.id = w.user_id
  where (p_parent_id is null and w.parent_id is null) or (w.parent_id = p_parent_id)
    and (p_search = '' or w.body ilike '%' || p_search || '%' or p.username ilike '%' || p_search || '%')
    and (p_tag = '' or p_tag = any(w.tags))
  order by w.created_at desc
  limit 100;
end;
$$;

create table if not exists whisper_likes (
  whisper_id uuid references whispers(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  created_at timestamptz,
  primary key (whisper_id, user_id)
);
alter table whisper_likes add column if not exists created_at timestamptz;
create index if not exists whisper_likes_created_at_idx on whisper_likes (created_at desc);

alter table whisper_likes enable row level security;
drop policy if exists "Whisper likes are public" on whisper_likes;
create policy "Whisper likes are public" on whisper_likes for select using (true);

create or replace function like_whisper(p_whisper_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'Not authenticated'; end if;
  if exists (select 1 from whisper_likes where whisper_id = p_whisper_id and user_id = me) then
    delete from whisper_likes where whisper_id = p_whisper_id and user_id = me;
    return false;
  else
    insert into whisper_likes (whisper_id, user_id, created_at) values (p_whisper_id, me, now());
    return true;
  end if;
end;
$$;

create or replace function toggle_whisper_repost(p_whisper_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  target_parent uuid;
begin
  if me is null then raise exception 'Not authenticated'; end if;
  select parent_id into target_parent from whispers where id = p_whisper_id;
  if not found then raise exception 'Whisper not found'; end if;
  if target_parent is not null then raise exception 'Replies cannot be reposted'; end if;

  if exists (select 1 from whisper_reposts where whisper_id = p_whisper_id and user_id = me) then
    delete from whisper_reposts where whisper_id = p_whisper_id and user_id = me;
    return false;
  end if;

  insert into whisper_reposts (whisper_id, user_id) values (p_whisper_id, me)
  on conflict (whisper_id, user_id) do nothing;
  return true;
end;
$$;
revoke all on function toggle_whisper_repost(uuid) from public, anon;

create or replace function delete_whisper_repost(p_repost_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  delete from whisper_reposts where id = p_repost_id and user_id = auth.uid();
end;
$$;
revoke all on function delete_whisper_repost(uuid) from public, anon;

create table if not exists whisper_search_stats (
  term text not null,
  searched_on date not null,
  search_count bigint not null default 0,
  primary key (term, searched_on)
);
create index if not exists whisper_search_stats_date_idx on whisper_search_stats (searched_on desc);
alter table whisper_search_stats enable row level security;
revoke all on whisper_search_stats from anon, authenticated;

create or replace function record_whisper_search(p_query text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  search_word text;
begin
  if auth.uid() is null or p_query is null or char_length(trim(p_query)) < 2 then return; end if;
  for search_word in
    select distinct token
    from regexp_split_to_table(left(lower(trim(p_query)), 120), '[^[:alnum:]]+') as words(token)
    where char_length(token) between 3 and 32
      and token not in ('about', 'after', 'again', 'also', 'and', 'are', 'but', 'for', 'from', 'how', 'into', 'its', 'not', 'our', 'that', 'the', 'their', 'then', 'there', 'these', 'they', 'this', 'those', 'too', 'was', 'what', 'when', 'where', 'which', 'who', 'with', 'you', 'your')
  loop
    insert into public.whisper_search_stats (term, searched_on, search_count)
    values (search_word, (now() at time zone 'UTC')::date, 1)
    on conflict (term, searched_on) do update
      set search_count = public.whisper_search_stats.search_count + 1;
  end loop;
  delete from public.whisper_search_stats
  where searched_on < (now() at time zone 'UTC')::date - 90;
end;
$$;
revoke all on function record_whisper_search(text) from public, anon;
grant execute on function record_whisper_search(text) to authenticated;

create or replace function get_whisper_stats()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'repost_aware', true,
    'sounds', coalesce((
      select jsonb_agg(to_jsonb(sound_rows) order by sound_rows.usage_count desc, sound_rows.title asc)
      from (
        select min(w.attached_music->>'title') as title,
          min(w.attached_music->>'artist') as artist,
          sum(activity.repost_weight)::bigint as usage_count
        from public.whispers w
        cross join lateral (
          select 1::bigint + count(*)::bigint as repost_weight
          from public.whisper_reposts r where r.whisper_id = w.id
        ) activity
        where coalesce(trim(w.attached_music->>'title'), '') <> ''
        group by lower(trim(w.attached_music->>'title')), lower(trim(coalesce(w.attached_music->>'artist', '')))
        order by usage_count desc, lower(min(w.attached_music->>'title'))
        limit 10
      ) sound_rows
    ), '[]'::jsonb),
    'search_terms', coalesce((
      select jsonb_agg(to_jsonb(term_rows) order by term_rows.search_count desc, term_rows.term asc)
      from (
        select term, sum(search_count)::bigint as search_count
        from public.whisper_search_stats
        where searched_on >= (now() at time zone 'UTC')::date - 29
        group by term
        order by search_count desc, term asc
        limit 10
      ) term_rows
    ), '[]'::jsonb),
    'top_hashtags', coalesce((
      select jsonb_agg(to_jsonb(tag_rows) order by tag_rows.usage_count desc, tag_rows.tag asc)
      from (
        select lower(trim(activity.tag_value)) as tag, count(*)::bigint as usage_count
        from (
          select w_tags.tags_value as tag_value, w.created_at as activity_at
          from public.whispers w, lateral unnest(w.tags) as w_tags(tags_value)
          union all
          select w_tags.tags_value as tag_value, r.created_at as activity_at
          from public.whisper_reposts r
          join public.whispers w on w.id = r.whisper_id
          cross join lateral unnest(w.tags) as w_tags(tags_value)
        ) activity
        where coalesce(trim(activity.tag_value), '') <> ''
          and (activity.activity_at >= now() - interval '24 hours' or (
            not exists (select 1 from public.whispers recent where recent.created_at >= now() - interval '24 hours')
            and not exists (select 1 from public.whisper_reposts recent where recent.created_at >= now() - interval '24 hours')
          ))
        group by lower(trim(activity.tag_value))
        order by usage_count desc, tag asc
        limit 10
      ) tag_rows
    ), '[]'::jsonb),
    'top_reposts', coalesce((
      select jsonb_agg(to_jsonb(repost_rows) order by repost_rows.repost_count desc, repost_rows.latest_repost_at desc)
      from (
        select w.id, w.body, w.is_anonymous,
          case when w.is_anonymous then null else p.username end as author_username,
          count(r.id)::bigint as repost_count,
          max(r.created_at) as latest_repost_at
        from public.whisper_reposts r
        join public.whispers w on w.id = r.whisper_id
        left join public.profiles p on p.id = w.user_id
        where w.parent_id is null
        group by w.id, p.username
        order by repost_count desc, latest_repost_at desc
        limit 10
      ) repost_rows
    ), '[]'::jsonb)
  );
$$;
revoke all on function get_whisper_stats() from public, anon;
grant execute on function get_whisper_stats() to anon, authenticated;

create or replace function delete_whisper(p_whisper_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  if not exists (select 1 from whispers where id = p_whisper_id and user_id = auth.uid()) then
    raise exception 'Only the whisper owner can delete this post';
  end if;
  delete from whispers where id = p_whisper_id and user_id = auth.uid();
end;
$$;

create or replace function report_whisper(p_whisper_id uuid, p_reason text, p_details text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_author_id uuid;
begin
  select user_id into v_author_id from whispers where id = p_whisper_id;
  insert into reports (reporter_id, reported_user_id, reason, details)
  values (auth.uid(), v_author_id, 'Whisper Report: ' || p_reason, p_details);
end;
$$;

grant execute on function send_friend_request(text) to authenticated;
grant execute on function get_pending_friend_requests() to authenticated;
grant execute on function accept_friend_request(uuid) to authenticated;
grant execute on function reject_friend_request(uuid) to authenticated;
grant execute on function get_friends_list() to authenticated;
grant execute on function poke_user(text) to authenticated;
grant execute on function get_whispers_v4(text, text, uuid) to anon, authenticated;
drop function if exists public.get_whisper_feed(text, text, integer, integer);
create function public.get_whisper_feed(
  p_search text default '', p_tag text default '', p_limit integer default 10, p_offset integer default 0
)
returns table(
  feed_entry_id uuid, id uuid, author_id uuid, body text, color text, tags text[], is_anonymous boolean,
  author_username text, author_avatar_url text, like_count bigint,
  liked_by_me boolean, reply_count bigint, attached_music jsonb,
  image_path text, created_at timestamptz, is_repost boolean,
  reposted_by_username text, reposted_by_avatar_url text, reposted_by_me boolean,
  repost_count bigint, is_my_repost_entry boolean
)
language sql stable security definer set search_path = ''
as $$
  with feed_items as (
    select w.id as feed_entry_id, w.id as whisper_id, false as is_repost, null::uuid as reposter_id, w.created_at as feed_created_at
    from public.whispers w where w.parent_id is null
    union all
    select r.id as feed_entry_id, r.whisper_id, true as is_repost, r.user_id as reposter_id, r.created_at as feed_created_at
    from public.whisper_reposts r
    join public.whispers original on original.id = r.whisper_id
    where original.parent_id is null
      and (r.user_id = auth.uid() or original.user_id = auth.uid() or exists (
        select 1 from public.user_follows followed
        where followed.follower_id = auth.uid() and followed.followed_id = r.user_id
      ))
  )
  select f.feed_entry_id, w.id, w.user_id, w.body, w.color, w.tags, w.is_anonymous,
    case when w.is_anonymous then null else p.username end,
    case when w.is_anonymous then null else p.avatar_url end,
    likes.total,
    case when auth.uid() is null then false else exists (
      select 1 from public.whisper_likes mine
      where mine.whisper_id = w.id and mine.user_id = auth.uid()
    ) end,
    replies.total, w.attached_music, w.image_path, f.feed_created_at, f.is_repost,
    case when f.is_repost then reposter.username else null end,
    case when f.is_repost then reposter.avatar_url else null end,
    case when auth.uid() is null then false else exists (
      select 1 from public.whisper_reposts mine
      where mine.whisper_id = w.id and mine.user_id = auth.uid()
    ) end,
    reposts.total, f.is_repost and f.reposter_id = auth.uid()
  from feed_items f
  join public.whispers w on w.id = f.whisper_id
  left join public.profiles p on p.id = w.user_id
  left join public.profiles reposter on reposter.id = f.reposter_id
  cross join lateral (
    select count(*)::bigint as total from public.whisper_likes wl where wl.whisper_id = w.id
  ) likes
  cross join lateral (
    select count(*)::bigint as total from public.whispers r where r.parent_id = w.id
  ) replies
  cross join lateral (
    select count(*)::bigint as total from public.whisper_reposts r where r.whisper_id = w.id
  ) reposts
  cross join lateral (
    select coalesce(sum(tag_scores.weight), 0)::bigint as total
    from (
      select liked_tags.tag, count(*) as weight
      from public.whispers liked
      join public.whisper_likes viewer_likes on viewer_likes.whisper_id = liked.id
      cross join lateral unnest(liked.tags) as liked_tags(tag)
      where viewer_likes.user_id = auth.uid()
      group by liked_tags.tag
    ) tag_scores
    where tag_scores.tag = any(w.tags)
  ) affinity
  where w.parent_id is null
    and (coalesce(trim(p_search), '') = '' or w.body ilike '%' || trim(p_search) || '%'
      or (not w.is_anonymous and p.username ilike '%' || trim(p_search) || '%'))
    and (coalesce(trim(p_tag), '') = '' or lower(trim(p_tag)) = any(w.tags))
  order by ((1 + likes.total * 2 + replies.total * 3 + reposts.total * 2 + affinity.total * 4)::numeric
    / power(extract(epoch from (now() - f.feed_created_at)) / 3600.0 + 2, 1.35)) desc,
    f.feed_created_at desc, f.feed_entry_id desc
  limit greatest(1, least(coalesce(p_limit, 10), 30))
  offset greatest(coalesce(p_offset, 0), 0);
$$;
grant execute on function public.get_whisper_feed(text, text, integer, integer) to anon, authenticated;
grant execute on function like_whisper(uuid) to authenticated;
grant execute on function toggle_whisper_repost(uuid) to authenticated;
grant execute on function delete_whisper_repost(uuid) to authenticated;
grant execute on function delete_whisper(uuid) to authenticated;
grant execute on function report_whisper(uuid, text, text) to authenticated;

-- Unused items in the caller's inventory.
drop function if exists get_my_inventory();
create or replace function get_my_inventory()
returns table(id uuid, item_type text, acquired_at timestamptz)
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
  select i.id, i.item_type, i.acquired_at
  from inventory_items i
  where i.owner_id = me and i.used_at is null
  order by i.acquired_at asc;
end;
$$;

-- Use a 'fire' item: boosts the caller's own fame.
create or replace function use_fire(p_item_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  fame_boost constant integer := 5;
  new_fame integer;
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;

  update inventory_items
  set used_at = now()
  where id = p_item_id and owner_id = me and item_type = 'fire' and used_at is null;

  if not found then
    raise exception 'Item not found or already used';
  end if;

  update profiles set fame = fame + fame_boost where id = me returning fame into new_fame;
  return new_fame;
end;
$$;

-- Use a 'lighter' item: boosts someone else's fame (a gift).
create or replace function use_lighter(p_item_id uuid, p_target_username text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  fame_boost constant integer := 5;
  clean_target text := lower(trim(p_target_username));
  my_username text;
  target_id uuid;
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;
  select username into my_username from profiles where id = me;

  if clean_target = '' then
    raise exception 'Username required';
  end if;
  if clean_target = my_username then
    raise exception 'You cannot gift fame to yourself';
  end if;

  select id into target_id from profiles where username = clean_target;
  if target_id is null then
    raise exception 'That username does not exist';
  end if;

  update inventory_items
  set used_at = now()
  where id = p_item_id and owner_id = me and item_type = 'lighter' and used_at is null;

  if not found then
    raise exception 'Item not found or already used';
  end if;

  update profiles set fame = fame + fame_boost where id = target_id;

  -- Anonymous, like everything else in this app â€” the gift itself is
  -- announced, not who sent it.
  insert into notifications (recipient_id, type, title, body, link)
  values (target_id, 'fame_gift', 'ðŸ•¯ï¸ Someone gifted you +5 fame!', null, '/profile');
end;
$$;

-- Use a 'punching_gloves' item: starts a 10-second punch session against
-- another profile. Each punch during the session deals -0.5 fame to the
-- target (one fame per two taps). Consumes one glove from the caller's
-- inventory.
create or replace function use_punching_gloves(p_item_id uuid, p_target_username text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  clean_target text := lower(trim(p_target_username));
  target_id uuid;
  new_session uuid;
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;

  if clean_target = '' then
    raise exception 'Username required';
  end if;

  select id into target_id from profiles where username = clean_target;
  if target_id is null then
    raise exception 'That username does not exist';
  end if;
  if target_id = me then
    raise exception 'You cannot punch yourself';
  end if;

  -- Consume one unused glove.
  update inventory_items
  set used_at = now()
  where id = p_item_id and owner_id = me and item_type = 'punching_gloves' and used_at is null;

  if not found then
    raise exception 'Punching Gloves not found or already used';
  end if;

  insert into punch_sessions (caller_id, target_id, expires_at)
  values (me, target_id, now() + interval '10 seconds')
  returning id into new_session;

  -- Anonymous heads-up for the target.
  insert into notifications (recipient_id, type, title, body, link)
  values (target_id, 'punch', '🥊 Someone is punching your profile!', null, '/profile');

  return new_session;
end;
$$;

-- Tap once during an active punch session. Each tap chips -0.5 fame off
-- the target; fame is stored as an integer, so one fame is deducted every
-- second tap (floor(punches * 0.5) total).
create or replace function punch_target(p_session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  session_rec record;
  target_id uuid;
  new_punches integer;
  total_deducted integer;
  this_deduction integer;
  remaining integer;
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;

  select * into session_rec
  from punch_sessions
  where id = p_session_id and caller_id = me and completed = false
  for update;

  if not found then
    raise exception 'No active punch session';
  end if;

  if now() > session_rec.expires_at then
    update punch_sessions set completed = true where id = p_session_id;
    raise exception 'Punch session has ended';
  end if;

  target_id := session_rec.target_id;

  update punch_sessions
  set punches = punches + 1
  where id = p_session_id
  returning punches into new_punches;

  total_deducted := floor(new_punches * 0.5);
  this_deduction := total_deducted - floor((new_punches - 1) * 0.5);

  if this_deduction > 0 then
    update profiles
    set fame = greatest(fame - this_deduction, 0)
    where id = target_id;
  end if;

  select greatest(floor(extract(epoch from (expires_at - now()))), 0) into remaining
  from punch_sessions where id = p_session_id;

  return jsonb_build_object(
    'session_id', p_session_id,
    'punches', new_punches,
    'this_deduction', this_deduction,
    'total_deducted', total_deducted,
    'remaining_seconds', remaining,
    'expired', now() > (select expires_at from punch_sessions where id = p_session_id)
  );
end;
$$;

grant execute on function claim_daily_coins() to authenticated;

-- Use a 'sword' item: for 24h, the caller's messages to their current
-- crush are marked priority. Requires a crush to already be set â€”
-- never affects anyone else's messages.
create or replace function use_sword(p_item_id uuid)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  my_target_username text;
  target_id uuid;
  new_expiry timestamptz;
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;

  select target_username into my_target_username from crushes where sender_id = me;
  if my_target_username is null then
    raise exception 'Set a crush before using this item';
  end if;

  update inventory_items
  set used_at = now()
  where id = p_item_id and owner_id = me and item_type = 'sword' and used_at is null;

  if not found then
    raise exception 'Item not found or already used';
  end if;

  new_expiry := now() + interval '1 day';
  update crushes set priority_until = new_expiry where sender_id = me;

  -- Anonymous, same as the rest of the app â€” the recipient learns
  -- something changed, not who did it.
  select id into target_id from profiles where username = my_target_username;
  if target_id is not null then
    insert into notifications (recipient_id, type, title, body, link)
    values (target_id, 'priority', 'âš”ï¸ One of your admirers just got a priority boost', 'Check your messages.', '/messages');
  end if;

  return new_expiry;
end;
$$;

grant execute on function spin_wheel() to authenticated;
grant execute on function get_my_inventory() to authenticated;
grant execute on function use_fire(uuid) to authenticated;
grant execute on function use_lighter(uuid, text) to authenticated;
grant execute on function use_sword(uuid) to authenticated;
grant execute on function use_punching_gloves(uuid, text) to authenticated;
grant execute on function punch_target(uuid) to authenticated;

-- ---------------------------------------------------------
-- Scheduled cleanup (pg_cron)
--
-- Free-tier Supabase projects have a 500MB database cap. This app is
-- mostly small text rows, so it would take a very large user base to
-- hit that â€” but a few tables grow unboundedly over time with no
-- real reason to keep old rows forever. This job prunes them
-- automatically, once a day, entirely on Supabase's side â€” no app
-- code or manual maintenance needed.
--
-- What it deletes:
--   - inventory_items already used more than 30 days ago (no reason
--     to keep a permanent log of consumed spin items)
--   - messages older than 90 days
--
-- What it does NOT touch: profiles, crushes, matches, announcements,
-- or anything that represents current app state rather than history.
-- ---------------------------------------------------------

create or replace function cleanup_old_data()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from inventory_items
  where used_at is not null
    and used_at < now() - interval '30 days';

  delete from messages
  where created_at < now() - interval '90 days';

  delete from direct_messages
  where created_at < now() - interval '90 days';

  delete from group_messages
  where created_at < now() - interval '7 days';
end;
$$;

-- Enabling pg_cron: on Supabase, this usually needs to be turned on
-- via the dashboard rather than plain SQL â€” go to
-- Database -> Extensions -> search "pg_cron" -> Enable, THEN run the
-- two statements below. If your SQL editor role already has
-- permission, the "create extension" line below will just succeed
-- directly.
create extension if not exists pg_cron with schema extensions;

select cron.schedule(
  'cleanup-old-data-daily',
  '0 3 * * *', -- 3:00 AM UTC, daily
  $$ select cleanup_old_data(); $$
);

select cron.schedule(
  'cleanup-whisper-search-stats-daily',
  '0 4 * * *',
  $$delete from whisper_search_stats where searched_on < (now() at time zone 'UTC')::date - 90;$$
);

-- ---------------------------------------------------------
-- Reports: users can report a profile or a specific message.
-- Reporting a message never reveals the sender's identity back to
-- the reporter (even for anonymous admirer messages) â€” the sender is
-- resolved server-side purely for moderation review.
-- ---------------------------------------------------------

create table if not exists reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references auth.users (id) on delete cascade not null,
  reported_user_id uuid references auth.users (id) on delete cascade not null,
  message_id uuid references messages (id) on delete set null,
  reason text not null,
  details text,
  status text not null default 'pending' check (status in ('pending', 'reviewed', 'dismissed')),
  created_at timestamptz not null default now()
);

create index if not exists reports_reported_user_idx on reports (reported_user_id);

alter table reports enable row level security;

drop policy if exists "Users can view their own submitted reports" on reports;
create policy "Users can view their own submitted reports"
  on reports for select
  using (auth.uid() = reporter_id);

drop policy if exists "Admins can view all reports" on reports;
create policy "Admins can view all reports"
  on reports for select
  using (
    exists (select 1 from profiles where id = auth.uid() and is_admin = true)
  );

-- No direct insert â€” always goes through the functions below so the
-- reported_user_id can't be spoofed and message ownership is verified.
revoke insert, update, delete on reports from authenticated, anon;
grant select on reports to authenticated;

-- Report a specific message. Resolves the sender internally without
-- ever exposing their identity to the (possibly anonymous-admirer)
-- reporter.
drop function if exists report_message(uuid, text, text);
create or replace function report_message(p_message_id uuid, p_reason text, p_details text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  my_username text;
  msg_sender uuid;
  msg_target text;
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;
  select username into my_username from profiles where id = me;

  select sender_id, target_username into msg_sender, msg_target
  from messages where id = p_message_id;

  if msg_sender is null then
    raise exception 'Message not found';
  end if;
  if msg_target <> my_username then
    raise exception 'You can only report messages sent to you';
  end if;
  if trim(coalesce(p_reason, '')) = '' then
    raise exception 'A reason is required';
  end if;

  insert into reports (reporter_id, reported_user_id, message_id, reason, details)
  values (me, msg_sender, p_message_id, p_reason, p_details);
end;
$$;

-- Report a user's profile directly (e.g. inappropriate bio/photo).
drop function if exists report_user(text, text, text);
create or replace function report_user(p_username text, p_reason text, p_details text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  clean_target text := lower(trim(p_username));
  target_id uuid;
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;
  if trim(coalesce(p_reason, '')) = '' then
    raise exception 'A reason is required';
  end if;

  select id into target_id from profiles where username = clean_target;
  if target_id is null then
    raise exception 'That username does not exist';
  end if;
  if target_id = me then
    raise exception 'You cannot report yourself';
  end if;

  insert into reports (reporter_id, reported_user_id, reason, details)
  values (me, target_id, p_reason, p_details);
end;
$$;

grant execute on function report_message(uuid, text, text) to authenticated;
grant execute on function report_user(text, text, text) to authenticated;

-- ---------------------------------------------------------
-- Direct messages: open, two-way conversation â€” but only unlocked
-- between mutual matches. The anonymous crush-messaging system above
-- is untouched; this is a separate, identified chat layer.
-- ---------------------------------------------------------

create table if not exists direct_messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid references auth.users (id) on delete cascade not null,
  recipient_id uuid references auth.users (id) on delete cascade not null,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);

create index if not exists direct_messages_conversation_idx
  on direct_messages (least(sender_id, recipient_id), greatest(sender_id, recipient_id), created_at);

alter table direct_messages enable row level security;

drop policy if exists "Users can view direct messages they sent or received" on direct_messages;
create policy "Users can view direct messages they sent or received"
  on direct_messages for select
  using (auth.uid() = sender_id or auth.uid() = recipient_id);

-- No direct insert â€” always goes through send_direct_message() so the
-- mutual-match requirement can't be bypassed.
revoke insert, update, delete on direct_messages from authenticated, anon;
grant select on direct_messages to authenticated;

-- Checks whether the caller and the given username are a current
-- mutual match (both directions).
create or replace function is_mutual_match(p_other_username text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  my_username text;
  clean_other text := lower(trim(p_other_username));
  other_id uuid;
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;
  select username into my_username from profiles where id = me;
  select id into other_id from profiles where username = clean_other;
  if other_id is null then
    return false;
  end if;

  return
    exists (select 1 from crushes where sender_id = me and target_username = clean_other)
    and exists (select 1 from crushes where sender_id = other_id and target_username = my_username);
end;
$$;

create or replace function send_direct_message(p_recipient_username text, p_body text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  clean_recipient text := lower(trim(p_recipient_username));
  recipient_id uuid;
  clean_body text := trim(p_body);
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;
  if clean_body = '' then
    raise exception 'Message cannot be empty';
  end if;
  if char_length(clean_body) > 1000 then
    raise exception 'Message is too long (max 1000 characters)';
  end if;

  select id into recipient_id from profiles where username = clean_recipient;
  if recipient_id is null then
    raise exception 'That username does not exist';
  end if;
  if recipient_id = me then
    raise exception 'You cannot message yourself';
  end if;

  if not is_mutual_match(clean_recipient) then
    raise exception 'You can only chat with mutual matches';
  end if;

  insert into direct_messages (sender_id, recipient_id, body)
  values (me, recipient_id, clean_body);
end;
$$;

-- Full conversation between the caller and the given matched username,
-- oldest first.
drop function if exists get_conversation(text);
create or replace function get_conversation(p_other_username text)
returns table(id uuid, body text, created_at timestamptz, is_mine boolean)
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  clean_other text := lower(trim(p_other_username));
  other_id uuid;
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;

  select id into other_id from profiles where username = clean_other;
  if other_id is null then
    raise exception 'That username does not exist';
  end if;

  return query
  select dm.id, dm.body, dm.created_at, (dm.sender_id = me) as is_mine
  from direct_messages dm
  where (dm.sender_id = me and dm.recipient_id = other_id)
     or (dm.sender_id = other_id and dm.recipient_id = me)
  order by dm.created_at asc;
end;
$$;

grant execute on function is_mutual_match(text) to authenticated;
grant execute on function send_direct_message(text, text) to authenticated;
grant execute on function get_conversation(text) to authenticated;

-- ---------------------------------------------------------
-- Group chat / Random chat: a single public room for all users.
-- ---------------------------------------------------------

create table if not exists group_messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid references auth.users (id) on delete cascade not null,
  body text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now()
);

create index if not exists group_messages_created_at_idx on group_messages (created_at desc);

alter table group_messages enable row level security;

drop policy if exists "Group messages are publicly readable" on group_messages;
create policy "Group messages are publicly readable"
  on group_messages for select
  using (true);

-- No direct insert â€” always goes through send_group_message()
revoke insert, update, delete on group_messages from authenticated, anon;
grant select on group_messages to anon, authenticated;

create or replace function send_group_message(p_body text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  clean_body text := trim(p_body);
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;
  if clean_body = '' then
    raise exception 'Message cannot be empty';
  end if;
  if char_length(clean_body) > 500 then
    raise exception 'Message is too long (max 500 characters)';
  end if;

  insert into group_messages (sender_id, body)
  values (me, clean_body);
end;
$$;

drop function if exists get_group_messages();
create or replace function get_group_messages()
returns table(
  id uuid,
  body text,
  created_at timestamptz,
  sender_username text,
  sender_avatar_url text,
  is_mine boolean
)
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  return query
  select
    gm.id,
    gm.body,
    gm.created_at,
    p.username,
    p.avatar_url,
    (me is not null and gm.sender_id = me) as is_mine
  from group_messages gm
  join profiles p on p.id = gm.sender_id
  order by gm.created_at desc
  limit 50;
end;
$$;

grant execute on function send_group_message(text) to authenticated;
grant execute on function get_group_messages() to anon, authenticated;

-- ---------------------------------------------------------
-- Notifications: a persistent history, backing a Notifications page.
--
--   'admirer'       -> someone new has the recipient as their crush
--                      (inserted alongside the existing toast check;
--                      the toast itself is unchanged)
--   'admin_message' -> a developer-sent personal notification to one
--                      specific user
--   'mention'       -> the recipient was @mentioned in an announcement
-- ---------------------------------------------------------

create table if not exists notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid references auth.users (id) on delete cascade not null,
  type text not null check (type in ('admirer', 'admin_message', 'mention', 'fame_gift', 'priority', 'punch')),
  title text not null,
  body text,
  link text,
  created_at timestamptz not null default now(),
  read_at timestamptz
);

create index if not exists notifications_recipient_idx on notifications (recipient_id, created_at desc);

alter table notifications enable row level security;

drop policy if exists "Users can view their own notifications" on notifications;
create policy "Users can view their own notifications"
  on notifications for select
  using (auth.uid() = recipient_id);

-- No direct insert/update â€” always goes through the functions below,
-- so admin-only sends can't be spoofed and mark-as-read can't touch
-- anyone else's notifications.
revoke insert, update, delete on notifications from authenticated, anon;
grant select on notifications to authenticated;

drop function if exists get_my_notifications();
create or replace function get_my_notifications()
returns table(id uuid, type text, title text, body text, link text, created_at timestamptz, read_at timestamptz)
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
  select n.id, n.type, n.title, n.body, n.link, n.created_at, n.read_at
  from notifications n
  where n.recipient_id = me
  order by n.created_at desc
  limit 100;
end;
$$;

create or replace function get_unread_notification_count()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  cnt integer;
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;

  select count(*) into cnt from notifications where recipient_id = me and read_at is null;
  return coalesce(cnt, 0);
end;
$$;

create or replace function mark_notification_read(p_id uuid)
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

  update notifications set read_at = now()
  where id = p_id and recipient_id = me and read_at is null;
end;
$$;

create or replace function mark_all_notifications_read()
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

  update notifications set read_at = now()
  where recipient_id = me and read_at is null;
end;
$$;

-- Admin-only: send a personal notification to one specific user.
create or replace function send_personal_notification(p_target_username text, p_title text, p_body text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  am_admin boolean;
  clean_target text := lower(trim(p_target_username));
  target_id uuid;
  clean_title text := trim(p_title);
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;

  select is_admin into am_admin from profiles where id = me;
  if not coalesce(am_admin, false) then
    raise exception 'Only admins can send personal notifications';
  end if;

  if clean_title = '' then
    raise exception 'Title is required';
  end if;

  select id into target_id from profiles where username = clean_target;
  if target_id is null then
    raise exception 'That username does not exist';
  end if;

  insert into notifications (recipient_id, type, title, body)
  values (target_id, 'admin_message', clean_title, nullif(trim(coalesce(p_body, '')), ''));
end;
$$;

-- Admin-only: post an announcement. Any @username mentions in the
-- body that match a real, registered account get a 'mention'
-- notification pointing back to the announcements page.
create or replace function post_announcement(p_title text, p_body text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  am_admin boolean;
  clean_title text := trim(p_title);
  clean_body text := trim(p_body);
  new_id uuid;
  mention text;
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;

  select is_admin into am_admin from profiles where id = me;
  if not coalesce(am_admin, false) then
    raise exception 'Only admins can post announcements';
  end if;

  if clean_title = '' or clean_body = '' then
    raise exception 'Title and body are required';
  end if;

  insert into announcements (title, body, author_id)
  values (clean_title, clean_body, me)
  returning id into new_id;

  for mention in
    select distinct lower(m[1])
    from regexp_matches(clean_body, '@([a-zA-Z0-9_]{3,20})', 'g') as m
  loop
    insert into notifications (recipient_id, type, title, body, link)
    select p.id, 'mention', 'You were mentioned in an announcement', clean_title, '/announcements'
    from profiles p
    where p.username = mention;
  end loop;

  return new_id;
end;
$$;

grant execute on function get_my_notifications() to authenticated;
grant execute on function get_unread_notification_count() to authenticated;
grant execute on function mark_notification_read(uuid) to authenticated;
grant execute on function mark_all_notifications_read() to authenticated;
grant execute on function send_personal_notification(text, text, text) to authenticated;
grant execute on function post_announcement(text, text) to authenticated;

-- ---------------------------------------------------------
-- Account deletion. Deletes the auth.users row directly â€” every
-- table in this schema references auth.users(id) with
-- "on delete cascade", so profiles, crushes, messages,
-- direct_messages, inventory_items, notifications, and reports
-- (as reporter) are all removed automatically. Runs as the function
-- owner (created via the SQL Editor, so effectively the project's
-- postgres role), which is why it's allowed to touch auth.users
-- directly â€” this is the standard Supabase pattern for self-service
-- account deletion.
--
-- Note: this does NOT clean up their uploaded avatar file in Storage.
-- Supabase blocks direct SQL deletes on storage.objects even for
-- privileged roles â€” that has to go through the Storage API instead,
-- so the frontend calls supabase.storage.from('avatars').remove(...)
-- itself right before calling this function.
-- ---------------------------------------------------------

create or replace function delete_my_account()
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;

  delete from auth.users where id = me;
end;
$$;

grant execute on function delete_my_account() to authenticated;

-- ---------------------------------------------------------
-- App Configuration
-- ---------------------------------------------------------

drop table if exists app_config cascade;
create table app_config (
  id integer primary key default 1 check (id = 1),
  ads_live boolean not null default false,
  updated_at timestamptz not null default now()
);

insert into app_config (id, ads_live) values (1, false);

create or replace function get_app_config()
returns table(ads_live boolean)
language sql
security definer
set search_path = public
as $$
  select ads_live from app_config where id = 1;
$$;

create or replace function set_ads_live(p_live boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from profiles where id = auth.uid() and is_admin = true) then
    raise exception 'Unauthorized';
  end if;
  update app_config set ads_live = p_live, updated_at = now() where id = 1;
end;
$$;

grant execute on function get_app_config() to anon, authenticated;
grant execute on function set_ads_live(boolean) to authenticated;

-- ---------------------------------------------------------
-- Admin: Admirer List
-- ---------------------------------------------------------

drop function if exists get_admin_admirer_list();
create or replace function get_admin_admirer_list()
returns table(username text, display_name text, avatar_url text, admirer_count bigint)
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  am_admin boolean;
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;
  select is_admin into am_admin from profiles where id = me;
  if not coalesce(am_admin, false) then
    raise exception 'Only admins can access this list';
  end if;

  return query
  select p.username, p.display_name, p.avatar_url, count(c.id) as admirer_count
  from profiles p
  join crushes c on c.target_username = p.username
  group by p.id, p.username, p.display_name, p.avatar_url
  having count(c.id) > 0
  order by admirer_count desc;
end;
$$;

grant execute on function get_admin_admirer_list() to authenticated;

-- ---------------------------------------------------------
-- Thoughts page
--
--  - daily_topics: one admin-posted prompt per day ("Today's thought")
--  - thoughts: one editable/deletable thought slot per account, same
--    single-slot pattern as crushes
--  - thought_likes: liking costs the liker 1 coin and gives the
--    thought's author +1 fame; can't like your own thought or the
--    same thought twice
-- ---------------------------------------------------------

create table if not exists daily_topics (
  id uuid primary key default gen_random_uuid(),
  topic text not null,
  posted_by uuid references auth.users (id) on delete set null,
  active_date date not null unique default current_date,
  created_at timestamptz not null default now()
);

alter table daily_topics enable row level security;

drop policy if exists "Daily topics are publicly readable" on daily_topics;
create policy "Daily topics are publicly readable"
  on daily_topics for select
  using (true);

-- No direct insert â€” always goes through post_daily_topic() so only
-- admins can set it.
revoke insert, update, delete on daily_topics from authenticated, anon;
grant select on daily_topics to anon, authenticated;

create table if not exists thoughts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid references auth.users (id) on delete cascade not null unique,
  body text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table thoughts enable row level security;

drop policy if exists "Thoughts are publicly readable" on thoughts;
create policy "Thoughts are publicly readable"
  on thoughts for select
  using (true);

-- No direct insert/update/delete â€” always goes through set_thought()
-- and delete_my_thought() below.
revoke insert, update, delete on thoughts from authenticated, anon;
grant select on thoughts to anon, authenticated;

create table if not exists thought_likes (
  id uuid primary key default gen_random_uuid(),
  thought_id uuid references thoughts (id) on delete cascade not null,
  liker_id uuid references auth.users (id) on delete cascade not null,
  created_at timestamptz not null default now(),
  unique (thought_id, liker_id)
);

create index if not exists thought_likes_thought_idx on thought_likes (thought_id);

alter table thought_likes enable row level security;

drop policy if exists "Thought likes are publicly readable" on thought_likes;
create policy "Thought likes are publicly readable"
  on thought_likes for select
  using (true);

-- No direct insert/delete â€” always goes through like_thought() below,
-- so the coin/fame accounting can't be bypassed.
revoke insert, update, delete on thought_likes from authenticated, anon;
grant select on thought_likes to anon, authenticated;

-- Admin-only: set (or update) today's featured topic.
create or replace function post_daily_topic(p_topic text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  am_admin boolean;
  clean_topic text := trim(p_topic);
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;

  select is_admin into am_admin from profiles where id = me;
  if not coalesce(am_admin, false) then
    raise exception 'Only admins can post the daily topic';
  end if;

  if clean_topic = '' then
    raise exception 'Topic cannot be empty';
  end if;

  insert into daily_topics (topic, posted_by, active_date)
  values (clean_topic, me, current_date)
  on conflict (active_date)
  do update set topic = excluded.topic, posted_by = excluded.posted_by, created_at = now();
end;
$$;

-- Today's topic, computed from the database's own clock (avoids any
-- timezone mismatch with the client's idea of "today").
drop function if exists get_todays_topic();
create or replace function get_todays_topic()
returns table(topic text, active_date date)
language sql
security definer
set search_path = public
as $$
  select topic, active_date from daily_topics where active_date = current_date;
$$;

-- Set (or change) the caller's single thought. Same single-slot,
-- freely-changeable pattern as crushes.
create or replace function set_thought(p_body text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  clean_body text := trim(p_body);
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;
  if clean_body = '' then
    raise exception 'Thought cannot be empty';
  end if;
  if char_length(clean_body) > 500 then
    raise exception 'Thought is too long (max 500 characters)';
  end if;

  insert into thoughts (author_id, body, updated_at)
  values (me, clean_body, now())
  on conflict (author_id)
  do update set body = excluded.body, updated_at = now();
end;
$$;

create or replace function delete_my_thought()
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
  delete from thoughts where author_id = me;
end;
$$;

-- Public feed of everyone's thoughts, newest-updated first, with like
-- counts and whether the caller has liked / owns each one. Works for
-- logged-out viewers too (me may be null) so the page can stay public.
drop function if exists get_thoughts_feed();
create or replace function get_thoughts_feed()
returns table(
  id uuid,
  author_username text,
  author_avatar_url text,
  body text,
  like_count integer,
  liked_by_me boolean,
  is_mine boolean,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  return query
  select
    t.id,
    p.username as author_username,
    p.avatar_url as author_avatar_url,
    t.body,
    (select count(*) from thought_likes tl where tl.thought_id = t.id)::integer as like_count,
    (me is not null and exists (
      select 1 from thought_likes tl2 where tl2.thought_id = t.id and tl2.liker_id = me
    )) as liked_by_me,
    (me is not null and t.author_id = me) as is_mine,
    t.created_at,
    t.updated_at
  from thoughts t
  join profiles p on p.id = t.author_id
  order by t.updated_at desc
  limit 100;
end;
$$;

-- Like a thought: costs the liker 1 coin, gives the thought's author
-- +1 fame. Can't like your own thought or the same thought twice.
create or replace function like_thought(p_thought_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  thought_author uuid;
  balance integer;
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;

  select author_id into thought_author from thoughts where id = p_thought_id;
  if thought_author is null then
    raise exception 'Thought not found';
  end if;
  if thought_author = me then
    raise exception 'You cannot like your own thought';
  end if;
  if exists (select 1 from thought_likes where thought_id = p_thought_id and liker_id = me) then
    raise exception 'You already liked this thought';
  end if;

  select coins into balance from profiles where id = me;
  if balance is null or balance < 1 then
    raise exception 'Not enough coins to like';
  end if;

  update profiles set coins = coins - 1 where id = me;
  update profiles set fame = fame + 1 where id = thought_author;

  insert into thought_likes (thought_id, liker_id) values (p_thought_id, me);

  insert into notifications (recipient_id, type, title, link)
  values (thought_author, 'fame_gift', 'ðŸ’­ Someone liked your thought! +1 fame', '/thoughts');
end;
$$;

grant execute on function post_daily_topic(text) to authenticated;
grant execute on function get_todays_topic() to anon, authenticated;
grant execute on function set_thought(text) to authenticated;
grant execute on function delete_my_thought() to authenticated;
grant execute on function get_thoughts_feed() to anon, authenticated;
grant execute on function like_thought(uuid) to authenticated;

-- ---------------------------------------------------------
-- Fame leaderboard: gated behind a minimum user count, and only
-- shows accounts that explicitly opted in.
-- ---------------------------------------------------------

-- Record the caller's answer to "do you want to be featured on the
-- leaderboard if you rank in the top 10?" â€” null means not asked yet.
create or replace function set_leaderboard_opt_in(p_opt_in boolean)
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
  update profiles set leaderboard_opt_in = p_opt_in where id = me;
end;
$$;

-- Total registered accounts, for the "not enough users yet" gate.
create or replace function get_total_user_count()
returns integer
language sql
security definer
set search_path = public
as $$
  select count(*)::integer from profiles;
$$;

-- Top 10 by fame, opted-in accounts only, and only once at least 25
-- accounts exist overall (returns empty before that point).
drop function if exists get_leaderboard();
create or replace function get_leaderboard()
returns table(username text, avatar_url text, fame integer, gender text, relationship_status text)
language sql
security definer
set search_path = public
as $$
  select p.username, p.avatar_url, p.fame, p.gender, p.relationship_status
  from profiles p
  where p.leaderboard_opt_in = true
    and (select count(*) from profiles) >= 25
  order by p.fame desc, p.username asc
  limit 10;
$$;

-- The caller's fame rank among every profile (same sort as the board:
-- fame desc, then username asc). Rank is 1-indexed; opted_in says whether
-- they can appear in the public top 10.
drop function if exists get_my_leaderboard_rank();
create or replace function get_my_leaderboard_rank()
returns table(rank integer, fame integer, opted_in boolean, total_users integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    return;
  end if;

  return query
  select
    (
      select count(*)::integer + 1
      from profiles other
      where other.id <> me_p.id
        and (
          other.fame > me_p.fame
          or (other.fame = me_p.fame and other.username < me_p.username)
        )
    ) as rank,
    me_p.fame,
    coalesce(me_p.leaderboard_opt_in, false) as opted_in,
    (select count(*)::integer from profiles) as total_users
  from profiles me_p
  where me_p.id = me;
end;
$$;

grant execute on function set_leaderboard_opt_in(boolean) to authenticated;
grant execute on function get_total_user_count() to anon, authenticated;
grant execute on function get_leaderboard() to anon, authenticated;
grant execute on function get_my_leaderboard_rank() to authenticated;

-- ---------------------------------------------------------
-- Home Slider: Customizable slides for the Home page
-- ---------------------------------------------------------

create table if not exists home_slides (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  image_url text,
  button_text text,
  button_link text,
  priority integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table home_slides enable row level security;

drop policy if exists "Home slides are publicly readable" on home_slides;
create policy "Home slides are publicly readable"
  on home_slides for select
  using (is_active = true);

drop policy if exists "Admins can insert home slides" on home_slides;
create policy "Admins can insert home slides"
  on home_slides for insert
  with check (
    exists (select 1 from profiles where id = auth.uid() and is_admin = true)
  );

drop policy if exists "Admins can update home slides" on home_slides;
create policy "Admins can update home slides"
  on home_slides for update
  using (
    exists (select 1 from profiles where id = auth.uid() and is_admin = true)
  );

drop policy if exists "Admins can delete home slides" on home_slides;
create policy "Admins can delete home slides"
  on home_slides for delete
  using (
    exists (select 1 from profiles where id = auth.uid() and is_admin = true)
  );

grant select on home_slides to anon, authenticated;
grant insert, update, delete on home_slides to authenticated;

-- ---------------------------------------------------------
-- Polls: admin-created, one vote per account per poll.
-- ---------------------------------------------------------

create table if not exists polls (
  id uuid primary key default gen_random_uuid(),
  question text not null,
  type text not null default 'A',
  image_url text,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  closed_at timestamptz
);

-- Ensure columns exist if table was already created
alter table polls add column if not exists type text not null default 'A';
alter table polls add column if not exists image_url text;
alter table polls add column if not exists description text;

create table if not exists poll_options (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid references polls (id) on delete cascade not null,
  label text not null,
  image_url text,
  color text,
  author_id uuid references auth.users (id),
  is_approved boolean not null default true,
  position integer not null default 0
);

-- Ensure columns exist if table was already created
alter table poll_options add column if not exists image_url text;
alter table poll_options add column if not exists color text;
alter table poll_options add column if not exists author_id uuid references auth.users (id);
alter table poll_options add column if not exists is_approved boolean not null default true;

create table if not exists poll_votes (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid references polls (id) on delete cascade not null,
  option_id uuid references poll_options (id) on delete cascade not null,
  voter_id uuid references auth.users (id) on delete cascade not null,
  is_paid boolean not null default false,
  created_at timestamptz not null default now()
);

-- Ensure columns exist if table was already created
alter table poll_votes add column if not exists is_paid boolean not null default false;

create index if not exists poll_options_poll_idx on poll_options (poll_id);
create index if not exists poll_votes_poll_idx on poll_votes (poll_id);
create index if not exists poll_votes_voter_poll_idx on poll_votes (voter_id, poll_id);

alter table polls enable row level security;
drop policy if exists "Polls are publicly readable" on polls;
create policy "Polls are publicly readable" on polls for select using (true);
revoke insert, update, delete on polls from authenticated, anon;
grant select on polls to anon, authenticated;

alter table poll_options enable row level security;
drop policy if exists "Poll options are publicly readable" on poll_options;
create policy "Poll options are publicly readable" on poll_options for select using (true);
revoke insert, update, delete on poll_options from authenticated, anon;
grant select on poll_options to anon, authenticated;

alter table poll_votes enable row level security;
drop policy if exists "Users can view their own votes" on poll_votes;
create policy "Users can view their own votes" on poll_votes for select using (auth.uid() = voter_id);
revoke insert, update, delete on poll_votes from authenticated, anon;
grant select on poll_votes to authenticated;

-- Admin-only: create a poll with 2+ options in one call.
drop function if exists create_poll(text, text[]);
drop function if exists create_poll(text, jsonb);
drop function if exists create_poll(text, jsonb, text, text);
drop function if exists create_poll(text, jsonb, text, text, text);

create or replace function create_poll(p_question text, p_options jsonb, p_type text default 'A', p_image_url text default null, p_description text default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  am_admin boolean;
  clean_question text := trim(p_question);
  new_poll_id uuid;
  opt jsonb;
  idx integer := 0;
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;
  select is_admin into am_admin from profiles where id = me;
  if not coalesce(am_admin, false) then
    raise exception 'Only admins can create polls';
  end if;
  if clean_question = '' then
    raise exception 'Question is required';
  end if;

  insert into polls (question, created_by, type, image_url, description)
  values (clean_question, me, p_type, p_image_url, p_description)
  returning id into new_poll_id;

  for opt in select * from jsonb_array_elements(p_options) loop
    insert into poll_options (poll_id, label, image_url, color, position)
    values (new_poll_id, trim(opt->>'label'), opt->>'image_url', opt->>'color', idx);
    idx := idx + 1;
  end loop;

  return new_poll_id;
end;
$$;

-- All polls with their options, live vote counts, and which option
-- the caller voted for TODAY (free vote).
drop function if exists get_polls();
create or replace function get_polls()
returns table(
  poll_id uuid,
  question text,
  poll_description text,
  poll_type text,
  poll_image_url text,
  created_at timestamptz,
  closed_at timestamptz,
  option_id uuid,
  option_label text,
  option_image_url text,
  option_color text,
  is_approved boolean,
  vote_count bigint,
  my_option_id uuid
)
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  return query
  select
    p.id as poll_id,
    p.question,
    p.description as poll_description,
    p.type as poll_type,
    p.image_url as poll_image_url,
    p.created_at,
    p.closed_at,
    o.id as option_id,
    o.label as option_label,
    o.image_url as option_image_url,
    o.color as option_color,
    o.is_approved,
    (select count(*) from poll_votes v where v.option_id = o.id)::bigint as vote_count,
    case when me is null then null else
      (select v2.option_id from poll_votes v2
       where v2.poll_id = p.id
         and v2.voter_id = me
         and v2.is_paid = false
         and v2.created_at::date = current_date
       limit 1)
    end as my_option_id
  from polls p
  join poll_options o on o.poll_id = p.id
  order by p.created_at desc, o.position asc;
end;
$$;

-- User: Submit a custom option for a Type B poll.
create or replace function submit_poll_option(p_poll_id uuid, p_label text, p_image_url text default null, p_color text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  v_type text;
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;

  select type into v_type from polls where id = p_poll_id;
  if v_type <> 'B' then
    raise exception 'This poll does not allow community suggestions';
  end if;

  insert into poll_options (poll_id, label, image_url, color, author_id, is_approved)
  values (p_poll_id, trim(p_label), p_image_url, p_color, me, false);
end;
$$;

-- User: Join a Weekly Contest (Type W). Costs 10 coins.
create or replace function join_contest_poll(p_poll_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  v_type text;
  v_username text;
  v_avatar text;
  v_coins integer;
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;

  select type into v_type from polls where id = p_poll_id;
  if v_type <> 'W' then
    raise exception 'This is not a contest poll';
  end if;

  select username, avatar_url, coins into v_username, v_avatar, v_coins from profiles where id = me;

  if v_coins < 10 then
    raise exception 'You need 10 coins to join';
  end if;

  if exists (select 1 from poll_options where poll_id = p_poll_id and author_id = me) then
    raise exception 'You already joined this contest';
  end if;

  update profiles set coins = coins - 10 where id = me;

  insert into poll_options (poll_id, label, image_url, color, author_id, is_approved)
  values (p_poll_id, v_username, v_avatar, '#F59E0B', me, true);
end;
$$;

-- Admin: Close poll and payout winner (if Weekly Contest).
create or replace function close_poll(p_poll_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  am_admin boolean;
  v_type text;
  v_winner_id uuid;
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;
  select is_admin into am_admin from profiles where id = me;
  if not coalesce(am_admin, false) then
    raise exception 'Only admins can close polls';
  end if;

  select type into v_type from polls where id = p_poll_id;

  update polls set closed_at = now() where id = p_poll_id and closed_at is null;

  -- Payout logic for Weekly Contest
  if v_type = 'W' then
     -- Find the option with most votes
     select author_id into v_winner_id
     from poll_options o
     where o.poll_id = p_poll_id
     order by (select count(*) from poll_votes v where v.option_id = o.id) desc
     limit 1;

     if v_winner_id is not null then
        update profiles set coins = coins + 500 where id = v_winner_id;

        insert into notifications (recipient_id, type, title, body)
        values (v_winner_id, 'admin_message', 'ðŸ† You won the Weekly Contest!', 'You have been awarded 500 coins.');
     end if;
  end if;
end;
$$;

-- Admin: Approve a suggested user option.
create or replace function approve_poll_option(p_option_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  am_admin boolean;
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;
  select is_admin into am_admin from profiles where id = me;
  if not coalesce(am_admin, false) then
    raise exception 'Only admins can approve options';
  end if;

  update poll_options set is_approved = true where id = p_option_id;
end;
$$;

-- Admin: Reject / Delete a suggested user option.
create or replace function reject_poll_option(p_option_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  am_admin boolean;
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;
  select is_admin into am_admin from profiles where id = me;
  if not coalesce(am_admin, false) then
    raise exception 'Only admins can reject options';
  end if;

  delete from poll_options where id = p_option_id;
end;
$$;

grant execute on function create_poll(text, jsonb, text, text, text) to authenticated;
grant execute on function get_polls() to anon, authenticated;
grant execute on function submit_poll_option(uuid, text, text, text) to authenticated;
grant execute on function join_contest_poll(uuid) to authenticated;
grant execute on function close_poll(uuid) to authenticated;
grant execute on function approve_poll_option(uuid) to authenticated;
grant execute on function reject_poll_option(uuid) to authenticated;

-- ---------------------------------------------------------
-- Profile likes: unlike thought_likes, repeatable â€” a person can
-- like the same profile as many times as they want. Each like costs
-- the liker 1 coin and gives the profile owner +1 fame.
-- ---------------------------------------------------------

create table if not exists profile_likes (
  id uuid primary key default gen_random_uuid(),
  target_id uuid references auth.users (id) on delete cascade not null,
  liker_id uuid references auth.users (id) on delete cascade not null,
  is_anonymous boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists profile_likes_target_idx on profile_likes (target_id);

alter table profile_likes enable row level security;

drop policy if exists "Profile likes are publicly readable" on profile_likes;
create policy "Profile likes are publicly readable"
  on profile_likes for select
  using (true);

-- No direct insert â€” always goes through like_profile() below, so
-- the coin/fame accounting can't be bypassed.
revoke insert, update, delete on profile_likes from authenticated, anon;
grant select on profile_likes to anon, authenticated;

-- Like a profile: costs the liker 1 coin, gives the profile owner +1
-- fame. Repeatable â€” no limit on how many times the same person can
-- like the same profile. The liker chooses per-like whether to stay
-- anonymous or be named in the resulting notification.
--
-- Dropped first: adding p_anonymous is a signature change, and
-- CREATE OR REPLACE can't add a parameter to an existing function.
drop function if exists like_profile(text);
create or replace function like_profile(p_username text, p_anonymous boolean default true)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  my_username text;
  clean_target text := lower(trim(p_username));
  target_id uuid;
  balance integer;
  notif_title text;
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;
  select username into my_username from profiles where id = me;

  select id into target_id from profiles where username = clean_target;
  if target_id is null then
    raise exception 'That username does not exist';
  end if;
  if target_id = me then
    raise exception 'You cannot like your own profile';
  end if;

  select coins into balance from profiles where id = me;
  if balance is null or balance < 1 then
    raise exception 'Not enough coins to like';
  end if;

  update profiles set coins = coins - 1 where id = me;
  update profiles set fame = fame + 1 where id = target_id;

  insert into profile_likes (target_id, liker_id, is_anonymous) values (target_id, me, p_anonymous);

  if p_anonymous then
    notif_title := 'ðŸ§¡ Someone liked your profile! +1 fame';
  else
    notif_title := 'ðŸ§¡ @' || my_username || ' liked your profile! +1 fame';
  end if;

  insert into notifications (recipient_id, type, title, link)
  values (target_id, 'fame_gift', notif_title, '/profile');
end;
$$;

-- Total like count for a profile.
create or replace function get_profile_like_count(p_username text)
returns integer
language sql
security definer
set search_path = public
as $$
  select count(*)::integer
  from profile_likes pl
  join profiles p on p.id = pl.target_id
  where p.username = lower(trim(p_username));
$$;

grant execute on function like_profile(text, boolean) to authenticated;
grant execute on function get_profile_like_count(text) to anon, authenticated;


-- Grant coins from a direct Google Play purchase.
create or replace function grant_coins(p_amount integer)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  new_balance integer;
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;

  update profiles
  set coins = coins + p_amount
  where id = me
  returning coins into new_balance;

  return new_balance;
end;
$$;

grant execute on function grant_coins(integer) to authenticated;

-- ---------------------------------------------------------
-- Rewarded ads: watching one grants either coins or a free spin
-- (the person's choice per watch). Rate-limited since there's no
-- server-side ad verification â€” a determined client could call this
-- without truly watching, so the daily cap keeps the blast radius
-- small either way.
-- ---------------------------------------------------------

alter table profiles add column if not exists ad_free_spins integer not null default 0;
alter table profiles add column if not exists ad_rewards_today integer not null default 0;
alter table profiles add column if not exists ad_rewards_date date;

drop function if exists claim_ad_reward(text);
create or replace function claim_ad_reward(p_reward_type text)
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
  if p_reward_type not in ('coins', 'spin') then
    raise exception 'Invalid reward type';
  end if;

  select ad_rewards_today, ad_rewards_date into today_count, last_date from profiles where id = me;
  if last_date is null or last_date < current_date then
    today_count := 0;
  end if;
  if today_count >= daily_cap then
    raise exception 'Daily ad reward limit reached â€” try again tomorrow';
  end if;

  if p_reward_type = 'coins' then
    update profiles
    set coins = coins + coin_reward,
        ad_rewards_today = today_count + 1,
        ad_rewards_date = current_date
    where id = me
    returning coins, ad_free_spins into coins_out, spins_out;
  else
    update profiles
    set ad_free_spins = ad_free_spins + 1,
        ad_rewards_today = today_count + 1,
        ad_rewards_date = current_date
    where id = me
    returning coins, ad_free_spins into coins_out, spins_out;
  end if;

  return query select coins_out, spins_out;
end;
$$;

grant execute on function claim_ad_reward(text) to authenticated;

-- Spend a free spin (from watching a rewarded ad) before falling back to
-- coins. The prize pool matches the fifteen sectors rendered by the wheel.
--
-- An empty purse returns a row with a null item_type instead of raising.
-- That keeps an expected "can't afford it" turn from surfacing as a failed
-- HTTP request in the browser console. The profile row is locked for update
-- so two fast taps cannot both spend the same coins.
drop function if exists spin_wheel();
create or replace function spin_wheel()
returns table(item_type text, new_balance integer, inventory_id uuid)
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  spin_cost constant integer := 10;
  coin_prize constant integer := 3;
  prize_pool constant text[] := array[
    'fire', 'star', 'clover', 'mirror', 'sword',
    'arrow', 'magnet', 'shield', 'lighter', 'spear',
    'pettreat', 'petmedicine', 'pettoy', 'punching_gloves', 'coins'
  ];
  balance integer;
  free_spins integer;
  won_item text;
  new_id uuid;
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;

  select coins, ad_free_spins into balance, free_spins
  from profiles
  where id = me
  for update;

  if not found then
    return query select null::text, null::integer, null::uuid;
    return;
  end if;

  if free_spins is not null and free_spins > 0 then
    update profiles set ad_free_spins = ad_free_spins - 1 where id = me;
  else
    if balance is null or balance < spin_cost then
      return query select null::text, balance, null::uuid;
      return;
    end if;
    update profiles set coins = coins - spin_cost where id = me returning coins into balance;
  end if;

  won_item := prize_pool[1 + floor(random() * array_length(prize_pool, 1))::integer];

  if won_item = 'coins' then
    update profiles set coins = coins + coin_prize where id = me returning coins into balance;
    new_id := null;
  else
    insert into inventory_items (owner_id, item_type)
    values (me, won_item)
    returning id into new_id;
  end if;

  return query select won_item, balance, new_id;
end;
$$;

revoke all on function spin_wheel() from public, anon;
grant execute on function spin_wheel() to authenticated;

-- ---------------------------------------------------------
-- Wishlists system (Shopee & Game Top-ups with Affiliate Tracking)
-- ---------------------------------------------------------

create table if not exists wishlists (
  id uuid primary key default gen_random_uuid(),
  poster_id text not null,
  poster_username text,
  original_link text not null,
  affiliate_link text not null,
  type text not null check (type in ('shopee', 'game')),
  game_name text,
  title text,
  image_url text,
  mlbb_user_id text,
  mlbb_zone_id text,
  recipient_id text,
  recipient_server text,
  has_gift_delivery boolean not null default false,
  click_count integer default 0,
  status text default 'active',
  created_at timestamptz default now()
);

alter table wishlists add column if not exists mlbb_user_id text;
alter table wishlists add column if not exists mlbb_zone_id text;
alter table wishlists add column if not exists recipient_id text;
alter table wishlists add column if not exists recipient_server text;
alter table wishlists add column if not exists has_gift_delivery boolean not null default false;

create index if not exists wishlists_poster_idx on wishlists (poster_id);
create index if not exists wishlists_status_created_idx on wishlists (status, created_at desc);

alter table wishlists enable row level security;

drop policy if exists "Wishlists are publicly readable" on wishlists;
create policy "Wishlists are publicly readable"
  on wishlists for select
  using (true);

drop policy if exists "Authenticated users can insert wishlists" on wishlists;
create policy "Authenticated users can insert wishlists"
  on wishlists for insert
  with check (auth.role() = 'authenticated');

drop policy if exists "Wishlists can be updated for click count" on wishlists;
create policy "Wishlists can be updated for click count"
  on wishlists for update
  using (true);

grant select, insert, update on wishlists to anon, authenticated;
grant delete on public.wishlists to authenticated;

drop policy if exists "Wish owners can delete wishlists" on public.wishlists;
create policy "Wish owners can delete wishlists"
  on public.wishlists for delete
  to authenticated
  using (poster_id = auth.uid()::text);

-- Private shipping information for optional Shopee gift delivery.
create table if not exists public.wishlist_delivery_details (
  wishlist_id uuid primary key references public.wishlists(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  recipient_name text not null,
  recipient_phone text not null,
  delivery_address text not null,
  created_at timestamptz not null default now()
);

alter table public.wishlist_delivery_details enable row level security;

drop policy if exists "Wish owners can read gift delivery details" on public.wishlist_delivery_details;
create policy "Wish owners can read gift delivery details"
  on public.wishlist_delivery_details for select to authenticated
  using (owner_id = auth.uid());

drop policy if exists "Wish owners can save gift delivery details" on public.wishlist_delivery_details;
create policy "Wish owners can save gift delivery details"
  on public.wishlist_delivery_details for insert to authenticated
  with check (
    owner_id = auth.uid()
    and exists (
      select 1 from public.wishlists w
      where w.id = wishlist_id and w.poster_id = auth.uid()::text
        and w.type = 'shopee' and w.has_gift_delivery = true
    )
  );

drop policy if exists "Wish owners can update gift delivery details" on public.wishlist_delivery_details;
create policy "Wish owners can update gift delivery details"
  on public.wishlist_delivery_details for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists "Wish owners can delete gift delivery details" on public.wishlist_delivery_details;
create policy "Wish owners can delete gift delivery details"
  on public.wishlist_delivery_details for delete to authenticated
  using (owner_id = auth.uid());

revoke all on public.wishlist_delivery_details from anon, authenticated;
grant select, insert, update, delete on public.wishlist_delivery_details to authenticated;

create or replace function public.get_wishlist_delivery_details(p_wishlist_id uuid)
returns table(recipient_name text, recipient_phone text, delivery_address text)
language sql stable security definer set search_path = ''
as $$
  select d.recipient_name, d.recipient_phone, d.delivery_address
  from public.wishlist_delivery_details d
  join public.wishlists w on w.id = d.wishlist_id
  where d.wishlist_id = p_wishlist_id and auth.uid() is not null
    and w.type = 'shopee' and w.status = 'active' and w.has_gift_delivery = true;
$$;

revoke all on function public.get_wishlist_delivery_details(uuid) from public, anon;
grant execute on function public.get_wishlist_delivery_details(uuid) to authenticated;

-- ---------------------------------------------------------
-- Admin-curated suggested affiliate products
-- ---------------------------------------------------------

create table if not exists public.suggested_products (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(trim(title)) between 1 and 120),
  description text check (description is null or char_length(description) <= 240),
  image_url text,
  affiliate_url text not null check (affiliate_url ~ '^https://'),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint suggested_products_image_https check (image_url is null or image_url ~ '^https://')
);

create index if not exists suggested_products_created_at_idx
  on public.suggested_products (created_at desc);

alter table public.suggested_products enable row level security;

drop policy if exists "Suggested products are publicly readable" on public.suggested_products;
create policy "Suggested products are publicly readable"
  on public.suggested_products for select
  using (true);

drop policy if exists "Admins can add suggested products" on public.suggested_products;
create policy "Admins can add suggested products"
  on public.suggested_products for insert to authenticated
  with check (
    created_by = auth.uid()
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin = true)
  );

drop policy if exists "Admins can remove suggested products" on public.suggested_products;
create policy "Admins can remove suggested products"
  on public.suggested_products for delete to authenticated
  using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin = true));

grant select on public.suggested_products to anon, authenticated;
grant insert, delete on public.suggested_products to authenticated;

-- =========================================================
-- Shared anime character battle rounds and votes
-- =========================================================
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

-- =========================================================
-- Anime battle discussion
-- =========================================================
create table if not exists public.anime_character_battle_comments (
  id uuid primary key default extensions.gen_random_uuid(),
  round_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  parent_id uuid references public.anime_character_battle_comments(id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 500),
  vote_character_id bigint not null,
  created_at timestamptz not null default now()
);

create index if not exists anime_character_battle_comments_round_created_idx
  on public.anime_character_battle_comments (round_id, created_at asc);

create table if not exists public.anime_character_battle_comment_likes (
  comment_id uuid not null references public.anime_character_battle_comments(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (comment_id, user_id)
);

alter table public.anime_character_battle_comments enable row level security;
alter table public.anime_character_battle_comment_likes enable row level security;
revoke all on public.anime_character_battle_comments from anon, authenticated;
revoke all on public.anime_character_battle_comment_likes from anon, authenticated;

create or replace function public.get_anime_character_battle_comments(p_round_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id,
    'parent_id', c.parent_id,
    'body', c.body,
    'created_at', c.created_at,
    'username', p.username,
    'display_name', p.display_name,
    'avatar_url', p.avatar_url,
    'vote_character_id', c.vote_character_id,
    'like_count', (select count(*) from public.anime_character_battle_comment_likes l where l.comment_id = c.id),
    'liked_by_me', exists (select 1 from public.anime_character_battle_comment_likes l where l.comment_id = c.id and l.user_id = auth.uid())
  ) order by c.created_at asc), '[]'::jsonb)
  from public.anime_character_battle_comments c
  join public.profiles p on p.id = c.user_id
  join public.anime_character_battle_state s on s.slot = 1 and s.round_id = c.round_id
  where c.round_id = p_round_id;
$$;

create or replace function public.post_anime_character_battle_comment(p_round_id uuid, p_body text, p_parent_id uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  battle public.anime_character_battle_state%rowtype;
  chosen_character bigint;
  new_comment_id uuid;
begin
  if me is null then raise exception 'Sign in to comment'; end if;
  if char_length(trim(coalesce(p_body, ''))) not between 1 and 500 then
    raise exception 'Comments must be between 1 and 500 characters';
  end if;
  select * into battle from public.anime_character_battle_state where slot = 1 for update;
  if battle.slot is null or battle.round_id <> p_round_id or battle.ends_at <= now() then
    raise exception 'This battle has ended';
  end if;
  select v.character_id into chosen_character from public.anime_character_battle_votes v
    where v.round_id = p_round_id and v.user_id = me;
  if chosen_character is null then raise exception 'Vote in this battle before commenting'; end if;
  if p_parent_id is not null and not exists (
    select 1 from public.anime_character_battle_comments c
    where c.id = p_parent_id and c.round_id = p_round_id and c.parent_id is null
  ) then raise exception 'Replies must belong to a comment in this battle'; end if;

  insert into public.anime_character_battle_comments (round_id, user_id, parent_id, body, vote_character_id)
  values (p_round_id, me, p_parent_id, trim(p_body), chosen_character)
  returning id into new_comment_id;
  return new_comment_id;
end;
$$;

create or replace function public.toggle_anime_character_battle_comment_like(p_comment_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  battle public.anime_character_battle_state%rowtype;
begin
  if me is null then raise exception 'Sign in to like comments'; end if;
  select * into battle from public.anime_character_battle_state where slot = 1 for update;
  if battle.slot is null or battle.ends_at <= now() then raise exception 'This battle has ended'; end if;
  if not exists (
    select 1 from public.anime_character_battle_comments c
    where c.id = p_comment_id and c.round_id = battle.round_id
  ) then raise exception 'Comment not found in the active battle'; end if;

  insert into public.anime_character_battle_comment_likes (comment_id, user_id)
  values (p_comment_id, me) on conflict do nothing;
  if found then return true; end if;
  delete from public.anime_character_battle_comment_likes where comment_id = p_comment_id and user_id = me;
  return false;
end;
$$;

revoke all on function public.get_anime_character_battle_comments(uuid) from public;
revoke all on function public.post_anime_character_battle_comment(uuid, text, uuid) from public, anon;
revoke all on function public.toggle_anime_character_battle_comment_like(uuid) from public, anon;
grant execute on function public.get_anime_character_battle_comments(uuid) to anon, authenticated;
grant execute on function public.post_anime_character_battle_comment(uuid, text, uuid) to authenticated;
grant execute on function public.toggle_anime_character_battle_comment_like(uuid) to authenticated;


-- Anime character battle comment expiry
-- Remove discussion content as soon as a battle rolls over, and clean up
-- expired rounds even if nobody visits the Anime page to start the next one.
create or replace function public.delete_previous_anime_character_battle_comments()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.round_id is distinct from new.round_id then
    delete from public.anime_character_battle_comments where round_id = old.round_id;
  end if;
  return new;
end;
$$;

revoke all on function public.delete_previous_anime_character_battle_comments() from public, anon, authenticated;

drop trigger if exists anime_character_battle_clear_previous_comments
  on public.anime_character_battle_state;
create trigger anime_character_battle_clear_previous_comments
after update of round_id on public.anime_character_battle_state
for each row
when (old.round_id is distinct from new.round_id)
execute function public.delete_previous_anime_character_battle_comments();

create or replace function public.cleanup_expired_anime_character_battle_comments()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  removed_count bigint;
begin
  delete from public.anime_character_battle_comments c
  where c.round_id <> coalesce(
    (select s.round_id from public.anime_character_battle_state s where s.slot = 1 and s.ends_at > now()),
    '00000000-0000-0000-0000-000000000000'::uuid
  );
  get diagnostics removed_count = row_count;
  return removed_count;
end;
$$;

revoke all on function public.cleanup_expired_anime_character_battle_comments() from public, anon, authenticated;

do $schedule$
declare
  existing_job_id bigint;
begin
  select jobid into existing_job_id
  from cron.job
  where jobname = 'cleanup-anime-character-battle-comments';

  if existing_job_id is not null then
    perform cron.unschedule(existing_job_id);
  end if;

  perform cron.schedule(
    'cleanup-anime-character-battle-comments',
    '* * * * *',
    $command$select public.cleanup_expired_anime_character_battle_comments();$command$
  );
end;
$schedule$;


-- Word based whisper search
-- Match each word in a search query so multiword searches can find posts
-- that contain only part of the query. Results remain ordered by the feed's
-- existing recency or ranking rules.

create or replace function public.get_whispers_v4(
  p_search text default '', p_tag text default '', p_parent_id uuid default null
)
returns table(
  id uuid, body text, color text, tags text[], is_anonymous boolean,
  author_username text, author_avatar_url text, like_count bigint,
  liked_by_me boolean, reply_count bigint, attached_music jsonb,
  image_path text, created_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  return query
  select
    w.id, w.body, w.color, w.tags, w.is_anonymous,
    case when w.is_anonymous then null else p.username end,
    case when w.is_anonymous then null else p.avatar_url end,
    (select count(*) from public.whisper_likes wl where wl.whisper_id = w.id),
    case when me is null then false else exists (
      select 1 from public.whisper_likes wl2
      where wl2.whisper_id = w.id and wl2.user_id = me
    ) end,
    (select count(*) from public.whispers r where r.parent_id = w.id),
    w.attached_music, w.image_path, w.created_at
  from public.whispers w
  left join public.profiles p on p.id = w.user_id
  where ((p_parent_id is null and w.parent_id is null) or w.parent_id = p_parent_id)
    and (
      coalesce(trim(p_search), '') = ''
      or exists (
        select 1
        from unnest(regexp_split_to_array(lower(trim(p_search)), '[^[:alnum:]_]+')) as term
        where char_length(term) >= 2
          and (
            w.body ilike '%' || term || '%'
            or (not w.is_anonymous and p.username ilike '%' || term || '%')
          )
      )
    )
    and (coalesce(trim(p_tag), '') = '' or lower(trim(p_tag)) = any(w.tags))
  order by w.created_at desc
  limit 100;
end;
$$;

grant execute on function public.get_whispers_v4(text, text, uuid) to anon, authenticated;

drop function if exists public.get_whisper_feed(text, text, integer, integer);
create or replace function public.get_whisper_feed(
  p_search text default '', p_tag text default '', p_limit integer default 10, p_offset integer default 0
)
returns table(
  id uuid, body text, color text, tags text[], is_anonymous boolean,
  author_username text, author_avatar_url text, like_count bigint,
  liked_by_me boolean, reply_count bigint, attached_music jsonb,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    w.id,
    w.body,
    w.color,
    w.tags,
    w.is_anonymous,
    case when w.is_anonymous then null else p.username end,
    case when w.is_anonymous then null else p.avatar_url end,
    likes.total,
    case when auth.uid() is null then false else exists (
      select 1 from public.whisper_likes mine
      where mine.whisper_id = w.id and mine.user_id = auth.uid()
    ) end,
    replies.total,
    w.attached_music,
    w.created_at
  from public.whispers w
  left join public.profiles p on p.id = w.user_id
  cross join lateral (
    select count(*)::bigint as total
    from public.whisper_likes wl where wl.whisper_id = w.id
  ) likes
  cross join lateral (
    select count(*)::bigint as total
    from public.whispers r where r.parent_id = w.id
  ) replies
  cross join lateral (
    select coalesce(sum(tag_scores.weight), 0)::bigint as total
    from (
      select liked_tags.tag, count(*) as weight
      from public.whispers liked
      join public.whisper_likes viewer_likes on viewer_likes.whisper_id = liked.id
      cross join lateral unnest(liked.tags) as liked_tags(tag)
      where viewer_likes.user_id = auth.uid()
      group by liked_tags.tag
    ) tag_scores
    where tag_scores.tag = any(w.tags)
  ) affinity
  where w.parent_id is null
    and (
      coalesce(trim(p_search), '') = ''
      or exists (
        select 1
        from unnest(regexp_split_to_array(lower(trim(p_search)), '[^[:alnum:]_]+')) as term
        where char_length(term) >= 2
          and (
            w.body ilike '%' || term || '%'
            or (not w.is_anonymous and p.username ilike '%' || term || '%')
          )
      )
    )
    and (coalesce(trim(p_tag), '') = '' or lower(trim(p_tag)) = any(w.tags))
  order by
    (
      (1 + likes.total * 2 + replies.total * 3 + affinity.total * 4)::numeric
      / power(extract(epoch from (now() - w.created_at)) / 3600.0 + 2, 1.35)
    ) desc,
    w.created_at desc,
    w.id desc
  limit greatest(1, least(coalesce(p_limit, 10), 30))
  offset greatest(coalesce(p_offset, 0), 0);
$$;

grant execute on function public.get_whisper_feed(text, text, integer, integer)
  to anon, authenticated;






-- Search phrase analytics
-- Count each submitted search query as one entry in the community trends.
create or replace function public.record_whisper_search(p_query text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  search_phrase text;
begin
  if auth.uid() is null or p_query is null or char_length(trim(p_query)) < 2 then return; end if;

  search_phrase := left(
    trim(regexp_replace(
      regexp_replace(lower(trim(p_query)), '[^[:alnum:]_]+', ' ', 'g'),
      '[[:space:]]+', ' ', 'g'
    )),
    120
  );
  if char_length(search_phrase) < 2 then return; end if;

  insert into public.whisper_search_stats (term, searched_on, search_count)
  values (search_phrase, (now() at time zone 'UTC')::date, 1)
  on conflict (term, searched_on) do update
    set search_count = public.whisper_search_stats.search_count + 1;

  delete from public.whisper_search_stats
  where searched_on < (now() at time zone 'UTC')::date - 90;
end;
$$;
revoke all on function public.record_whisper_search(text) from public, anon;
grant execute on function public.record_whisper_search(text) to authenticated;

-- Include one-word and multiword searches in the trends.
create or replace function public.get_whisper_stats()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'repost_aware', true,
    'sounds', coalesce((
      select jsonb_agg(to_jsonb(sound_rows) order by sound_rows.usage_count desc, sound_rows.title asc)
      from (
        select min(w.attached_music->>'title') as title,
          min(w.attached_music->>'artist') as artist,
          sum(activity.repost_weight)::bigint as usage_count
        from public.whispers w
        cross join lateral (
          select 1::bigint + count(*)::bigint as repost_weight
          from public.whisper_reposts r where r.whisper_id = w.id
        ) activity
        where coalesce(trim(w.attached_music->>'title'), '') <> ''
        group by lower(trim(w.attached_music->>'title')), lower(trim(coalesce(w.attached_music->>'artist', '')))
        order by usage_count desc, lower(min(w.attached_music->>'title'))
        limit 10
      ) sound_rows
    ), '[]'::jsonb),
    'search_terms', coalesce((
      select jsonb_agg(to_jsonb(term_rows) order by term_rows.search_count desc, term_rows.term asc)
      from (
        select term, sum(search_count)::bigint as search_count
        from public.whisper_search_stats
        where searched_on >= (now() at time zone 'UTC')::date - 29
        group by term
        order by search_count desc, term asc
        limit 10
      ) term_rows
    ), '[]'::jsonb),
    'top_hashtags', coalesce((
      select jsonb_agg(to_jsonb(tag_rows) order by tag_rows.usage_count desc, tag_rows.tag asc)
      from (
        select lower(trim(activity.tag_value)) as tag, count(*)::bigint as usage_count
        from (
          select tags.tag_value, w.created_at as activity_at
          from public.whispers w, lateral unnest(w.tags) as tags(tag_value)
          union all
          select tags.tag_value, r.created_at as activity_at
          from public.whisper_reposts r
          join public.whispers w on w.id = r.whisper_id
          cross join lateral unnest(w.tags) as tags(tag_value)
        ) activity
        where coalesce(trim(activity.tag_value), '') <> ''
          and (activity.activity_at >= now() - interval '24 hours' or (
            not exists (select 1 from public.whispers recent where recent.created_at >= now() - interval '24 hours')
            and not exists (select 1 from public.whisper_reposts recent where recent.created_at >= now() - interval '24 hours')
          ))
        group by lower(trim(activity.tag_value))
        order by usage_count desc, tag asc
        limit 10
      ) tag_rows
    ), '[]'::jsonb),
    'top_reposts', coalesce((
      select jsonb_agg(to_jsonb(repost_rows) order by repost_rows.repost_count desc, repost_rows.latest_repost_at desc)
      from (
        select w.id, w.body, w.is_anonymous,
          case when w.is_anonymous then null else p.username end as author_username,
          count(r.id)::bigint as repost_count,
          max(r.created_at) as latest_repost_at
        from public.whisper_reposts r
        join public.whispers w on w.id = r.whisper_id
        left join public.profiles p on p.id = w.user_id
        where w.parent_id is null
        group by w.id, p.username
        order by repost_count desc, latest_repost_at desc
        limit 10
      ) repost_rows
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.get_whisper_stats() from public, anon;
grant execute on function public.get_whisper_stats() to authenticated;




-- Search submit tracking
-- Reapply search query counting changes for projects that already ran earlier search migrations.
-- Count each submitted search query as one entry in the community trends.
create or replace function public.record_whisper_search(p_query text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  search_phrase text;
begin
  if auth.uid() is null or p_query is null or char_length(trim(p_query)) < 2 then return; end if;

  search_phrase := left(
    trim(regexp_replace(
      regexp_replace(lower(trim(p_query)), '[^[:alnum:]_]+', ' ', 'g'),
      '[[:space:]]+', ' ', 'g'
    )),
    120
  );
  if char_length(search_phrase) < 2 then return; end if;

  insert into public.whisper_search_stats (term, searched_on, search_count)
  values (search_phrase, (now() at time zone 'UTC')::date, 1)
  on conflict (term, searched_on) do update
    set search_count = public.whisper_search_stats.search_count + 1;

  delete from public.whisper_search_stats
  where searched_on < (now() at time zone 'UTC')::date - 90;
end;
$$;
revoke all on function public.record_whisper_search(text) from public, anon;
grant execute on function public.record_whisper_search(text) to authenticated;

-- Include one-word and multiword searches in the trends.
create or replace function public.get_whisper_stats()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'repost_aware', true,
    'sounds', coalesce((
      select jsonb_agg(to_jsonb(sound_rows) order by sound_rows.usage_count desc, sound_rows.title asc)
      from (
        select min(w.attached_music->>'title') as title,
          min(w.attached_music->>'artist') as artist,
          sum(activity.repost_weight)::bigint as usage_count
        from public.whispers w
        cross join lateral (
          select 1::bigint + count(*)::bigint as repost_weight
          from public.whisper_reposts r where r.whisper_id = w.id
        ) activity
        where coalesce(trim(w.attached_music->>'title'), '') <> ''
        group by lower(trim(w.attached_music->>'title')), lower(trim(coalesce(w.attached_music->>'artist', '')))
        order by usage_count desc, lower(min(w.attached_music->>'title'))
        limit 10
      ) sound_rows
    ), '[]'::jsonb),
    'search_terms', coalesce((
      select jsonb_agg(to_jsonb(term_rows) order by term_rows.search_count desc, term_rows.term asc)
      from (
        select term, sum(search_count)::bigint as search_count
        from public.whisper_search_stats
        where searched_on >= (now() at time zone 'UTC')::date - 29
        group by term
        order by search_count desc, term asc
        limit 10
      ) term_rows
    ), '[]'::jsonb),
    'top_hashtags', coalesce((
      select jsonb_agg(to_jsonb(tag_rows) order by tag_rows.usage_count desc, tag_rows.tag asc)
      from (
        select lower(trim(activity.tag_value)) as tag, count(*)::bigint as usage_count
        from (
          select tags.tag_value, w.created_at as activity_at
          from public.whispers w, lateral unnest(w.tags) as tags(tag_value)
          union all
          select tags.tag_value, r.created_at as activity_at
          from public.whisper_reposts r
          join public.whispers w on w.id = r.whisper_id
          cross join lateral unnest(w.tags) as tags(tag_value)
        ) activity
        where coalesce(trim(activity.tag_value), '') <> ''
          and (activity.activity_at >= now() - interval '24 hours' or (
            not exists (select 1 from public.whispers recent where recent.created_at >= now() - interval '24 hours')
            and not exists (select 1 from public.whisper_reposts recent where recent.created_at >= now() - interval '24 hours')
          ))
        group by lower(trim(activity.tag_value))
        order by usage_count desc, tag asc
        limit 10
      ) tag_rows
    ), '[]'::jsonb),
    'top_reposts', coalesce((
      select jsonb_agg(to_jsonb(repost_rows) order by repost_rows.repost_count desc, repost_rows.latest_repost_at desc)
      from (
        select w.id, w.body, w.is_anonymous,
          case when w.is_anonymous then null else p.username end as author_username,
          count(r.id)::bigint as repost_count,
          max(r.created_at) as latest_repost_at
        from public.whisper_reposts r
        join public.whispers w on w.id = r.whisper_id
        left join public.profiles p on p.id = w.user_id
        where w.parent_id is null
        group by w.id, p.username
        order by repost_count desc, latest_repost_at desc
        limit 10
      ) repost_rows
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.get_whisper_stats() from public, anon;
grant execute on function public.get_whisper_stats() to authenticated;

-- ---------------------------------------------------------

-- ---------------------------------------------------------
-- Admirer proximity ring (see migrations/20261020_proximity_ring.sql).
-- Rings in-app only, while both apps are open. No push infrastructure.
-- ---------------------------------------------------------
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

-- ============================================================
-- 20261020 Whisper mentions
-- Typing @username in a whisper (a new post or a reply) notifies that
-- registered account with a 'mention' notification, linking back to the
-- whisper wall — or to the comment thread page when it was a reply.
-- Mirrors supabase/migrations/20261020_whisper_mentions.sql.
-- ============================================================

create or replace function public.notify_whisper_mentions()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := new.user_id;
  v_body text := coalesce(new.body, '');
  v_link text;
  v_snippet text;
  v_mention text;
begin
  if position('@' in v_body) = 0 then
    return new;
  end if;

  if new.parent_id is not null then
    v_link := '/whisper/' || new.parent_id::text;
  else
    v_link := '/whispers';
  end if;
  v_snippet := left(v_body, 120);

  for v_mention in
    select distinct lower(m[1])
    from regexp_matches(v_body, '@([a-zA-Z0-9_]{3,20})', 'g') as m
  loop
    insert into notifications (recipient_id, type, title, body, link)
    select p.id, 'mention', 'You were mentioned in a whisper', v_snippet, v_link
    from profiles p
    where p.username = v_mention
      and p.id is distinct from v_user_id;
    -- Mentioning yourself does not notify you.
  end loop;

  return new;
end;
$$;

drop trigger if exists whisper_mention_notification on whispers;
create trigger whisper_mention_notification
after insert on whispers
for each row execute function public.notify_whisper_mentions();

-- ============================================================
-- 20261020 App opens tracking + hearts-sent stats
-- Counts how many times the app was actually opened (not just distinct
-- users). The client calls record_app_open() once per app launch; the
-- log is server-side only (RLS: nobody reads rows directly) and the
-- dashboard reads aggregate counts only through get_app_stats(),
-- which also reports hearts-sent totals (blue / miss-you / question /
-- attractive / golden).
-- Mirrors supabase/migrations/20261020_app_open_log.sql.
-- ============================================================

create table if not exists public.app_opens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  opened_at timestamptz not null default now()
);

alter table public.app_opens enable row level security;

revoke all on public.app_opens from public, authenticated, anon;
grant insert on public.app_opens to authenticated;

create index if not exists app_opens_opened_at_idx on public.app_opens (opened_at);

create or replace function public.record_app_open()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'Not authenticated'; end if;
  insert into public.app_opens (user_id) values (me);
end;
$$;

create or replace function public.get_app_stats()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'opens_today', (
      select count(*) from public.app_opens
      where opened_at >= date_trunc('day', now() at time zone 'Asia/Manila') at time zone 'Asia/Manila'
    ),
    'opens_24h', (
      select count(*) from public.app_opens where opened_at >= now() - interval '24 hours'
    ),
    'opens_7d', (
      select count(*) from public.app_opens where opened_at >= now() - interval '7 days'
    ),
    'opens_total', (select count(*) from public.app_opens),
    'users_today', (
      select count(distinct user_id) from public.app_opens
      where opened_at >= date_trunc('day', now() at time zone 'Asia/Manila') at time zone 'Asia/Manila'
    ),
    'hearts_blue', (select count(*) from public.blue_hearts),
    'hearts_missyou', (select count(*) from public.missyou_hearts),
    'hearts_question', (select count(*) from public.question_hearts),
    'hearts_attractive', (select count(*) from public.attractive_hearts),
    'hearts_golden', (select count(*) from public.golden_hearts),
    'hearts_today', (
      select count(*) from (
        select 1 from public.blue_hearts where created_at >= date_trunc('day', now() at time zone 'Asia/Manila') at time zone 'Asia/Manila'
        union all select 1 from public.missyou_hearts where created_at >= date_trunc('day', now() at time zone 'Asia/Manila') at time zone 'Asia/Manila'
        union all select 1 from public.question_hearts where created_at >= date_trunc('day', now() at time zone 'Asia/Manila') at time zone 'Asia/Manila'
        union all select 1 from public.attractive_hearts where created_at >= date_trunc('day', now() at time zone 'Asia/Manila') at time zone 'Asia/Manila'
        union all select 1 from public.golden_hearts where created_at >= date_trunc('day', now() at time zone 'Asia/Manila') at time zone 'Asia/Manila'
      ) h
    ),
    'tracking_started', (select min(opened_at) from public.app_opens)
  );
$$;

grant execute on function public.record_app_open() to authenticated;
grant execute on function public.get_app_stats() to authenticated, anon;


-- ============================================================
-- Arcade play counts
-- ============================================================

create table if not exists public.game_play_counts (
  game_key text primary key,
  play_count bigint not null default 0 check (play_count >= 0),
  last_played_at timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.game_play_counts enable row level security;
revoke all on public.game_play_counts from public, authenticated, anon;

create or replace function public.record_game_play(p_game_key text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  next_count bigint;
  allowed text[] := array[
    'chess',
    'heart_match',
    'think_same',
    'tic_tac_toe',
    'reflex',
    'emoji_riddle',
    'block_blast'
  ];
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;

  if p_game_key is null or not (p_game_key = any(allowed)) then
    raise exception 'Unknown game';
  end if;

  insert into public.game_play_counts as counts (game_key, play_count, last_played_at, updated_at)
  values (p_game_key, 1, now(), now())
  on conflict (game_key) do update
    set play_count = counts.play_count + 1,
        last_played_at = now(),
        updated_at = now()
  returning play_count into next_count;

  return next_count;
end;
$$;

create or replace function public.get_game_play_counts()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    jsonb_object_agg(game_key, play_count),
    '{}'::jsonb
  )
  from public.game_play_counts;
$$;

grant execute on function public.record_game_play(text) to authenticated;
grant execute on function public.get_game_play_counts() to authenticated, anon;


-- Source: 20261210_business_accounts.sql
-- Business accounts
-- Users can turn their account into a business page (cafe, sari-sari store,
-- mall, and so on), publish updates, and collect hearts from the community.

create table if not exists public.businesses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references public.profiles(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 2 and 80),
  category text not null check (
    category in (
      'cafe',
      'sari-sari store',
      'mall',
      'restaurant',
      'bakery',
      'barbershop',
      'salon',
      'grocery',
      'online shop',
      'service',
      'other'
    )
  ),
  description text check (description is null or char_length(description) <= 600),
  address text check (address is null or char_length(address) <= 200),
  contact text check (contact is null or char_length(contact) <= 80),
  image_url text check (image_url is null or image_url ~ '^https://'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists businesses_category_idx on public.businesses (category);
create index if not exists businesses_created_at_idx on public.businesses (created_at desc);

create table if not exists public.business_posts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  title text check (title is null or char_length(title) <= 120),
  body text not null check (char_length(trim(body)) between 1 and 1000),
  image_url text check (image_url is null or image_url ~ '^https://'),
  created_at timestamptz not null default now()
);

create index if not exists business_posts_business_idx
  on public.business_posts (business_id, created_at desc);

create table if not exists public.business_hearts (
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (business_id, user_id)
);

create index if not exists business_hearts_user_idx
  on public.business_hearts (user_id);

create table if not exists public.business_post_hearts (
  post_id uuid not null references public.business_posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create index if not exists business_post_hearts_user_idx
  on public.business_post_hearts (user_id);

-- Keep updated_at fresh whenever a business edits its page.
create or replace function public.touch_business_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists businesses_touch_updated_at on public.businesses;
create trigger businesses_touch_updated_at
  before update on public.businesses
  for each row execute function public.touch_business_updated_at();

alter table public.businesses enable row level security;
alter table public.business_posts enable row level security;
alter table public.business_hearts enable row level security;
alter table public.business_post_hearts enable row level security;

-- Businesses: everyone can browse, only the owner can create/edit/remove.
drop policy if exists "Businesses are readable by everyone" on public.businesses;
create policy "Businesses are readable by everyone"
  on public.businesses for select
  using (true);

drop policy if exists "Users can create their own business" on public.businesses;
create policy "Users can create their own business"
  on public.businesses for insert to authenticated
  with check (owner_id = auth.uid());

drop policy if exists "Owners can update their business" on public.businesses;
create policy "Owners can update their business"
  on public.businesses for update to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists "Owners can delete their business" on public.businesses;
create policy "Owners can delete their business"
  on public.businesses for delete to authenticated
  using (owner_id = auth.uid());

-- Business posts: anyone can read, only the business owner can publish.
drop policy if exists "Business posts are readable by everyone" on public.business_posts;
create policy "Business posts are readable by everyone"
  on public.business_posts for select
  using (true);

drop policy if exists "Owners can publish business posts" on public.business_posts;
create policy "Owners can publish business posts"
  on public.business_posts for insert to authenticated
  with check (
    author_id = auth.uid()
    and exists (
      select 1 from public.businesses b
      where b.id = business_id and b.owner_id = auth.uid()
    )
  );

drop policy if exists "Owners can update business posts" on public.business_posts;
create policy "Owners can update business posts"
  on public.business_posts for update to authenticated
  using (
    exists (
      select 1 from public.businesses b
      where b.id = business_id and b.owner_id = auth.uid()
    )
  )
  with check (
    author_id = auth.uid()
    and exists (
      select 1 from public.businesses b
      where b.id = business_id and b.owner_id = auth.uid()
    )
  );

drop policy if exists "Owners can delete business posts" on public.business_posts;
create policy "Owners can delete business posts"
  on public.business_posts for delete to authenticated
  using (
    exists (
      select 1 from public.businesses b
      where b.id = business_id and b.owner_id = auth.uid()
    )
  );

-- Hearts on a business page.
drop policy if exists "Business hearts are readable by everyone" on public.business_hearts;
create policy "Business hearts are readable by everyone"
  on public.business_hearts for select
  using (true);

drop policy if exists "Users can heart a business" on public.business_hearts;
create policy "Users can heart a business"
  on public.business_hearts for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "Users can remove their business heart" on public.business_hearts;
create policy "Users can remove their business heart"
  on public.business_hearts for delete to authenticated
  using (user_id = auth.uid());

-- Hearts on a business update/post.
drop policy if exists "Business post hearts are readable by everyone" on public.business_post_hearts;
create policy "Business post hearts are readable by everyone"
  on public.business_post_hearts for select
  using (true);

drop policy if exists "Users can heart a business post" on public.business_post_hearts;
create policy "Users can heart a business post"
  on public.business_post_hearts for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "Users can remove their business post heart" on public.business_post_hearts;
create policy "Users can remove their business post heart"
  on public.business_post_hearts for delete to authenticated
  using (user_id = auth.uid());

grant select on public.businesses to anon, authenticated;
grant insert, update, delete on public.businesses to authenticated;

grant select on public.business_posts to anon, authenticated;
grant insert, update, delete on public.business_posts to authenticated;

grant select on public.business_hearts to anon, authenticated;
grant insert, delete on public.business_hearts to authenticated;

grant select on public.business_post_hearts to anon, authenticated;
grant insert, delete on public.business_post_hearts to authenticated;

comment on table public.businesses is 'Business pages owned by a user account (cafe, sari-sari store, mall, etc.).';
comment on table public.business_posts is 'Updates published by a business owner on their business page.';
comment on table public.business_hearts is 'Hearts/ratings given by users to a business page.';
comment on table public.business_post_hearts is 'Hearts given by users to a business update.';
