-- Spin cost: 5 -> 10 coins per turn.
--
-- The cost lives *inline* inside public.spin_wheel(), so the function has to be
-- redefined to change it. Rather than pasting a full copy of the body (which
-- would silently clobber a live prize pool that differs from the copy committed
-- in supabase/schema.sql), this rewrites only the `spin_cost` constant inside
-- whatever definition is currently deployed, keeping free spins from rewarded
-- ads and the prize pool untouched.
--
-- Safe to run more than once: if the cost is already 10 it just says so.

do $$
declare
  def    text;
  newdef text;
begin
  select pg_get_functiondef(p.oid)
    into def
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname = 'spin_wheel'
     and p.pronargs = 0;

  if def is null then
    raise notice 'public.spin_wheel() not found - run supabase/schema.sql first.';
    return;
  end if;

  newdef := regexp_replace(
    def,
    'spin_cost\s+constant\s+integer\s*:=\s*[0-9]+',
    'spin_cost constant integer := 10',
    'i'
  );

  if newdef = def then
    raise notice 'public.spin_wheel() already charges 10 coins (or uses a different constant name).';
    return;
  end if;

  execute newdef;
end;
$$;

revoke all on function public.spin_wheel() from public, anon;
grant execute on function public.spin_wheel() to authenticated;

-- Show the cost that is now live.
select pg_get_functiondef(p.oid) as spin_wheel_definition
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.proname = 'spin_wheel'
   and p.pronargs = 0;
