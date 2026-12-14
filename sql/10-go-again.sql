-- =====================================================================
-- Evenly: Go again with this group.
-- Run this ONCE in Supabase > SQL Editor, on top of 01–09.
-- A closed trip can start a fresh trip with the same people. Names that
-- were claimed stay claimed (same phones), so nobody picks their name
-- again. Nothing else carries over: no bills, shares or settlements.
-- Open payments stay on the old trip, where only the two people in each
-- payment can see them (the RLS from 06/07 is unchanged).
-- =====================================================================

-- Which closed trip a trip was started from. One "go again" per closed
-- trip, so two friends tapping at once land on the same new trip.
alter table public.trips add column if not exists revived_from uuid
  references public.trips (id) on delete set null;
create unique index if not exists trips_one_revival on public.trips (revived_from)
  where revived_from is not null;

create or replace function public.revive_trip(
  p_old_trip_id uuid,
  p_trip_name   text default null,
  p_start_date  date default null,
  p_end_date    date default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid      uuid := auth.uid();
  v_old      public.trips;
  v_me_old   public.members;
  v_new_id   uuid;
  v_me_new   uuid;
  v_name     text;
begin
  if v_uid is null then raise exception 'Not signed in'; end if;

  select * into v_old from public.trips where id = p_old_trip_id for update;
  if v_old.id is null then raise exception 'Trip not found'; end if;

  select * into v_me_old from public.members where trip_id = p_old_trip_id and user_id = v_uid;
  if v_me_old.id is null then raise exception 'You are not on this trip'; end if;
  if v_old.closed_at is null then raise exception 'Close this trip before going again'; end if;
  if p_end_date is not null and p_start_date is not null and p_end_date < p_start_date then
    raise exception 'The end date is before the start date';
  end if;

  -- Someone already went again: send everyone to that trip.
  select id into v_new_id from public.trips where revived_from = p_old_trip_id;
  if v_new_id is not null then return v_new_id; end if;

  v_name := coalesce(nullif(btrim(p_trip_name), ''), v_old.name);

  insert into public.trips (name, default_split, created_by, start_date, end_date, revived_from)
  values (v_name, v_old.default_split, v_uid, p_start_date, coalesce(p_end_date, p_start_date), v_old.id)
  returning id into v_new_id;

  -- Same people, same order, same phones. The person going again starts it.
  insert into public.members (trip_id, name, user_id, is_starter, position)
  select v_new_id, m.name, m.user_id, coalesce(m.user_id = v_uid, false), m.position
    from public.members m
   where m.trip_id = v_old.id;

  select id into v_me_new from public.members where trip_id = v_new_id and user_id = v_uid;

  insert into public.events (type, trip_id, member_id, user_id, properties)
  values ('trip_revived', v_new_id, v_me_new, v_uid,
          jsonb_build_object(
            'from_trip_id', v_old.id,
            'member_count', (select count(*) from public.members where trip_id = v_new_id),
            'claimed_count', (select count(*) from public.members where trip_id = v_new_id and user_id is not null),
            'days_since_closed', (now()::date - v_old.closed_at::date),
            'has_dates', p_start_date is not null));

  return v_new_id;
end;
$$;
revoke execute on function public.revive_trip(uuid, text, date, date) from public, anon;
grant  execute on function public.revive_trip(uuid, text, date, date) to authenticated;
