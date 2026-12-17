-- =========================================================
-- Living Flag — extra flags now cost 5 coins (was 50)
--
-- Run this after 20261022_living_flag.sql (and the ambiguity
-- hotfix). Safe to re-run.
--
-- Only the price changes; free daily limits, the 72h cooldown,
-- tier scoring and all other behaviour are untouched.
-- =========================================================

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

grant execute on function public.send_flag(uuid, text, text, boolean, boolean) to authenticated;

notify pgrst, 'reload schema';
