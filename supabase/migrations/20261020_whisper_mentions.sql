-- 20261020 Whisper mentions
-- Typing @username in a whisper (a new post or a reply) notifies that
-- registered account with a 'mention' notification, linking back to the
-- whisper wall — or to the comment thread page when it was a reply.
-- Reuses the same mention type the announcements feature uses.

-- 'mention' is already on the notifications type check list
-- (20261005_and_later constraint updates), so no constraint change here.

begin;

create or replace function public.notify_whisper_mentions()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := new.user_id;
  v_body text := coalesce(new.body, '');
  v_link text;
  v_snippet text;
  v_mention text;
begin
  if position('@' in v_body) = 0 then
    return new;
  end if;

  if new.parent_id is not null then
    v_link := '/whisper/' || new.parent_id::text;
  else
    v_link := '/whispers';
  end if;
  v_snippet := left(v_body, 120);

  for v_mention in
    select distinct lower(m[1])
    from regexp_matches(v_body, '@([a-zA-Z0-9_]{3,20})', 'g') as m
  loop
    insert into notifications (recipient_id, type, title, body, link)
    select p.id, 'mention', 'You were mentioned in a whisper', v_snippet, v_link
    from profiles p
    where p.username = v_mention
      and p.id is distinct from v_user_id;
    -- Mentioning yourself does not notify you.
  end loop;

  return new;
end;
$$;

drop trigger if exists whisper_mention_notification on whispers;
create trigger whisper_mention_notification
after insert on whispers
for each row execute function public.notify_whisper_mentions();

commit;
