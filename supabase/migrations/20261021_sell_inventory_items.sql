-- Sell one unused inventory item for coins.
--
-- Payouts are based on rarity (keep in sync with SELL_PRICE_BY_RARITY in
-- src/pages/Inventory.jsx):
--   Common 2 | Rare 3 | Epic 5 | Legendary 8 | Mythic 12
--
-- Selling deletes the inventory row so it can no longer be used. Coins are
-- credited in the same transaction, and the row is locked against concurrent
-- sell requests.

create or replace function sell_inventory_item(p_item_id uuid)
returns table(sold_item_type text, coins_awarded integer, new_balance integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  v_type text;
  v_price integer;
  v_balance integer;
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;

  delete from inventory_items
  where id = p_item_id
    and owner_id = me
    and used_at is null
  returning item_type into v_type;

  if v_type is null then
    raise exception 'Item not found or already used';
  end if;

  v_price := case
    when v_type in ('clover', 'pettreat', 'pettoy') then 2
    when v_type in ('fire', 'lighter', 'arrow', 'rose', 'chocolate') then 3
    when v_type in ('sword', 'shield', 'petmedicine', 'handshake') then 5
    when v_type in ('magnet', 'mirror', 'punching_gloves', 'mysterybox') then 8
    when v_type in ('star', 'spear', 'crown', 'shield_gold') then 12
    else 2
  end;

  update profiles
  set coins = coins + v_price
  where id = me
  returning coins into v_balance;

  if v_balance is null then
    raise exception 'Profile not found';
  end if;

  return query select v_type, v_price, v_balance;
end;
$$;

revoke execute on function sell_inventory_item(uuid) from public, anon;
grant execute on function sell_inventory_item(uuid) to authenticated;
