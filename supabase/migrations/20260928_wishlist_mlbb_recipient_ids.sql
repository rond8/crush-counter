alter table public.wishlists
  add column if not exists mlbb_user_id text,
  add column if not exists mlbb_zone_id text;
