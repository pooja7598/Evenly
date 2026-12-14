-- =====================================================================
-- Evenly: Start a trip, every field required.
-- Run this ONCE in Supabase > SQL Editor, on top of 01–11.
-- The date columns came with 04; the first part only adds them if they're
-- missing, so it's safe either way. Older trips keep their empty dates.
-- =====================================================================

alter table public.trips add column if not exists start_date date;
alter table public.trips add column if not exists end_date   date;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'trips_dates_order') then
    alter table public.trips add constraint trips_dates_order
      check (end_date is null or start_date is null or end_date >= start_date);
  end if;
end $$;

-- Same start_trip as before, now checking the same rules as the screen:
-- trip name 1–60 characters, a start date (end defaults to it, never before it),
-- your name, at least one friend, no name twice (ignoring capitals and spaces),
-- and a split picked.
create or replace function public.start_trip(
  p_trip_name     text,
  p_my_name       text,
  p_friend_names  text[] default '{}',
  p_default_split text default 'equal',
  p_start_date    date default null,
  p_end_date      date default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid        uuid := auth.uid();
  v_trip_id    uuid;
  v_starter_id uuid;
  v_name       text := regexp_replace(btrim(coalesce(p_trip_name, '')), '\s+', ' ', 'g');
  v_me         text := regexp_replace(btrim(coalesce(p_my_name, '')), '\s+', ' ', 'g');
  v_friends    text[];
  v_dup        text;
  v_end        date := coalesce(p_end_date, p_start_date);
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  if char_length(v_name) not between 1 and 60 then raise exception 'Give your trip a name'; end if;
  if p_start_date is null then raise exception 'Pick when the trip is'; end if;
  if v_end < p_start_date then raise exception 'The end date can''t be before the start'; end if;
  if v_me = '' then raise exception 'Add your name'; end if;
  if p_default_split is null or p_default_split not in ('equal', 'manual', 'items') then
    raise exception 'Pick how you usually split';
  end if;

  -- Empty boxes ignored, spaces trimmed.
  select coalesce(array_agg(n order by ord), '{}')
    into v_friends
    from (select regexp_replace(btrim(x), '\s+', ' ', 'g') as n, ord
            from unnest(coalesce(p_friend_names, '{}')) with ordinality as t(x, ord)) f
   where n <> '';

  if cardinality(v_friends) = 0 then raise exception 'Add at least one friend'; end if;
  if cardinality(v_friends) > 50 then raise exception 'A trip can have at most 50 friends'; end if;

  select min(n) into v_dup
    from (select n, count(*) over (partition by lower(n)) as c
            from unnest(array_prepend(v_me, v_friends)) as t(n)) d
   where c > 1;
  if v_dup is not null then raise exception '% is already on the trip', v_dup; end if;

  insert into public.trips (name, default_split, created_by, start_date, end_date)
  values (v_name, p_default_split, v_uid, p_start_date, v_end)
  returning id into v_trip_id;

  insert into public.members (trip_id, name, user_id, is_starter, position)
  values (v_trip_id, v_me, v_uid, true, 0)
  returning id into v_starter_id;

  insert into public.members (trip_id, name, position)
  select v_trip_id, n, ord::int
    from unnest(v_friends) with ordinality as t(n, ord);

  insert into public.events (type, trip_id, member_id, user_id, properties)
  values ('trip_started', v_trip_id, v_starter_id, v_uid,
          jsonb_build_object('friend_count', cardinality(v_friends), 'default_split', p_default_split,
                             'has_dates', true, 'days', v_end - p_start_date + 1));

  return v_trip_id;
end;
$$;

revoke execute on function public.start_trip(text, text, text[], text, date, date) from public, anon;
grant  execute on function public.start_trip(text, text, text[], text, date, date) to authenticated;
