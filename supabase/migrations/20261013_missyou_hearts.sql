-- CONSOLIDATED custom hearts migration (single file — update this one).
-- Covers: miss-you hearts, question hearts (5 coins each per send),
-- received/sent list RPCs, notification triggers, and popup plumbing.
-- Safe to re-run: every statement is IF NOT EXISTS / CREATE OR REPLACE.
--
-- Run once in the Supabase SQL editor, after the baseline migrations.

-- ---------------------------------------------------------
-- 1. TABLES
-- ---------------------------------------------------------

-- Anonymous miss-you hearts ("I miss you"): one per sender/recipient pair.
-- Resending bumps the timestamp and re-notifies the recipient.
create table if not exists public.missyou_hearts (
  id uuid not null default gen_random_uuid() unique,
  sender_id uuid not null references auth.users(id) on delete cascade,
  target_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (sender_id, target_id),
  constraint missyou_hearts_no_self check (sender_id <> target_id)
);

create index if not exists missyou_hearts_target_created_idx
  on public.missyou_hearts (target_id, created_at desc);

alter table public.missyou_hearts enable row level security;
revoke all on public.missyou_hearts from public, anon, authenticated;

-- Anonymous question hearts: one question per sender/recipient pair.
create table if not exists public.question_hearts (
  id uuid not null default gen_random_uuid() unique,
  sender_id uuid not null references auth.users(id) on delete cascade,
  target_id uuid not null references auth.users(id) on delete cascade,
  question text not null check (char_length(question) between 1 and 140),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (sender_id, target_id),
  constraint question_hearts_no_self check (sender_id <> target_id)
);

create index if not exists question_hearts_target_created_idx
  on public.question_hearts (target_id, created_at desc);

alter table public.question_hearts enable row level security;
revoke all on public.question_hearts from public, anon, authenticated;

-- Allow the new notification types (mirrors 20261005 constraint update).
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (
  type in (
    'admirer', 'admin_message', 'mention', 'fame_gift', 'priority', 'fame_loss',
    'heart_pink', 'heart_red', 'heart_purple', 'heart_messy', 'heart_green',
    'heart_attractive', 'heart_golden', 'heart_earthquake', 'heart_missyou',
    'heart_question'
  )
);

-- ---------------------------------------------------------
-- 2. SEND RPCs (5 coins per send, deducted atomically)
-- ---------------------------------------------------------

create or replace function public.send_missyou_heart(p_username text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  clean_username text := lower(trim(coalesce(p_username, '')));
  -- Named v_target_id (not target_id) so it cannot collide with the
  -- missyou_hearts.target_id column in the on-conflict clause below.
  v_target_id uuid;
begin
  if me is null then raise exception 'Not authenticated'; end if;
  if clean_username = '' then raise exception 'Choose a username'; end if;

  select p.id into v_target_id
  from public.profiles p
  where p.username = clean_username
    and p.id <> me;

  if v_target_id is null then
    raise exception 'Choose a registered username other than your own';
  end if;

  update public.profiles set coins = coins - 5 where id = me and coins >= 5;
  if not found then
    raise exception 'Not enough coins (a miss-you heart costs 5 coins)';
  end if;

  insert into public.missyou_hearts (sender_id, target_id)
  values (me, v_target_id)
  on conflict (sender_id, target_id) do update
    set created_at = now(), updated_at = now();
end;
$$;

create or replace function public.send_question_heart(p_username text, p_question text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  clean_username text := lower(trim(coalesce(p_username, '')));
  clean_question text := trim(coalesce(p_question, ''));
  -- Named v_target_id (not target_id) so it cannot collide with the
  -- question_hearts.target_id column in the on-conflict clause below.
  v_target_id uuid;
begin
  if me is null then raise exception 'Not authenticated'; end if;
  if clean_username = '' then raise exception 'Choose a username'; end if;
  if char_length(clean_question) < 1 or char_length(clean_question) > 140 then
    raise exception 'Ask a question up to 140 characters';
  end if;

  select p.id into v_target_id
  from public.profiles p
  where p.username = clean_username
    and p.id <> me;

  if v_target_id is null then
    raise exception 'Choose a registered username other than your own';
  end if;

  update public.profiles set coins = coins - 5 where id = me and coins >= 5;
  if not found then
    raise exception 'Not enough coins (a question heart costs 5 coins)';
  end if;

  insert into public.question_hearts (sender_id, target_id, question)
  values (me, v_target_id, clean_question)
  on conflict (sender_id, target_id) do update
    set question = excluded.question, created_at = now(), updated_at = now();
end;
$$;

-- ---------------------------------------------------------
-- 3. RECEIVED / SENT LIST RPCs (for the inbox page)
-- ---------------------------------------------------------

create or replace function public.get_my_received_missyou_hearts()
returns table (id uuid, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'Not authenticated'; end if;

  return query
  select mh.id, mh.created_at
  from public.missyou_hearts mh
  where mh.target_id = me
  order by mh.created_at desc;
end;
$$;

create or replace function public.get_my_sent_missyou_hearts()
returns table (
  target_username text,
  display_name text,
  avatar_url text,
  updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'Not authenticated'; end if;

  return query
  select p.username, p.display_name, p.avatar_url, mh.updated_at
  from public.missyou_hearts mh
  join public.profiles p on p.id = mh.target_id
  where mh.sender_id = me
  order by mh.updated_at desc;
end;
$$;

create or replace function public.get_my_received_question_hearts()
returns table (id uuid, question text, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'Not authenticated'; end if;

  return query
  select qh.id, qh.question, qh.created_at
  from public.question_hearts qh
  where qh.target_id = me
  order by qh.created_at desc;
end;
$$;

-- Received lists for the inbox page (anonymous: dates only, no senders).
create or replace function public.get_my_received_attractive_hearts()
returns table (created_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'Not authenticated'; end if;

  return query
  select ah.created_at
  from public.attractive_hearts ah
  where ah.target_id = me
  order by ah.created_at desc;
end;
$$;

create or replace function public.get_my_received_golden_hearts()
returns table (created_at timestamptz, updated_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'Not authenticated'; end if;

  return query
  select gh.created_at, gh.updated_at
  from public.golden_hearts gh
  where gh.target_id = me
  order by gh.updated_at desc;
end;
$$;

revoke all on function public.send_missyou_heart(text) from public, anon;
revoke all on function public.send_question_heart(text, text) from public, anon;
revoke all on function public.get_my_received_missyou_hearts() from public, anon;
revoke all on function public.get_my_sent_missyou_hearts() from public, anon;
revoke all on function public.get_my_received_question_hearts() from public, anon;
revoke all on function public.get_my_received_attractive_hearts() from public, anon;
revoke all on function public.get_my_received_golden_hearts() from public, anon;
grant execute on function public.send_missyou_heart(text) to authenticated;
grant execute on function public.send_question_heart(text, text) to authenticated;
grant execute on function public.get_my_received_missyou_hearts() to authenticated;
grant execute on function public.get_my_sent_missyou_hearts() to authenticated;
grant execute on function public.get_my_received_question_hearts() to authenticated;
grant execute on function public.get_my_received_attractive_hearts() to authenticated;
grant execute on function public.get_my_received_golden_hearts() to authenticated;

-- ---------------------------------------------------------
-- 4. NOTIFICATION TRIGGERS
-- ---------------------------------------------------------

-- Notify the recipient on every miss-you send (including re-nudges).
create or replace function public.notify_missyou_heart_recipient()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.notifications (recipient_id, type, title, body, link)
  values (
    new.target_id,
    'heart_missyou',
    'Someone misses you',
    'Someone is thinking of you right now and sent you a miss-you heart.',
    '/feelings'
  );

  return new;
end;
$$;

revoke all on function public.notify_missyou_heart_recipient() from public, anon, authenticated;

drop trigger if exists missyou_heart_notification on public.missyou_hearts;
create trigger missyou_heart_notification
  after insert or update on public.missyou_hearts
  for each row
  execute function public.notify_missyou_heart_recipient();

-- Notify the recipient on every question-heart send (question in the body).
create or replace function public.notify_question_heart_recipient()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.notifications (recipient_id, type, title, body, link)
  values (
    new.target_id,
    'heart_question',
    'Someone asked you a question',
    new.question,
    '/received'
  );

  return new;
end;
$$;

revoke all on function public.notify_question_heart_recipient() from public, anon, authenticated;

drop trigger if exists question_heart_notification on public.question_hearts;
create trigger question_heart_notification
  after insert or update on public.question_hearts
  for each row
  execute function public.notify_question_heart_recipient();

-- ---------------------------------------------------------
-- 5. POPUP QUEUE
-- ---------------------------------------------------------

create or replace function public.get_my_heart_popups()
returns table (
  id uuid,
  type text,
  title text,
  body text,
  link text,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'Not authenticated'; end if;

  return query
  select n.id, n.type, n.title, n.body, n.link, n.created_at
  from public.notifications n
  where n.recipient_id = me
    and n.read_at is null
    and n.type in (
      'heart_red', 'heart_purple', 'heart_messy', 'heart_green',
      'heart_attractive', 'heart_golden', 'heart_earthquake', 'fame_loss',
      'heart_missyou', 'heart_question'
    )
    and coalesce(n.body, '') <> 'Someone marked you as their partner.'
  order by n.created_at asc, n.id asc
  limit 100;
end;
$$;

revoke all on function public.get_my_heart_popups() from public, anon;
grant execute on function public.get_my_heart_popups() to authenticated;
