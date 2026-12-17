-- Remove discussion content as soon as a battle rolls over, and clean up
-- expired rounds even if nobody visits the Anime page to start the next one.
create or replace function public.delete_previous_anime_character_battle_comments()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.round_id is distinct from new.round_id then
    delete from public.anime_character_battle_comments where round_id = old.round_id;
  end if;
  return new;
end;
$$;

revoke all on function public.delete_previous_anime_character_battle_comments() from public, anon, authenticated;

drop trigger if exists anime_character_battle_clear_previous_comments
  on public.anime_character_battle_state;
create trigger anime_character_battle_clear_previous_comments
after update of round_id on public.anime_character_battle_state
for each row
when (old.round_id is distinct from new.round_id)
execute function public.delete_previous_anime_character_battle_comments();

create or replace function public.cleanup_expired_anime_character_battle_comments()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  removed_count bigint;
begin
  delete from public.anime_character_battle_comments c
  where c.round_id <> coalesce(
    (select s.round_id from public.anime_character_battle_state s where s.slot = 1 and s.ends_at > now()),
    '00000000-0000-0000-0000-000000000000'::uuid
  );
  get diagnostics removed_count = row_count;
  return removed_count;
end;
$$;

revoke all on function public.cleanup_expired_anime_character_battle_comments() from public, anon, authenticated;

do $schedule$
declare
  existing_job_id bigint;
begin
  select jobid into existing_job_id
  from cron.job
  where jobname = 'cleanup-anime-character-battle-comments';

  if existing_job_id is not null then
    perform cron.unschedule(existing_job_id);
  end if;

  perform cron.schedule(
    'cleanup-anime-character-battle-comments',
    '* * * * *',
    $command$select public.cleanup_expired_anime_character_battle_comments();$command$
  );
end;
$schedule$;
