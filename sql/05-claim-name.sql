-- =====================================================================
-- Evenly: phase 4, Claim your name.
-- Run this ONCE in Supabase > SQL Editor, on top of 01–04.
-- =====================================================================

-- ---------- New-phone requests ----------------------------------------
-- "That's me, but on a new phone": a phone asks to take over a name that
-- is already claimed. The trip starter approves or declines.
create table public.claim_requests (
  id                 uuid primary key default gen_random_uuid(),
  trip_id            uuid not null references public.trips (id) on delete cascade,
  member_id          uuid not null references public.members (id) on delete cascade,
  requester_user_id  uuid not null references auth.users (id) on delete cascade,
  status             text not null default 'pending' check (status in ('pending', 'approved', 'declined')),
  created_at         timestamptz not null default now(),
  decided_at         timestamptz
);
create unique index claim_requests_one_pending
  on public.claim_requests (member_id, requester_user_id) where status = 'pending';
create index claim_requests_trip_idx on public.claim_requests (trip_id, status);

-- Only the functions below touch this table.
alter table public.claim_requests enable row level security;
revoke all on public.claim_requests from anon, authenticated;

-- ---------- Helper: log a claim ---------------------------------------
create or replace function public._log_claim(p_trip_id uuid, p_member_id uuid, p_user_id uuid, p_method text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.events (type, trip_id, member_id, user_id, properties)
  select 'claimed', p_trip_id, p_member_id, p_user_id,
         jsonb_build_object(
           'method', p_method,
           'hours_since_trip_started', round(extract(epoch from (now() - t.created_at)) / 3600.0, 2),
           'within_48h', now() - t.created_at <= interval '48 hours'
         )
    from public.trips t where t.id = p_trip_id;
$$;
revoke execute on function public._log_claim(uuid, uuid, uuid, text) from public, anon, authenticated;

-- ---------- Look up a trip from its link -----------------------------
-- Works for any signed-in phone that has the link (the share code is the secret).
-- Returns names only: no amounts, no bills.
create or replace function public.get_trip_for_claim(p_share_code text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  v_trip public.trips%rowtype;
  v_me   uuid;
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  select * into v_trip from public.trips where share_code = p_share_code;
  if v_trip.id is null then return null; end if;

  select id into v_me from public.members where trip_id = v_trip.id and user_id = v_uid;

  return jsonb_build_object(
    'trip_id', v_trip.id,
    'name', v_trip.name,
    'start_date', v_trip.start_date,
    'end_date', v_trip.end_date,
    'started_by', (select m.name from public.members m where m.trip_id = v_trip.id and m.is_starter limit 1),
    'my_member_id', v_me,
    'members', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', m.id, 'name', m.name, 'claimed', m.user_id is not null, 'is_starter', m.is_starter)
             order by m.position, m.created_at), '[]'::jsonb)
        from public.members m where m.trip_id = v_trip.id
    ),
    'my_pending_request', (
      select jsonb_build_object('id', r.id, 'member_id', r.member_id, 'status', r.status)
        from public.claim_requests r
       where r.trip_id = v_trip.id and r.requester_user_id = v_uid
       order by r.created_at desc limit 1
    )
  );
end;
$$;
revoke execute on function public.get_trip_for_claim(text) from public, anon;
grant  execute on function public.get_trip_for_claim(text) to authenticated;

-- ---------- Claim a name ----------------------------------------------
create or replace function public.claim_member(p_share_code text, p_member_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid     uuid := auth.uid();
  v_trip_id uuid;
  v_done    uuid;
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  select id into v_trip_id from public.trips where share_code = p_share_code;
  if v_trip_id is null then raise exception 'This trip link does not work any more'; end if;

  if exists (select 1 from public.members where trip_id = v_trip_id and user_id = v_uid) then
    raise exception 'This phone already has a name on this trip';
  end if;

  -- Only succeeds if nobody claimed it first.
  update public.members
     set user_id = v_uid
   where id = p_member_id and trip_id = v_trip_id and user_id is null
  returning id into v_done;

  if v_done is null then raise exception 'Someone already picked that name'; end if;

  perform public._log_claim(v_trip_id, v_done, v_uid, 'link');
  return v_trip_id;
end;
$$;
revoke execute on function public.claim_member(text, uuid) from public, anon;
grant  execute on function public.claim_member(text, uuid) to authenticated;

-- ---------- "That's me, but on a new phone" ----------------------------
create or replace function public.request_new_phone(p_share_code text, p_member_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid     uuid := auth.uid();
  v_trip_id uuid;
  v_req     uuid;
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  select id into v_trip_id from public.trips where share_code = p_share_code;
  if v_trip_id is null then raise exception 'This trip link does not work any more'; end if;

  if exists (select 1 from public.members where trip_id = v_trip_id and user_id = v_uid) then
    raise exception 'This phone already has a name on this trip';
  end if;
  if not exists (select 1 from public.members where id = p_member_id and trip_id = v_trip_id and user_id is not null) then
    raise exception 'That name is not claimed yet, so you can just tap it';
  end if;

  -- One open request per phone per trip: replace any earlier pending one.
  update public.claim_requests set status = 'declined', decided_at = now()
   where trip_id = v_trip_id and requester_user_id = v_uid and status = 'pending';

  insert into public.claim_requests (trip_id, member_id, requester_user_id)
  values (v_trip_id, p_member_id, v_uid)
  returning id into v_req;

  insert into public.events (type, trip_id, member_id, user_id, properties)
  values ('new_phone_requested', v_trip_id, p_member_id, v_uid, jsonb_build_object('request_id', v_req));
  return v_req;
end;
$$;
revoke execute on function public.request_new_phone(text, uuid) from public, anon;
grant  execute on function public.request_new_phone(text, uuid) to authenticated;

-- Starter only: pending new-phone requests for a trip.
create or replace function public.get_new_phone_requests(p_trip_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', r.id, 'member_id', r.member_id, 'name', m.name, 'created_at', r.created_at)
         order by r.created_at), '[]'::jsonb)
    from public.claim_requests r
    join public.members m on m.id = r.member_id
   where r.trip_id = p_trip_id
     and r.status = 'pending'
     and exists (select 1 from public.members s
                  where s.trip_id = p_trip_id and s.is_starter and s.user_id = (select auth.uid()));
$$;
revoke execute on function public.get_new_phone_requests(uuid) from public, anon;
grant  execute on function public.get_new_phone_requests(uuid) to authenticated;

-- Starter only: approve (moves the name to the new phone) or decline.
create or replace function public.decide_new_phone(p_request_id uuid, p_approve boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_req public.claim_requests%rowtype;
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  select * into v_req from public.claim_requests where id = p_request_id and status = 'pending';
  if v_req.id is null then raise exception 'This request was already handled'; end if;

  if not exists (select 1 from public.members
                  where trip_id = v_req.trip_id and is_starter and user_id = v_uid) then
    raise exception 'Only the person who started the trip can approve this';
  end if;

  if p_approve then
    if exists (select 1 from public.members where trip_id = v_req.trip_id and user_id = v_req.requester_user_id) then
      raise exception 'That phone has already picked another name on this trip';
    end if;
    update public.members set user_id = v_req.requester_user_id where id = v_req.member_id;
    update public.claim_requests set status = 'approved', decided_at = now() where id = v_req.id;
    -- Any other pending requests for the same name are now out of date.
    update public.claim_requests set status = 'declined', decided_at = now()
     where member_id = v_req.member_id and status = 'pending';
    perform public._log_claim(v_req.trip_id, v_req.member_id, v_req.requester_user_id, 'new_phone');
  else
    update public.claim_requests set status = 'declined', decided_at = now() where id = v_req.id;
  end if;

  insert into public.events (type, trip_id, member_id, user_id, properties)
  values (case when p_approve then 'new_phone_approved' else 'new_phone_declined' end,
          v_req.trip_id, v_req.member_id, v_uid, jsonb_build_object('request_id', v_req.id));
end;
$$;
revoke execute on function public.decide_new_phone(uuid, boolean) from public, anon;
grant  execute on function public.decide_new_phone(uuid, boolean) to authenticated;
