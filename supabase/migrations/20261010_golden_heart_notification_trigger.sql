-- Create one notification whenever a golden-heart recipient is selected or changed.
create or replace function public.notify_golden_heart_recipient()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  sender_name text;
begin
  if tg_op = 'UPDATE' and old.target_id is not distinct from new.target_id then
    return new;
  end if;

  select coalesce(nullif(p.display_name, ''), p.username)
    into sender_name
  from public.profiles p
  where p.id = new.sender_id;

  insert into public.notifications (recipient_id, type, title, body, link)
  values (
    new.target_id,
    'heart_golden',
    coalesce(sender_name, 'Someone') || ' picked you as a best friend',
    'You are their golden heart.',
    '/feelings'
  );

  return new;
end;
$$;

revoke all on function public.notify_golden_heart_recipient() from public, anon, authenticated;

drop trigger if exists golden_heart_notification on public.golden_hearts;
create trigger golden_heart_notification
  after insert or update of target_id on public.golden_hearts
  for each row
  execute function public.notify_golden_heart_recipient();

-- Notification creation now belongs to the table trigger, so the RPC only
-- updates the selection and does not create a duplicate notification.
create or replace function public.set_my_golden_heart(p_username text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  clean_username text := lower(trim(coalesce(p_username, '')));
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

  select gh.target_id into previous_target
  from public.golden_hearts gh
  where gh.sender_id = me;
  if previous_target = target_id then return; end if;

  insert into public.golden_hearts (sender_id, target_id, updated_at)
  values (me, target_id, now())
  on conflict (sender_id) do update
    set target_id = excluded.target_id, updated_at = now();
end;
$$;

revoke all on function public.set_my_golden_heart(text) from public, anon;
grant execute on function public.set_my_golden_heart(text) to authenticated;
