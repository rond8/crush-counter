-- Allow a random-chat participant to send an anonymous Living Flag without
-- exposing the other participant's profile id to the client.
create or replace function public.send_random_chat_flag(
  p_session_id uuid,
  p_type text,
  p_tag text
)
returns table(
  flag_id uuid,
  new_score integer,
  new_color text,
  score_delta integer,
  cost integer,
  used_free boolean,
  used_shield boolean,
  used_ad boolean
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_partner_id uuid;
begin
  select case when user1_id = auth.uid() then user2_id else user1_id end
    into v_partner_id
  from public.random_chat_sessions
  where id = p_session_id
    and (user1_id = auth.uid() or user2_id = auth.uid())
    and ended_at is null;

  if v_partner_id is null then
    raise exception 'Random chat session is not active';
  end if;

  return query
  select * from public.send_flag(v_partner_id, p_type, p_tag, true, false);
end;
$$;

grant execute on function public.send_random_chat_flag(uuid, text, text) to authenticated;

create or replace function public.get_random_chat_flag_score(p_session_id uuid)
returns table(score integer, color text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_partner_id uuid;
begin
  select case when user1_id = auth.uid() then user2_id else user1_id end
    into v_partner_id
  from public.random_chat_sessions
  where id = p_session_id
    and (user1_id = auth.uid() or user2_id = auth.uid())
    and ended_at is null;

  if v_partner_id is null then
    raise exception 'Random chat session is not active';
  end if;

  return query
  select fs.score, fs.color
  from public.get_flag_score(v_partner_id) fs;
end;
$$;

grant execute on function public.get_random_chat_flag_score(uuid) to authenticated;
