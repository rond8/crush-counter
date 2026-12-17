-- Timestamp new likes so daily rankings don't treat old likes as today's.
alter table public.whisper_likes add column if not exists created_at timestamptz;
create index if not exists whisper_likes_created_at_idx on public.whisper_likes (created_at desc);

create or replace function public.like_whisper(p_whisper_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'Not authenticated'; end if;
  if exists (select 1 from public.whisper_likes where whisper_id = p_whisper_id and user_id = me) then
    delete from public.whisper_likes where whisper_id = p_whisper_id and user_id = me;
    return false;
  else
    insert into public.whisper_likes (whisper_id, user_id, created_at)
    values (p_whisper_id, me, now());
    return true;
  end if;
end;
$$;

create table if not exists public.whisper_search_stats (
  term text not null,
  searched_on date not null,
  search_count bigint not null default 0,
  primary key (term, searched_on)
);
create index if not exists whisper_search_stats_date_idx
  on public.whisper_search_stats (searched_on desc);
alter table public.whisper_search_stats enable row level security;
revoke all on public.whisper_search_stats from anon, authenticated;

create or replace function public.record_whisper_search(p_query text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  search_word text;
begin
  if auth.uid() is null or p_query is null or char_length(trim(p_query)) < 2 then return; end if;

  for search_word in
    select distinct token
    from regexp_split_to_table(left(lower(trim(p_query)), 120), '[^[:alnum:]]+') as words(token)
    where char_length(token) between 3 and 32
      and token not in ('about', 'after', 'again', 'also', 'and', 'are', 'but', 'for', 'from', 'how', 'into', 'its', 'not', 'our', 'that', 'the', 'their', 'then', 'there', 'these', 'they', 'this', 'those', 'too', 'was', 'what', 'when', 'where', 'which', 'who', 'with', 'you', 'your')
  loop
    insert into public.whisper_search_stats (term, searched_on, search_count)
    values (search_word, (now() at time zone 'UTC')::date, 1)
    on conflict (term, searched_on) do update
      set search_count = public.whisper_search_stats.search_count + 1;
  end loop;

  delete from public.whisper_search_stats
  where searched_on < (now() at time zone 'UTC')::date - 90;
end;
$$;
revoke all on function public.record_whisper_search(text) from public, anon;
grant execute on function public.record_whisper_search(text) to authenticated;

create or replace function public.get_whisper_stats()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'sounds', coalesce((
      select jsonb_agg(to_jsonb(sound_rows) order by sound_rows.usage_count desc, sound_rows.title asc)
      from (
        select min(w.attached_music->>'title') as title,
          min(w.attached_music->>'artist') as artist,
          count(*)::bigint as usage_count
        from public.whispers w
        where coalesce(trim(w.attached_music->>'title'), '') <> ''
        group by lower(trim(w.attached_music->>'title')), lower(trim(coalesce(w.attached_music->>'artist', '')))
        order by usage_count desc, lower(min(w.attached_music->>'title'))
        limit 10
      ) sound_rows
    ), '[]'::jsonb),
    'search_terms', coalesce((
      select jsonb_agg(to_jsonb(term_rows) order by term_rows.search_count desc, term_rows.term asc)
      from (
        select term, sum(search_count)::bigint as search_count
        from public.whisper_search_stats
        where searched_on >= (now() at time zone 'UTC')::date - 29
        group by term
        order by search_count desc, term asc
        limit 10
      ) term_rows
    ), '[]'::jsonb),
    'top_posts', coalesce((
      select jsonb_agg(to_jsonb(post_rows) order by post_rows.daily_likes desc, post_rows.created_at desc)
      from (
        select w.id, w.body, w.is_anonymous,
          case when w.is_anonymous then null else p.username end as author_username,
          count(*)::bigint as daily_likes,
          w.created_at
        from public.whispers w
        join public.whisper_likes wl on wl.whisper_id = w.id
        left join public.profiles p on p.id = w.user_id
        where w.parent_id is null
          and wl.created_at >= (date_trunc('day', now() at time zone 'UTC') at time zone 'UTC')
          and wl.created_at < ((date_trunc('day', now() at time zone 'UTC') + interval '1 day') at time zone 'UTC')
        group by w.id, p.username
        order by daily_likes desc, w.created_at desc
        limit 5
      ) post_rows
    ), '[]'::jsonb)
  );
$$;
revoke all on function public.get_whisper_stats() from public, anon;
grant execute on function public.get_whisper_stats() to authenticated;

select cron.schedule(
  'cleanup-whisper-search-stats-daily',
  '0 4 * * *',
  $$delete from public.whisper_search_stats where searched_on < (now() at time zone 'UTC')::date - 90;$$
);
