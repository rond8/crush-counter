-- =========================================================
-- COMBINED MY FEELINGS SYSTEM MIGRATION (All-In-One)
-- Includes:
--   1. user_feelings & attractive_hearts tables
--   2. golden_hearts table
--   3. Notification type constraint updates (safely handles legacy rows)
--   4. Helper RPC functions for slides, counts, popups, and golden hearts
--   5. Mutual crush notification triggers
-- =========================================================

-- 1. TABLES & CONSTRAINTS
create table if not exists public.user_feelings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  heart_type text not null default 'pink' check (heart_type in ('pink', 'relationship', 'black', 'messy')),
  target_username text,
  target_label text,
  updated_at timestamptz not null default now()
);

create table if not exists public.attractive_hearts (
  sender_id uuid not null references auth.users(id) on delete cascade,
  target_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (sender_id, target_id),
  check (sender_id <> target_id)
);

create table if not exists public.golden_hearts (
  sender_id uuid primary key references auth.users(id) on delete cascade,
  target_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint golden_hearts_no_self check (sender_id <> target_id)
);

create index if not exists golden_hearts_target_idx
  on public.golden_hearts (target_id, created_at desc);

-- Migrate existing crushes selection into user_feelings
insert into public.user_feelings (user_id, heart_type, target_username, target_label)
select c.sender_id, 'pink', c.target_username, c.target_username
from public.crushes c
on conflict (user_id) do nothing;

-- Enable Row Level Security & Revoke direct public access
alter table public.user_feelings enable row level security;
alter table public.attractive_hearts enable row level security;
alter table public.golden_hearts enable row level security;

revoke all on public.user_feelings, public.attractive_hearts, public.golden_hearts from anon, authenticated;

-- Sanitize historical notification type values to ensure constraint check succeeds
update public.notifications
set type = 'admin_message'
where type is null or type not in (
  'admirer', 'admin_message', 'mention', 'fame_gift', 'priority', 'fame_loss',
  'heart_pink', 'heart_red', 'heart_purple', 'heart_messy', 'heart_green',
  'heart_attractive', 'heart_golden'
);

-- Update notification types constraint
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (
  type in (
    'admirer', 'admin_message', 'mention', 'fame_gift', 'priority', 'fame_loss',
    'heart_pink', 'heart_red', 'heart_purple', 'heart_messy', 'heart_green',
    'heart_attractive', 'heart_golden'
  )
);

-- 2. FUNCTIONS & RPCs

-- Get My Feelings State
create or replace function public.get_my_feelings()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  result jsonb;
begin
  if me is null then raise exception 'Not authenticated'; end if;
  select jsonb_build_object(
    'heart_type', coalesce(f.heart_type, 'pink'),
    'target_username', f.target_username,
    'target_label', f.target_label,
    'attractive_targets', coalesce((
      select jsonb_agg(jsonb_build_object('username', p.username, 'display_name', p.display_name, 'avatar_url', p.avatar_url)
        order by ah.created_at)
      from public.attractive_hearts ah join public.profiles p on p.id = ah.target_id
      where ah.sender_id = me
    ), '[]'::jsonb),
    'competition_count', (select count(*) from public.crushes mine
      join public.crushes others on others.target_username = mine.target_username
        and others.sender_id <> me
      where mine.sender_id = me),
    'attractive_received_count', (select count(*) from public.attractive_hearts ah where ah.target_id = me)
  ) into result
  from (select 1) seed
  left join public.user_feelings f on f.user_id = me;
  return result;
end;
$$;

-- Set My Feelings State
create or replace function public.set_my_feelings(
  p_heart_type text,
  p_target_username text default null,
  p_target_label text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  clean_type text := lower(trim(coalesce(p_heart_type, '')));
  clean_username text := lower(trim(coalesce(p_target_username, '')));
  entered_target text := lower(trim(coalesce(p_target_username, '')));
  entered_target_label text := nullif(left(trim(coalesce(p_target_username, '')), 100), '');
  target_id uuid;
  name_match_count integer;
  target_label text := nullif(left(trim(coalesce(p_target_label, '')), 100), '');
  blocked boolean;
begin
  if me is null then raise exception 'Not authenticated'; end if;
  if clean_type not in ('pink', 'relationship', 'black', 'messy') then raise exception 'Choose a valid heart status'; end if;
  if clean_type in ('pink', 'messy') and clean_username = '' then raise exception 'Choose a crush username'; end if;
  if clean_username <> '' then
    select p.id into target_id from public.profiles p where p.username = clean_username and p.id <> me;
    if target_id is null and clean_type in ('pink', 'messy') then
      select count(*) into name_match_count from public.profiles p
        where lower(trim(coalesce(p.display_name, ''))) = clean_username and p.id <> me;
      if name_match_count = 1 then
        select p.id, p.username into target_id, clean_username from public.profiles p
          where lower(trim(coalesce(p.display_name, ''))) = entered_target and p.id <> me;
        target_label := coalesce(target_label, entered_target_label);
      end if;
    end if;
    if target_id is null and clean_type in ('pink', 'messy') and position(' ' in entered_target) > 0 then
      clean_username := '';
      target_label := coalesce(target_label, entered_target_label);
    end if;
    if target_id is null and clean_type in ('pink', 'messy') then
      target_label := coalesce(target_label, entered_target_label);
    end if;
  end if;
  if clean_type = 'relationship' then
    if clean_username = '' and target_label is null then raise exception 'Enter your partner’s username or name'; end if;
    if target_id is not null then
      select coalesce(f.heart_type = 'black', false) into blocked
        from public.user_feelings f where f.user_id = target_id;
      if coalesce(blocked, false) then raise exception 'This user is not accepting relationship hearts'; end if;
    end if;
    target_label := coalesce(target_label, clean_username);
  end if;
  if clean_type in ('pink', 'messy') then
    if clean_username <> '' then perform public.set_crush(clean_username); end if;
    if clean_type = 'messy' then
      insert into public.notifications (recipient_id, type, title, body, link)
      select target_id, 'heart_messy', 'A messy heart found you', 'Someone has a crush on you but feels unsure.', '/feelings'
      where target_id is not null;
    end if;
  elsif clean_type = 'relationship' then
    insert into public.notifications (recipient_id, type, title, body, link)
    select target_id, 'heart_red', 'A relationship heart found you', 'Someone marked you as their partner.', '/feelings'
    where target_id is not null;
    delete from public.crushes where sender_id = me;
  else
    delete from public.crushes where sender_id = me;
  end if;

  insert into public.user_feelings (user_id, heart_type, target_username, target_label, updated_at)
  values (me, clean_type, nullif(clean_username, ''), target_label, now())
  on conflict (user_id) do update set heart_type = excluded.heart_type,
    target_username = excluded.target_username, target_label = excluded.target_label, updated_at = now();
end;
$$;

-- Set Attractive Hearts
create or replace function public.set_attractive_hearts(p_usernames text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  requested text[];
  target record;
begin
  if me is null then raise exception 'Not authenticated'; end if;
  requested := coalesce(p_usernames, array[]::text[]);
  if cardinality(requested) > 2 then raise exception 'You can choose up to two attractive hearts'; end if;
  if exists (select 1 from unnest(requested) u where nullif(trim(u), '') is null) then
    raise exception 'Choose valid usernames';
  end if;
  if (select count(distinct lower(trim(u))) from unnest(requested) u) <> cardinality(requested) then
    raise exception 'Choose two different users';
  end if;
  if exists (select 1 from unnest(requested) u join public.profiles p on p.username = lower(trim(u)) where p.id = me) then
    raise exception 'You cannot choose yourself';
  end if;
  if exists (select 1 from unnest(requested) u left join public.profiles p on p.username = lower(trim(u)) where p.id is null) then
    raise exception 'Attractive hearts can only be sent to registered usernames';
  end if;

  delete from public.attractive_hearts ah where ah.sender_id = me
    and not exists (select 1 from unnest(requested) u join public.profiles p on p.username = lower(trim(u)) where p.id = ah.target_id);
  for target in select p.id, p.username from unnest(requested) u
    join public.profiles p on p.username = lower(trim(u)) loop
    if not exists (select 1 from public.attractive_hearts ah where ah.sender_id = me and ah.target_id = target.id) then
      insert into public.attractive_hearts (sender_id, target_id) values (me, target.id);
      insert into public.notifications (recipient_id, type, title, body, link)
      values (target.id, 'heart_attractive', 'You received an attractive heart', 'Someone thinks you are attractive.', '/feelings');
    end if;
  end loop;
end;
$$;

-- Slide counts
create or replace function public.get_my_crush_competition_count()
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  total integer;
begin
  if me is null then raise exception 'Not authenticated'; end if;
  select count(*)::integer into total
  from public.crushes mine
  join public.crushes others on others.target_username = mine.target_username
    and others.sender_id <> me
  where mine.sender_id = me;
  return coalesce(total, 0);
end;
$$;

create or replace function public.get_my_attractive_received_count()
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  total integer;
begin
  if me is null then raise exception 'Not authenticated'; end if;
  select count(*)::integer into total from public.attractive_hearts where target_id = me;
  return coalesce(total, 0);
end;
$$;

-- Golden Heart functions
create or replace function public.get_my_golden_heart()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  result jsonb;
begin
  if me is null then raise exception 'Not authenticated'; end if;
  select jsonb_build_object(
    'username', p.username,
    'display_name', p.display_name,
    'avatar_url', p.avatar_url,
    'sent_at', gh.created_at
  ) into result
  from public.golden_hearts gh
  join public.profiles p on p.id = gh.target_id
  where gh.sender_id = me;
  return result;
end;
$$;

create or replace function public.set_my_golden_heart(p_username text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  clean_username text := lower(trim(coalesce(p_username, '')));
  sender_username text;
  sender_name text;
  target_id uuid;
  previous_target uuid;
begin
  if me is null then raise exception 'Not authenticated'; end if;

  perform pg_advisory_xact_lock(hashtextextended('golden-heart:' || me::text, 0));

  if clean_username = '' then
    delete from public.golden_hearts where sender_id = me;
    return;
  end if;

  select p.id into target_id
  from public.profiles p
  where p.username = clean_username and p.id <> me;
  if target_id is null then
    raise exception 'Choose a registered username for your best friend';
  end if;

  select p.username, coalesce(nullif(p.display_name, ''), p.username)
    into sender_username, sender_name from public.profiles p where p.id = me;
  select gh.target_id into previous_target from public.golden_hearts gh where gh.sender_id = me;
  if previous_target = target_id then return; end if;

  insert into public.golden_hearts (sender_id, target_id, updated_at)
  values (me, target_id, now())
  on conflict (sender_id) do update
    set target_id = excluded.target_id, updated_at = now();

  insert into public.notifications (recipient_id, type, title, body, link)
  values (
    target_id,
    'heart_golden',
    coalesce(sender_name, '@' || sender_username, 'Someone') || ' picked you as a best friend',
    'You are their golden heart.',
    '/feelings'
  );
end;
$$;

-- Heart Popups Queue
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
    and n.type in ('heart_red', 'heart_purple', 'heart_messy', 'heart_green', 'heart_attractive', 'heart_golden')
    and coalesce(n.body, '') <> 'Someone marked you as their partner.'
  order by n.created_at asc, n.id asc
  limit 100;
end;
$$;

-- Crush Heart Notice
create or replace function public.get_crush_heart_notice(p_target text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  entered text := lower(trim(coalesce(p_target, '')));
  target_id uuid;
  matches integer;
  target_heart text;
begin
  if me is null then raise exception 'Not authenticated'; end if;
  if entered = '' then return null; end if;

  select p.id into target_id from public.profiles p
    where p.username = entered and p.id <> me;
  if target_id is null then
    select count(*) into matches from public.profiles p
      where lower(trim(coalesce(p.display_name, ''))) = entered and p.id <> me;
    if matches = 1 then
      select p.id into target_id from public.profiles p
        where lower(trim(coalesce(p.display_name, ''))) = entered and p.id <> me;
    end if;
  end if;
  if target_id is null then return null; end if;

  select f.heart_type into target_heart from public.user_feelings f where f.user_id = target_id;
  if target_heart = 'black' then
    return jsonb_build_object(
      'type', 'black',
      'title', 'Red hearts are turned off',
      'body', 'Your crush is not accepting red hearts from anyone right now.'
    );
  elsif target_heart = 'relationship' then
    return jsonb_build_object(
      'type', 'relationship',
      'title', 'Your crush is in a relationship',
      'body', 'They already have someone. You can keep your crush or pick someone new.'
    );
  end if;
  return null;
end;
$$;

-- Notify Mutual Heart Trigger Function
create or replace function public.notify_mutual_heart()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  sender_username text;
  sender_name text;
  target_id uuid;
  target_username text;
  target_heart_type text;
  is_mutual boolean;
  competitor record;
  other_count integer;
begin
  if tg_op = 'UPDATE' and old.target_username = new.target_username then return new; end if;

  perform pg_advisory_xact_lock(hashtextextended('my-feelings-heart-notifications', 0));

  select p.username into sender_username from public.profiles p where p.id = new.sender_id;
  select coalesce(nullif(p.display_name, ''), p.username) into sender_name
    from public.profiles p where p.id = new.sender_id;
  select p.id, p.username into target_id, target_username
    from public.profiles p where p.username = new.target_username;

  is_mutual := false;
  if target_id is not null then
    select exists (
      select 1 from public.crushes back
      where back.sender_id = target_id and back.target_username = sender_username
    ) into is_mutual;
    select f.heart_type into target_heart_type from public.user_feelings f where f.user_id = target_id;
  end if;

  if target_id is not null and not is_mutual and coalesce(target_heart_type, 'pink') not in ('black', 'relationship') then
    select count(*)::integer into other_count from public.crushes c where c.target_username = new.target_username;
    insert into public.notifications (recipient_id, type, title, body, link)
    values (target_id, 'heart_red', 'Someone has a crush on you',
      'A red heart just landed. They are keeping their name to themselves for now. You now have ' || other_count::text || ' admirers.', '/feelings');
  end if;

  for competitor in
    select c.sender_id
    from public.crushes c
    where c.target_username = new.target_username
  loop
    select count(*)::integer into other_count
      from public.crushes c
      where c.target_username = new.target_username and c.sender_id <> competitor.sender_id;
    if other_count > 0 then
      insert into public.notifications (recipient_id, type, title, body, link)
      values (competitor.sender_id, 'heart_green', 'You are not the only one',
        other_count::text || ' other ' || case when other_count = 1 then 'person has' else 'people have' end ||
        ' a crush on your crush too.', '/feelings');
    end if;
  end loop;

  if is_mutual then
    insert into public.notifications (recipient_id, type, title, body, link)
    values
      (new.sender_id, 'heart_purple', 'It is mutual', 'You and @' || target_username || ' both have a crush on each other.' || E'\n' || case when coalesce(target_heart_type, 'pink') = 'messy' then 'They see you as a messy heart.' else 'They see you as an attractive heart.' end, '/feelings'),
      (target_id, 'heart_purple', 'It is mutual', 'You and @' || sender_username || ' both have a crush on each other.' || E'\n' || case when exists (select 1 from public.user_feelings f where f.user_id = new.sender_id and f.heart_type = 'messy') then 'They see you as a messy heart.' else 'They see you as an attractive heart.' end, '/feelings');
  end if;
  return new;
end;
$$;

drop trigger if exists notify_mutual_heart_trigger on public.crushes;
create trigger notify_mutual_heart_trigger
after insert or update of target_username on public.crushes
for each row execute function public.notify_mutual_heart();

-- 3. PERMISSIONS & GRANTS
revoke all on function public.get_my_feelings() from public, anon;
revoke all on function public.set_my_feelings(text, text, text) from public, anon;
revoke all on function public.set_attractive_hearts(text[]) from public, anon;
revoke all on function public.get_my_crush_competition_count() from public, anon;
revoke all on function public.get_my_attractive_received_count() from public, anon;
revoke all on function public.get_my_golden_heart() from public, anon;
revoke all on function public.set_my_golden_heart(text) from public, anon;
revoke all on function public.get_my_heart_popups() from public, anon;
revoke all on function public.get_crush_heart_notice(text) from public, anon;
revoke all on function public.notify_mutual_heart() from public, anon, authenticated;

grant execute on function public.get_my_feelings() to authenticated;
grant execute on function public.set_my_feelings(text, text, text) to authenticated;
grant execute on function public.set_attractive_hearts(text[]) to authenticated;
grant execute on function public.get_my_crush_competition_count() to authenticated;
grant execute on function public.get_my_attractive_received_count() to authenticated;
grant execute on function public.get_my_golden_heart() to authenticated;
grant execute on function public.set_my_golden_heart(text) to authenticated;
grant execute on function public.get_my_heart_popups() to authenticated;
grant execute on function public.get_crush_heart_notice(text) to authenticated;
