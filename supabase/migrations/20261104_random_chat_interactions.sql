-- Shared prompts, replies, and reactions for random chat.

alter table public.random_chat_messages
  add column if not exists reply_to_id uuid references public.random_chat_messages(id) on delete set null;

create table if not exists public.random_chat_topics (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.random_chat_sessions(id) on delete cascade,
  requested_by uuid not null references auth.users(id) on delete cascade,
  topic text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.random_chat_message_reactions (
  message_id uuid not null references public.random_chat_messages(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  reaction text not null,
  created_at timestamptz not null default now(),
  primary key (message_id, user_id)
);

create or replace function public.random_chat_member(p_session_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.random_chat_sessions
    where id = p_session_id
      and ended_at is null
      and (user1_id = auth.uid() or user2_id = auth.uid())
  );
$$;

create or replace function public.request_random_chat_topic(p_session_id uuid)
returns table(id uuid, topic text, created_at timestamptz)
language plpgsql security definer set search_path = public as $$
declare
  v_topics text[] := array[
    'What is a small thing that made you smile today?',
    'If you could instantly learn one skill, what would it be?',
    'What song have you had on repeat lately?',
    'What is your ideal lazy-day activity?',
    'Which place would you love to visit next?',
    'What game, show, or movie would you recommend right now?'
  ];
begin
  if not public.random_chat_member(p_session_id) then raise exception 'Random chat session is not active'; end if;
  return query insert into public.random_chat_topics(session_id, requested_by, topic)
    values (p_session_id, auth.uid(), v_topics[1 + floor(random() * array_length(v_topics, 1))::int])
    returning random_chat_topics.id, random_chat_topics.topic, random_chat_topics.created_at;
end;
$$;

create or replace function public.get_random_chat_topic(p_session_id uuid)
returns table(id uuid, topic text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select t.id, t.topic, t.created_at from public.random_chat_topics t
  where t.session_id = p_session_id and public.random_chat_member(p_session_id)
  order by t.created_at desc limit 1;
$$;

create or replace function public.send_random_chat_reply(p_session_id uuid, p_body text, p_reply_to_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.random_chat_member(p_session_id) then raise exception 'Random chat session is not active'; end if;
  if not exists (select 1 from public.random_chat_messages where id = p_reply_to_id and session_id = p_session_id) then
    raise exception 'Message to reply to was not found';
  end if;
  insert into public.random_chat_messages(session_id, sender_id, body, reply_to_id)
    values (p_session_id, auth.uid(), left(trim(p_body), 1000), p_reply_to_id);
end;
$$;

create or replace function public.get_random_chat_message_meta(p_session_id uuid)
returns table(message_id uuid, reply_to_id uuid, reaction_counts jsonb)
language sql stable security definer set search_path = public as $$
  select m.id, m.reply_to_id,
    coalesce((select jsonb_object_agg(r.reaction, r.total) from (
      select reaction, count(*) total from public.random_chat_message_reactions where message_id = m.id group by reaction
    ) r), '{}'::jsonb)
  from public.random_chat_messages m
  where m.session_id = p_session_id and public.random_chat_member(p_session_id);
$$;

create or replace function public.toggle_random_chat_message_reaction(p_session_id uuid, p_message_id uuid, p_reaction text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.random_chat_member(p_session_id) then raise exception 'Random chat session is not active'; end if;
  if not exists (select 1 from public.random_chat_messages where id = p_message_id and session_id = p_session_id) then raise exception 'Message not found'; end if;
  if exists (select 1 from public.random_chat_message_reactions where message_id = p_message_id and user_id = auth.uid() and reaction = p_reaction) then
    delete from public.random_chat_message_reactions where message_id = p_message_id and user_id = auth.uid();
  else
    insert into public.random_chat_message_reactions(message_id, user_id, reaction) values (p_message_id, auth.uid(), p_reaction)
    on conflict (message_id, user_id) do update set reaction = excluded.reaction, created_at = now();
  end if;
end;
$$;

grant execute on function public.request_random_chat_topic(uuid) to authenticated;
grant execute on function public.get_random_chat_topic(uuid) to authenticated;
grant execute on function public.send_random_chat_reply(uuid, text, uuid) to authenticated;
grant execute on function public.get_random_chat_message_meta(uuid) to authenticated;
grant execute on function public.toggle_random_chat_message_reaction(uuid, uuid, text) to authenticated;
