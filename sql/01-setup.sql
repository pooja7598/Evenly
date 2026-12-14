-- =====================================================================
-- Evenly: database setup
-- Paste this whole file into Supabase > SQL Editor > New query > Run.
-- Safe to run on a fresh project. Run it once.
--
-- Before using the app, also turn on anonymous sign-ins:
-- Supabase > Authentication > Sign In / Providers > "Allow anonymous sign-ins".
-- =====================================================================

-- ---------- Tables ----------------------------------------------------

-- A trip or night out.
create table public.trips (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (char_length(btrim(name)) between 1 and 60),
  default_split text not null default 'equal'
                check (default_split in ('equal', 'manual', 'items')),  -- items = "Pick what you had"
  currency      text not null default 'INR',
  -- Unguessable code used in the share link (/join/<share_code>).
  share_code    text not null unique default
                translate(encode(decode(replace(gen_random_uuid()::text, '-', ''), 'hex'), 'base64'), '+/=', '-_'),
  created_by    uuid references auth.users (id) on delete set null default auth.uid(),
  created_at    timestamptz not null default now()
);

-- People on a trip. Friends are names only; user_id is filled in
-- when a friend opens the link on their phone and picks their name.
create table public.members (
  id          uuid primary key default gen_random_uuid(),
  trip_id     uuid not null references public.trips (id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 1 and 40),
  user_id     uuid references auth.users (id) on delete set null,
  is_starter  boolean not null default false,
  position    int not null default 0,
  created_at  timestamptz not null default now(),
  unique (trip_id, user_id)            -- one phone = one name per trip
);
create index members_user_id_idx on public.members (user_id);
create index members_trip_id_idx on public.members (trip_id);

-- Bills. The trip page lists these; adding bills is the next screen.
-- Amounts are whole paise (₹1 = 100) so there is no rounding drift.
create table public.bills (
  id                 uuid primary key default gen_random_uuid(),
  trip_id            uuid not null references public.trips (id) on delete cascade,
  title              text not null check (char_length(btrim(title)) between 1 and 60),
  amount_paise       bigint not null check (amount_paise > 0),
  paid_by_member_id  uuid references public.members (id) on delete set null,
  split_type         text not null default 'equal'
                     check (split_type in ('equal', 'manual', 'items')),
  created_by         uuid references auth.users (id) on delete set null default auth.uid(),
  created_at         timestamptz not null default now()
);
create index bills_trip_id_idx on public.bills (trip_id);

-- Product events. Written only by database functions, never directly by the app.
create table public.events (
  id          bigint generated always as identity primary key,
  type        text not null,
  trip_id     uuid references public.trips (id) on delete set null,
  member_id   uuid references public.members (id) on delete set null,
  user_id     uuid default auth.uid(),
  properties  jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index events_type_created_idx on public.events (type, created_at);
create index events_trip_id_idx on public.events (trip_id);

-- ---------- Helper ----------------------------------------------------

-- True if the signed-in phone has claimed a name on this trip.
-- security definer so the members policy can use it without recursion.
create or replace function public.is_trip_member(p_trip_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.members m
    where m.trip_id = p_trip_id
      and m.user_id = (select auth.uid())
  );
$$;

-- ---------- Row level security ---------------------------------------
-- Anonymous sign-ins use the "authenticated" role, so every phone
-- (with its silent account) is "authenticated". Logged-out requests ("anon")
-- get nothing.

alter table public.trips   enable row level security;
alter table public.members enable row level security;
alter table public.bills   enable row level security;
alter table public.events  enable row level security;

revoke all on public.trips, public.members, public.bills, public.events from anon;
revoke all on public.events from authenticated;
grant select on public.trips, public.members, public.bills to authenticated;
grant insert on public.bills to authenticated;

-- You can see a trip, its members and its bills only if you are on it.
create policy "members can read their trips"
  on public.trips for select to authenticated
  using ((select public.is_trip_member(id)));

create policy "members can read trip members"
  on public.members for select to authenticated
  using ((select public.is_trip_member(trip_id)));

create policy "members can read trip bills"
  on public.bills for select to authenticated
  using ((select public.is_trip_member(trip_id)));

-- Ready for the Add bill screen: any member can add a bill to their trip.
create policy "members can add bills"
  on public.bills for insert to authenticated
  with check (
    (select public.is_trip_member(trip_id))
    and created_by = (select auth.uid())
  );

-- events: RLS on and no policies, so the app can't read or write it directly.
-- Read it from the SQL Editor / Table Editor (service role).

-- Trips and members are created only through start_trip() below,
-- so there are no insert policies on them.

-- ---------- Start a trip ---------------------------------------------

-- Creates the trip, the starter, the friends and the "trip_started" event
-- in one transaction. Returns the new trip id.
create or replace function public.start_trip(
  p_trip_name     text,
  p_my_name       text,
  p_friend_names  text[] default '{}',
  p_default_split text default 'equal'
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
  v_friends    text[];
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;

  -- Drop blank friend names, trim the rest, keep their order.
  select coalesce(array_agg(btrim(n) order by ord), '{}')
    into v_friends
    from unnest(coalesce(p_friend_names, '{}')) with ordinality as t(n, ord)
   where btrim(n) <> '';

  if cardinality(v_friends) > 50 then
    raise exception 'A trip can have at most 50 friends';
  end if;

  insert into public.trips (name, default_split, created_by)
  values (btrim(p_trip_name), p_default_split, v_uid)
  returning id into v_trip_id;

  insert into public.members (trip_id, name, user_id, is_starter, position)
  values (v_trip_id, btrim(p_my_name), v_uid, true, 0)
  returning id into v_starter_id;

  insert into public.members (trip_id, name, position)
  select v_trip_id, n, ord::int
    from unnest(v_friends) with ordinality as t(n, ord);

  insert into public.events (type, trip_id, member_id, user_id, properties)
  values (
    'trip_started', v_trip_id, v_starter_id, v_uid,
    jsonb_build_object('friend_count', cardinality(v_friends), 'default_split', p_default_split)
  );

  return v_trip_id;
end;
$$;

revoke execute on function public.start_trip(text, text, text[], text) from public, anon;
grant  execute on function public.start_trip(text, text, text[], text) to authenticated;
revoke execute on function public.is_trip_member(uuid) from public, anon;
grant  execute on function public.is_trip_member(uuid) to authenticated;
