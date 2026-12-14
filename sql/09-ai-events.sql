-- =====================================================================
-- Evenly: Add bill with AI (event logging only).
-- Run this ONCE in Supabase > SQL Editor, on top of 01–08.
-- The AI itself runs in the Vercel function /api/parse-bill; it never
-- writes to the database. Bills are still saved only by add_bill(),
-- with p_method = 'ai' (check card) or 'ai_form' (form filled by AI).
-- =====================================================================

-- Lets the app log AI-related events for a trip you're on:
--   ai_field_edited  {field}       someone changed a field the AI filled
--   ai_fallback      {reason}      the AI failed or took over 5 seconds
--   ai_read          {ms}          the AI read a line (no text is stored)
create or replace function public.log_ai_event(p_trip_id uuid, p_type text, p_props jsonb default '{}'::jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := auth.uid(); v_me uuid;
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  if p_type not in ('ai_field_edited', 'ai_fallback', 'ai_read') then raise exception 'Unknown event'; end if;
  select id into v_me from public.members where trip_id = p_trip_id and user_id = v_uid;
  if v_me is null then raise exception 'You are not on this trip'; end if;

  insert into public.events (type, trip_id, member_id, user_id, properties)
  values (p_type, p_trip_id, v_me, v_uid,
          -- keep only small, known keys; never the typed text
          jsonb_strip_nulls(jsonb_build_object(
            'field',  left(p_props ->> 'field', 20),
            'reason', left(p_props ->> 'reason', 40),
            'ms',     case when (p_props ->> 'ms') ~ '^\d{1,6}$' then (p_props ->> 'ms')::int end)));
end;
$$;
revoke execute on function public.log_ai_event(uuid, text, jsonb) from public, anon;
grant  execute on function public.log_ai_event(uuid, text, jsonb) to authenticated;
