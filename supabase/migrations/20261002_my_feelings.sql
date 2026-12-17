-- Heart preferences and up to two outgoing attractive hearts.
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

-- Keep existing users' current Crush Counter selection when they move to My Feelings.
insert into public.user_feelings (user_id, heart_type, target_username, target_label)
select c.sender_id, 'pink', c.target_username, c.target_username
from public.crushes c
on conflict (user_id) do nothing;

alter table public.user_feelings enable row level security;
alter table public.attractive_hearts enable row level security;
revoke all on public.user_feelings, public.attractive_hearts from anon, authenticated;

alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (
  type in ('admirer', 'admin_message', 'mention', 'fame_gift', 'priority', 'fame_loss',
    'heart_pink', 'heart_red', 'heart_purple', 'heart_messy', 'heart_green', 'heart_attractive')
);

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
      -- Preserve the current pending/invite behavior for unregistered crush usernames.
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

-- Notify both users when a pink crush becomes mutual, without exposing the sender before that point.
create or replace function public.notify_mutual_heart()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  sender_username text;
  recipient_id uuid;
begin
  if tg_op = 'UPDATE' and old.target_username = new.target_username then return new; end if;
  select p.username into sender_username from public.profiles p where p.id = new.sender_id;
  select p.id into recipient_id from public.profiles p where p.username = new.target_username;
  if recipient_id is not null then
    insert into public.notifications (recipient_id, type, title, body, link)
    values (recipient_id, 'heart_green', 'You received a green heart', 'Someone has a crush on you.', '/feelings');
  end if;
  if recipient_id is null or not exists (
    select 1 from public.crushes back where back.sender_id = recipient_id and back.target_username = sender_username
  ) then return new; end if;
  insert into public.notifications (recipient_id, type, title, body, link)
  values
    (new.sender_id, 'heart_purple', 'It’s a mutual heart!', 'Your crush likes you back.', '/feelings'),
    (recipient_id, 'heart_purple', 'It’s a mutual heart!', 'Your crush likes you back.', '/feelings');
  return new;
end;
$$;

drop trigger if exists notify_mutual_heart_trigger on public.crushes;
create trigger notify_mutual_heart_trigger after insert or update of target_username on public.crushes
for each row execute function public.notify_mutual_heart();

revoke all on function public.get_my_feelings() from public, anon;
revoke all on function public.set_my_feelings(text, text, text) from public, anon;
revoke all on function public.set_attractive_hearts(text[]) from public, anon;
revoke all on function public.notify_mutual_heart() from public, anon, authenticated;
grant execute on function public.get_my_feelings() to authenticated;
grant execute on function public.set_my_feelings(text, text, text) to authenticated;
grant execute on function public.set_attractive_hearts(text[]) to authenticated;
