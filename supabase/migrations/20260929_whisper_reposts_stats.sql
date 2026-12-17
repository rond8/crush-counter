create or replace function public.get_whisper_stats()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'repost_aware', true,
    'sounds', coalesce((
      select jsonb_agg(to_jsonb(sound_rows) order by sound_rows.usage_count desc, sound_rows.title asc)
      from (
        select min(w.attached_music->>'title') as title,
          min(w.attached_music->>'artist') as artist,
          sum(activity.repost_weight)::bigint as usage_count
        from public.whispers w
        cross join lateral (
          select 1::bigint + count(*)::bigint as repost_weight
          from public.whisper_reposts r where r.whisper_id = w.id
        ) activity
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
    'top_hashtags', coalesce((
      select jsonb_agg(to_jsonb(tag_rows) order by tag_rows.usage_count desc, tag_rows.tag asc)
      from (
        select lower(trim(activity.tag_value)) as tag, count(*)::bigint as usage_count
        from (
          select tags.tag_value, w.created_at as activity_at
          from public.whispers w, lateral unnest(w.tags) as tags(tag_value)
          union all
          select tags.tag_value, r.created_at as activity_at
          from public.whisper_reposts r
          join public.whispers w on w.id = r.whisper_id
          cross join lateral unnest(w.tags) as tags(tag_value)
        ) activity
        where coalesce(trim(activity.tag_value), '') <> ''
          and (activity.activity_at >= now() - interval '24 hours' or (
            not exists (select 1 from public.whispers recent where recent.created_at >= now() - interval '24 hours')
            and not exists (select 1 from public.whisper_reposts recent where recent.created_at >= now() - interval '24 hours')
          ))
        group by lower(trim(activity.tag_value))
        order by usage_count desc, tag asc
        limit 10
      ) tag_rows
    ), '[]'::jsonb),
    'top_reposts', coalesce((
      select jsonb_agg(to_jsonb(repost_rows) order by repost_rows.repost_count desc, repost_rows.latest_repost_at desc)
      from (
        select w.id, w.body, w.is_anonymous,
          case when w.is_anonymous then null else p.username end as author_username,
          count(r.id)::bigint as repost_count,
          max(r.created_at) as latest_repost_at
        from public.whisper_reposts r
        join public.whispers w on w.id = r.whisper_id
        left join public.profiles p on p.id = w.user_id
        where w.parent_id is null
        group by w.id, p.username
        order by repost_count desc, latest_repost_at desc
        limit 10
      ) repost_rows
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.get_whisper_stats() from public, anon;
grant execute on function public.get_whisper_stats() to anon, authenticated;
