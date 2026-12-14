-- =====================================================================
-- Evenly: reminders and nudges.
-- Run this ONCE in Supabase > SQL Editor, on top of 01–07.
--
-- Days count from the day the trip closed, in India time (Asia/Kolkata):
--   "Day 3" = 3 days after closing.  "Never" = no reminder, but a nudge
--   still opens after day 5.  A nudge opens the day AFTER the friend's
--   reminder day.
-- =====================================================================

-- ---------- Your reminder (private) -----------------------------------
-- New member columns are not in the column grant from 07, so phones can't
-- read anyone's reminder directly. Only the functions below use them.
alter table public.members
  add column reminder_choice text not null default 'day3' check (reminder_choice in ('day3', 'custom', 'never')),
  add column reminder_date   date,
  add constraint members_custom_reminder_has_date check (reminder_choice <> 'custom' or reminder_date is not null);

create or replace function public._today_ist()
returns date language sql stable set search_path = '' as $$
  select (now() at time zone 'Asia/Kolkata')::date;
$$;

-- The day a member's reminder fires (null if never or the trip isn't closed).
create or replace function public._reminder_day(p_member_id uuid)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select case m.reminder_choice
           when 'custom' then m.reminder_date
           when 'day3'   then case when t.closed_at is null then null
                                   else (t.closed_at at time zone 'Asia/Kolkata')::date + 3 end
           else null
         end
    from public.members m join public.trips t on t.id = m.trip_id
   where m.id = p_member_id;
$$;

-- The day after which a nudge to this member opens (day 5 if they chose never).
create or replace function public._nudge_after(p_member_id uuid)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select case when t.closed_at is null then null
              when m.reminder_choice = 'never' then (t.closed_at at time zone 'Asia/Kolkata')::date + 5
              else public._reminder_day(m.id) end
    from public.members m join public.trips t on t.id = m.trip_id
   where m.id = p_member_id;
$$;
revoke execute on function public._reminder_day(uuid) from public, anon, authenticated;
revoke execute on function public._nudge_after(uuid) from public, anon, authenticated;

create or replace function public.set_my_reminder(p_trip_id uuid, p_choice text, p_date date default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := auth.uid(); v_me uuid;
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  if p_choice not in ('day3', 'custom', 'never') then raise exception 'Pick Day 3, a day, or Never'; end if;
  if p_choice = 'custom' and p_date is null then raise exception 'Pick a day'; end if;
  select id into v_me from public.members where trip_id = p_trip_id and user_id = v_uid;
  if v_me is null then raise exception 'You are not on this trip'; end if;

  update public.members
     set reminder_choice = p_choice,
         reminder_date = case when p_choice = 'custom' then p_date end
   where id = v_me;

  insert into public.events (type, trip_id, member_id, user_id, properties)
  values ('reminder_set', p_trip_id, v_me, v_uid, jsonb_build_object('choice', p_choice));
end;
$$;
revoke execute on function public.set_my_reminder(uuid, text, date) from public, anon;
grant  execute on function public.set_my_reminder(uuid, text, date) to authenticated;

create or replace function public.get_my_reminder(p_trip_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('choice', m.reminder_choice, 'date', m.reminder_date,
                            'fires_on', public._reminder_day(m.id))
    from public.members m
   where m.trip_id = p_trip_id and m.user_id = (select auth.uid());
$$;
revoke execute on function public.get_my_reminder(uuid) from public, anon;
grant  execute on function public.get_my_reminder(uuid) to authenticated;

-- ---------- Nudges -------------------------------------------------------
create table public.nudges (
  id              uuid primary key default gen_random_uuid(),
  trip_id         uuid not null references public.trips (id) on delete cascade,
  settlement_id   uuid not null references public.settlements (id) on delete cascade,
  from_member_id  uuid not null references public.members (id) on delete cascade,  -- the payer
  to_member_id    uuid not null references public.members (id) on delete cascade,  -- the friend
  created_at      timestamptz not null default now(),
  unique (trip_id, from_member_id, to_member_id)                                   -- one per person per trip
);
alter table public.nudges enable row level security;
revoke all on public.nudges from anon, authenticated;

create or replace function public._nudge_text(p_settlement_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select 'Evenly is reminding you for ' || payer.name || ': your share for ' || t.name
         || ' is waiting. Settle in two taps.'
    from public.settlements s
    join public.members payer on payer.id = s.to_member_id
    join public.trips t on t.id = s.trip_id
   where s.id = p_settlement_id;
$$;
revoke execute on function public._nudge_text(uuid) from public, anon, authenticated;

-- Payer only. Returns the nudge text (for WhatsApp too).
create or replace function public.send_nudge(p_settlement_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := auth.uid(); v_s public.settlements%rowtype; v_after date;
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  select s.* into v_s from public.settlements s
    join public.members m on m.id = s.to_member_id
   where s.id = p_settlement_id and m.user_id = v_uid;
  if v_s.id is null then raise exception 'Only the person being paid can nudge'; end if;
  if v_s.status <> 'not_yet' then raise exception 'This one is already paid or settled'; end if;

  v_after := public._nudge_after(v_s.from_member_id);
  if v_after is null or public._today_ist() <= v_after then
    raise exception 'A nudge opens after their own reminder day';
  end if;

  insert into public.nudges (trip_id, settlement_id, from_member_id, to_member_id)
  values (v_s.trip_id, v_s.id, v_s.to_member_id, v_s.from_member_id)
  on conflict (trip_id, from_member_id, to_member_id) do nothing;
  if not found then raise exception 'You''ve already nudged them on this trip'; end if;

  insert into public.events (type, trip_id, member_id, user_id, properties)
  values ('nudge_sent', v_s.trip_id, v_s.to_member_id, v_uid,
          jsonb_build_object('settlement_id', v_s.id, 'to_member_id', v_s.from_member_id,
                             'days_since_closed', public._today_ist() - (select (closed_at at time zone 'Asia/Kolkata')::date from public.trips where id = v_s.trip_id)));
  return public._nudge_text(v_s.id);
end;
$$;
revoke execute on function public.send_nudge(uuid) from public, anon;
grant  execute on function public.send_nudge(uuid) to authenticated;

-- ---------- Banners for this phone --------------------------------------
-- reminder: your reminder day has come and you still owe (not yet paid).
-- nudge:    a payer nudged you and you still owe them.
create or replace function public.get_my_alerts()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(a order by a ->> 'kind' desc), '[]'::jsonb) from (
    -- nudges
    select jsonb_build_object(
             'kind', 'nudge', 'trip_id', t.id, 'trip_name', t.name, 'settlement_id', s.id,
             'text', public._nudge_text(s.id)) as a
      from public.nudges n
      join public.settlements s on s.id = n.settlement_id
      join public.members me on me.id = n.to_member_id
      join public.trips t on t.id = n.trip_id
     where me.user_id = (select auth.uid()) and s.status = 'not_yet'
    union all
    -- your own reminders
    select jsonb_build_object(
             'kind', 'reminder', 'trip_id', t.id, 'trip_name', t.name,
             'fires_on', public._reminder_day(me.id),
             'amount_rupees', (select sum(s.amount_rupees) from public.settlements s
                                where s.from_member_id = me.id and s.status = 'not_yet'))
      from public.members me
      join public.trips t on t.id = me.trip_id
     where me.user_id = (select auth.uid())
       and t.closed_at is not null
       and public._reminder_day(me.id) <= public._today_ist()
       and exists (select 1 from public.settlements s where s.from_member_id = me.id and s.status = 'not_yet')
       -- a nudge banner already covers this trip
       and not exists (select 1 from public.nudges n join public.settlements s on s.id = n.settlement_id
                        where n.to_member_id = me.id and s.status = 'not_yet')
  ) x;
$$;
revoke execute on function public.get_my_alerts() from public, anon;
grant  execute on function public.get_my_alerts() to authenticated;

-- ---------- Coming back to you: add nudge state -------------------------
-- nudge: 'sent' | 'open' | 'locked' | null (not needed). The friend's
-- reminder choice and date are never returned.
create or replace function public.get_coming_back(p_trip_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_uid uuid := auth.uid(); v_me uuid;
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  select id into v_me from public.members where trip_id = p_trip_id and user_id = v_uid;
  if v_me is null then raise exception 'You are not on this trip'; end if;

  return (
    select jsonb_build_object(
      'total_rupees', coalesce(sum(s.amount_rupees) filter (where s.status <> 'written_off'), 0),
      'back_rupees', coalesce(sum(s.amount_rupees) filter (where s.status = 'confirmed'), 0),
      'days_since_closed', public._today_ist() - (select (closed_at at time zone 'Asia/Kolkata')::date from public.trips where id = p_trip_id),
      'payments', coalesce(jsonb_agg(jsonb_build_object(
          'settlement_id', s.id, 'member_id', m.id, 'name', m.name, 'joined', m.user_id is not null,
          'amount_rupees', s.amount_rupees, 'status', s.status, 'method', s.method,
          'says_paid_at', s.says_paid_at, 'confirmed_at', s.confirmed_at,
          'nudge', case
                     when s.status <> 'not_yet' then null
                     when exists (select 1 from public.nudges n where n.trip_id = p_trip_id
                                   and n.from_member_id = v_me and n.to_member_id = m.id) then 'sent'
                     when public._nudge_after(m.id) < public._today_ist() then 'open'
                     else 'locked' end,
          'nudge_text', case when s.status = 'not_yet' then public._nudge_text(s.id) end)
        order by case s.status when 'says_paid' then 0 when 'not_yet' then 1 when 'confirmed' then 2 else 3 end,
                 s.amount_rupees desc, m.position), '[]'::jsonb)
    )
    from public.settlements s
    join public.members m on m.id = s.from_member_id
   where s.trip_id = p_trip_id and s.to_member_id = v_me
  );
end;
$$;
