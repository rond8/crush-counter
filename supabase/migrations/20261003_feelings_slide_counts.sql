-- Competition is the number of other accounts with the same current crush.
insert into public.user_feelings (user_id, heart_type, target_username, target_label)
select c.sender_id, 'pink', c.target_username, c.target_username
from public.crushes c
on conflict (user_id) do nothing;

create or replace function public.get_my_crush_competition_count()
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  total integer;
begin
  if me is null then raise exception 'Not authenticated'; end if;
  select count(*)::integer into total
  from public.crushes mine
  join public.crushes others on others.target_username = mine.target_username
    and others.sender_id <> me
  where mine.sender_id = me;
  return coalesce(total, 0);
end;
$$;

create or replace function public.get_my_attractive_received_count()
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  total integer;
begin
  if me is null then raise exception 'Not authenticated'; end if;
  select count(*)::integer into total from public.attractive_hearts where target_id = me;
  return coalesce(total, 0);
end;
$$;

revoke all on function public.get_my_crush_competition_count() from public, anon;
revoke all on function public.get_my_attractive_received_count() from public, anon;
grant execute on function public.get_my_crush_competition_count() to authenticated;
grant execute on function public.get_my_attractive_received_count() to authenticated;
