-- 20261020 App opens tracking
-- Counts how many times the app was actually opened (not just distinct
-- users). The client calls record_app_open() once per app launch; the
-- log is server-side only (RLS: nobody reads rows directly) and the
-- dashboard reads aggregate counts only through get_app_open_stats().

begin;

create table if not exists public.app_opens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  opened_at timestamptz not null default now()
);

alter table public.app_opens enable row level security;

-- Rows are written only inside the security-definer RPC. No client ever
-- reads the raw log, so no select policies: nothing leaks user_id/request
-- history through table access.
revoke all on public.app_opens from public, authenticated, anon;
grant insert on public.app_opens to authenticated;

create index if not exists app_opens_opened_at_idx on public.app_opens (opened_at);

create or replace function public.record_app_open()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'Not authenticated'; end if;
  insert into public.app_opens (user_id) values (me);
end;
$$;

create or replace function public.get_app_stats()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'opens_today', (
      select count(*) from public.app_opens
      where opened_at >= date_trunc('day', now() at time zone 'Asia/Manila') at time zone 'Asia/Manila'
    ),
    'opens_24h', (
      select count(*) from public.app_opens where opened_at >= now() - interval '24 hours'
    ),
    'opens_7d', (
      select count(*) from public.app_opens where opened_at >= now() - interval '7 days'
    ),
    'opens_total', (select count(*) from public.app_opens),
    'users_today', (
      select count(distinct user_id) from public.app_opens
      where opened_at >= date_trunc('day', now() at time zone 'Asia/Manila') at time zone 'Asia/Manila'
    ),
    'hearts_blue', (select count(*) from public.blue_hearts),
    'hearts_missyou', (select count(*) from public.missyou_hearts),
    'hearts_question', (select count(*) from public.question_hearts),
    'hearts_attractive', (select count(*) from public.attractive_hearts),
    'hearts_golden', (select count(*) from public.golden_hearts),
    'hearts_today', (
      select count(*) from (
        select 1 from public.blue_hearts where created_at >= date_trunc('day', now() at time zone 'Asia/Manila') at time zone 'Asia/Manila'
        union all select 1 from public.missyou_hearts where created_at >= date_trunc('day', now() at time zone 'Asia/Manila') at time zone 'Asia/Manila'
        union all select 1 from public.question_hearts where created_at >= date_trunc('day', now() at time zone 'Asia/Manila') at time zone 'Asia/Manila'
        union all select 1 from public.attractive_hearts where created_at >= date_trunc('day', now() at time zone 'Asia/Manila') at time zone 'Asia/Manila'
        union all select 1 from public.golden_hearts where created_at >= date_trunc('day', now() at time zone 'Asia/Manila') at time zone 'Asia/Manila'
      ) h
    ),
    'tracking_started', (select min(opened_at) from public.app_opens)
  );
$$;

grant execute on function public.record_app_open() to authenticated;
grant execute on function public.get_app_stats() to authenticated, anon;

commit;
