-- Persistent best-friend hearts and an unread queue for My Feelings popups.
-- Popup acknowledgements reuse notifications.read_at and
-- public.mark_notification_read(uuid).

alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (
  type in (
    'admirer', 'admin_message', 'mention', 'fame_gift', 'priority', 'fame_loss',
    'heart_pink', 'heart_red', 'heart_purple', 'heart_messy', 'heart_green',
    'heart_attractive', 'heart_golden'
  )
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

alter table public.golden_hearts enable row level security;
revoke all on public.golden_hearts from anon, authenticated;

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

-- An unread heart-popup queue. Calling mark_notification_read after a popup
-- is dismissed advances the queue and prevents the same popup reopening.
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
    -- Relationship-status notices are not secret-admirer red-heart popups.
    and coalesce(n.body, '') <> 'Someone marked you as their partner.'
  order by n.created_at asc, n.id asc
  limit 100;
end;
$$;

-- Used before saving a crush to show the black-heart or relationship popup.
-- Returns no information about who the target is dating.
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

-- Keep sender identity out of red, green, messy, and attractive alerts.
-- Purple mutual alerts are the first time crush identities may be named.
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

  -- Serialize heart notifications so simultaneous reciprocal picks cannot
  -- miss the purple mutual event or the green competition count.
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

  -- Give every person who chose this same target their competition count.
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

revoke all on function public.get_my_golden_heart() from public, anon;
revoke all on function public.set_my_golden_heart(text) from public, anon;
revoke all on function public.get_my_heart_popups() from public, anon;
revoke all on function public.get_crush_heart_notice(text) from public, anon;
revoke all on function public.notify_mutual_heart() from public, anon, authenticated;
grant execute on function public.get_my_golden_heart() to authenticated;
grant execute on function public.set_my_golden_heart(text) to authenticated;
grant execute on function public.get_my_heart_popups() to authenticated;
grant execute on function public.get_crush_heart_notice(text) to authenticated;
