-- FIX: send RPCs fail with:
--   'column reference "target_id" is ambiguous'
-- The local variable `target_id` collided with the table column of the same
-- name inside the ON CONFLICT clause (PL/pgSQL variable_conflict = error).
-- Renamed to v_target_id in all three functions. Run this in the Supabase
-- SQL Editor. Safe to re-run.

-- 1. Blue hearts (20261010)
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

-- 2. Miss-you hearts (20261013)
create or replace function public.send_missyou_heart(p_username text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  clean_username text := lower(trim(coalesce(p_username, '')));
  v_target_id uuid;
begin
  if me is null then raise exception 'Not authenticated'; end if;
  if clean_username = '' then raise exception 'Choose a username'; end if;

  select p.id into v_target_id
  from public.profiles p
  where p.username = clean_username
    and p.id <> me;

  if v_target_id is null then
    raise exception 'Choose a registered username other than your own';
  end if;

  update public.profiles set coins = coins - 5 where id = me and coins >= 5;
  if not found then
    raise exception 'Not enough coins (a miss-you heart costs 5 coins)';
  end if;

  insert into public.missyou_hearts (sender_id, target_id)
  values (me, v_target_id)
  on conflict (sender_id, target_id) do update
    set created_at = now(), updated_at = now();
end;
$$;

-- 3. Question hearts (20261013)
create or replace function public.send_question_heart(p_username text, p_question text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  clean_username text := lower(trim(coalesce(p_username, '')));
  clean_question text := trim(coalesce(p_question, ''));
  v_target_id uuid;
begin
  if me is null then raise exception 'Not authenticated'; end if;
  if clean_username = '' then raise exception 'Choose a username'; end if;
  if char_length(clean_question) < 1 or char_length(clean_question) > 140 then
    raise exception 'Ask a question up to 140 characters';
  end if;

  select p.id into v_target_id
  from public.profiles p
  where p.username = clean_username
    and p.id <> me;

  if v_target_id is null then
    raise exception 'Choose a registered username other than your own';
  end if;

  update public.profiles set coins = coins - 5 where id = me and coins >= 5;
  if not found then
    raise exception 'Not enough coins (a question heart costs 5 coins)';
  end if;

  insert into public.question_hearts (sender_id, target_id, question)
  values (me, v_target_id, clean_question)
  on conflict (sender_id, target_id) do update
    set question = excluded.question, created_at = now(), updated_at = now();
end;
$$;

grant execute on function public.send_blue_heart(text, text) to authenticated;
grant execute on function public.send_missyou_heart(text) to authenticated;
grant execute on function public.send_question_heart(text, text) to authenticated;
