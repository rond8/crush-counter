-- Punch session duration bump: 3 seconds -> 10 seconds.
-- Run this in the Supabase SQL Editor (SQL REQUIRED for the punch overlay).
-- Fresh installs get this value from supabase/schema.sql.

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

grant execute on function use_punching_gloves(uuid, text) to authenticated;
