-- Show persisted fame-loss notifications in the popup queue so arrow hits
-- animate immediately for online users and after sign-in for offline users.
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
      'heart_attractive', 'heart_golden', 'heart_earthquake', 'fame_loss'
    )
    and coalesce(n.body, '') <> 'Someone marked you as their partner.'
  order by n.created_at asc, n.id asc
  limit 100;
end;
$$;

revoke all on function public.get_my_heart_popups() from public, anon;
grant execute on function public.get_my_heart_popups() to authenticated;
