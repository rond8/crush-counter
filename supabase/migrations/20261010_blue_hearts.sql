-- Anonymous blue hearts: one descriptive word per sender/recipient pair.
create table if not exists public.blue_hearts (
  id uuid not null default gen_random_uuid() unique,
  sender_id uuid not null references auth.users(id) on delete cascade,
  target_id uuid not null references auth.users(id) on delete cascade,
  word text not null check (
    char_length(word) between 1 and 32 and word !~ '[[:space:]]'
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (sender_id, target_id),
  constraint blue_hearts_no_self check (sender_id <> target_id)
);

create index if not exists blue_hearts_target_created_idx
  on public.blue_hearts (target_id, created_at desc);

alter table public.blue_hearts enable row level security;
revoke all on public.blue_hearts from public, anon, authenticated;

create or replace function public.send_blue_heart(p_username text, p_word text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  clean_username text := lower(trim(coalesce(p_username, '')));
  clean_word text := trim(coalesce(p_word, ''));
  -- Named v_target_id (not target_id) so it cannot collide with the
  -- blue_hearts.target_id column in the on-conflict clause below.
  v_target_id uuid;
begin
  if me is null then raise exception 'Not authenticated'; end if;
  if clean_word = '' or char_length(clean_word) > 32 or clean_word ~ '[[:space:]]' then
    raise exception 'Enter a single descriptive word (up to 32 characters)';
  end if;

  select p.id into v_target_id
  from public.profiles p
  where p.username = clean_username
    and p.id <> me;

  if v_target_id is null then
    raise exception 'Choose a registered username other than your own';
  end if;

  insert into public.blue_hearts (sender_id, target_id, word)
  values (me, v_target_id, clean_word)
  on conflict (sender_id, target_id) do update
    set word = excluded.word, created_at = now(), updated_at = now();
end;
$$;

create or replace function public.get_my_received_blue_hearts()
returns table (id uuid, word text, created_at timestamptz)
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
  select bh.id, bh.word, bh.created_at
  from public.blue_hearts bh
  where bh.target_id = me
  order by bh.created_at desc;
end;
$$;

revoke all on function public.send_blue_heart(text, text) from public, anon;
revoke all on function public.get_my_received_blue_hearts() from public, anon;
grant execute on function public.send_blue_heart(text, text) to authenticated;
grant execute on function public.get_my_received_blue_hearts() to authenticated;
