-- Notify someone when the person they have a crush on sends a heart elsewhere.
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (
  type in (
    'admirer', 'admin_message', 'mention', 'fame_gift', 'priority', 'fame_loss',
    'heart_pink', 'heart_red', 'heart_purple', 'heart_messy', 'heart_green',
    'heart_attractive', 'heart_golden', 'heart_earthquake'
  )
);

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
      'heart_attractive', 'heart_golden', 'heart_earthquake'
    )
    and coalesce(n.body, '') <> 'Someone marked you as their partner.'
  order by n.created_at asc, n.id asc
  limit 100;
end;
$$;

revoke all on function public.get_my_heart_popups() from public, anon;
grant execute on function public.get_my_heart_popups() to authenticated;

create or replace function public.notify_crush_earthquake()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  sender_username text;
  sender_name text;
begin
  if tg_op = 'UPDATE' and old.target_username is not distinct from new.target_username then
    return new;
  end if;

  select p.username, coalesce(nullif(p.display_name, ''), p.username, 'Someone')
    into sender_username, sender_name
  from public.profiles p
  where p.id = new.sender_id;

  if sender_username is null then
    return new;
  end if;

  insert into public.notifications (recipient_id, type, title, body, link)
  select c.sender_id,
    'heart_earthquake',
    coalesce(sender_name, 'Your crush') || ' sent a heart to someone else',
    'Your crush just sent a heart to someone else. Brace yourself!',
    '/feelings'
  from public.crushes c
  join public.profiles recipient on recipient.id = c.sender_id
  where c.target_username = sender_username
    and recipient.username <> new.target_username
    and c.sender_id <> new.sender_id;

  return new;
end;
$$;

revoke all on function public.notify_crush_earthquake() from public, anon, authenticated;

drop trigger if exists crush_earthquake_notification on public.crushes;
create trigger crush_earthquake_notification
  after insert or update of target_username on public.crushes
  for each row
  execute function public.notify_crush_earthquake();
