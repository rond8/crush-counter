alter table public.wishlists
  add column if not exists mlbb_user_id text,
  add column if not exists mlbb_zone_id text,
  add column if not exists recipient_id text,
  add column if not exists recipient_server text;

update public.wishlists
set recipient_id = mlbb_user_id,
    recipient_server = mlbb_zone_id
where game_name = 'Mobile Legends'
  and recipient_id is null;
