-- =====================================================================
-- Evenly: phase 3b, match the wireframes.
-- Run this ONCE in Supabase > SQL Editor, on top of 01, 02 and 03.
--   * Trips get optional dates (shown as "12–14 Nov").
--   * My share lists the bills behind each payment.
-- =====================================================================

-- ---------- Trip dates ------------------------------------------------

alter table public.trips
  add column start_date date,
  add column end_date   date,
  add constraint trips_dates_order check (end_date is null or start_date is null or end_date >= start_date);

-- start_trip() gains two optional date parameters. Drop the old version first
-- so there is only one start_trip.
drop function if exists public.start_trip(text, text, text[], text);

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
  v_friends    text[];
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;

  select coalesce(array_agg(btrim(n) order by ord), '{}')
    into v_friends
    from unnest(coalesce(p_friend_names, '{}')) with ordinality as t(n, ord)
   where btrim(n) <> '';

  if cardinality(v_friends) > 50 then
    raise exception 'A trip can have at most 50 friends';
  end if;

  insert into public.trips (name, default_split, created_by, start_date, end_date)
  values (btrim(p_trip_name), p_default_split, v_uid, p_start_date, coalesce(p_end_date, p_start_date))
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
    jsonb_build_object('friend_count', cardinality(v_friends), 'default_split', p_default_split,
                       'has_dates', p_start_date is not null)
  );

  return v_trip_id;
end;
$$;

revoke execute on function public.start_trip(text, text, text[], text, date, date) from public, anon;
grant  execute on function public.start_trip(text, text, text[], text, date, date) to authenticated;

-- ---------- My share: bills behind each payment ------------------------
-- Same netting as 03; each payment now also carries "bills": the titles of
-- bills where one of you paid and the other was in it.
create or replace function public.get_my_share(p_trip_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid       uuid := auth.uid();
  v_me        uuid;
  v_ids       uuid[];
  v_nets      bigint[];      -- whole rupees
  v_residual  bigint;
  v_i         int;
  v_lo        int;
  v_hi        int;
  v_amt       bigint;
  v_payments  jsonb := '[]'::jsonb;
  v_my_net    bigint := 0;
  v_bill_count int;
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  select id into v_me from public.members where trip_id = p_trip_id and user_id = v_uid;
  if v_me is null then raise exception 'You are not on this trip'; end if;

  with complete_bills as (
    select b.id, b.amount_paise, b.paid_by_member_id
      from public.bills b
     where b.trip_id = p_trip_id
       and b.amount_paise = (select coalesce(sum(s.amount_paise), 0) from public.bill_shares s where s.bill_id = b.id)
  ),
  nets as (
    select m.id, m.position, m.created_at,
           coalesce((select sum(cb.amount_paise) from complete_bills cb where cb.paid_by_member_id = m.id), 0)
         - coalesce((select sum(s.amount_paise) from public.bill_shares s
                       join complete_bills cb on cb.id = s.bill_id
                      where s.member_id = m.id), 0) as net_paise
      from public.members m
     where m.trip_id = p_trip_id
  )
  select array_agg(id order by net_paise desc, position, created_at),
         array_agg(round(net_paise / 100.0)::bigint order by net_paise desc, position, created_at)
    into v_ids, v_nets
    from nets;

  -- Leftover rupee from rounding goes to the payer (first entry = owed the most).
  select coalesce(sum(n), 0) into v_residual from unnest(v_nets) n;
  if v_residual <> 0 then
    v_nets[1] := v_nets[1] - v_residual;
  end if;

  for v_i in 1 .. coalesce(array_length(v_ids, 1), 0) loop
    if v_ids[v_i] = v_me then v_my_net := v_nets[v_i]; end if;
  end loop;

  -- Greedy matching.
  loop
    v_lo := null; v_hi := null;
    for v_i in 1 .. coalesce(array_length(v_ids, 1), 0) loop
      if v_nets[v_i] < 0 and (v_lo is null or v_nets[v_i] < v_nets[v_lo]) then v_lo := v_i; end if;
      if v_nets[v_i] > 0 and (v_hi is null or v_nets[v_i] > v_nets[v_hi]) then v_hi := v_i; end if;
    end loop;
    exit when v_lo is null or v_hi is null;

    v_amt := least(-v_nets[v_lo], v_nets[v_hi]);
    v_nets[v_lo] := v_nets[v_lo] + v_amt;
    v_nets[v_hi] := v_nets[v_hi] - v_amt;

    -- Keep only the payments that involve me.
    if v_ids[v_lo] = v_me then
      v_payments := v_payments || jsonb_build_object('member_id', v_ids[v_hi], 'direction', 'you_pay', 'amount_rupees', v_amt);
    elsif v_ids[v_hi] = v_me then
      v_payments := v_payments || jsonb_build_object('member_id', v_ids[v_lo], 'direction', 'pays_you', 'amount_rupees', v_amt);
    end if;
  end loop;

  -- Add names, and the bills you and that person shared (one paid, the other was in it).
  select coalesce(jsonb_agg(
           p || jsonb_build_object(
             'name', m.name,
             'bills', (
               select coalesce(jsonb_agg(b.title order by b.created_at), '[]'::jsonb)
                 from public.bills b
                where b.trip_id = p_trip_id
                  and b.amount_paise = (select coalesce(sum(s.amount_paise), 0) from public.bill_shares s where s.bill_id = b.id)
                  and (
                       (b.paid_by_member_id = m.id
                        and exists (select 1 from public.bill_shares s where s.bill_id = b.id and s.member_id = v_me))
                    or (b.paid_by_member_id = v_me
                        and exists (select 1 from public.bill_shares s where s.bill_id = b.id and s.member_id = m.id))
                  )
             )
           )
           order by (p ->> 'amount_rupees')::bigint desc), '[]'::jsonb)
    into v_payments
    from jsonb_array_elements(v_payments) p
    join public.members m on m.id = (p ->> 'member_id')::uuid;

  select count(*) into v_bill_count
    from public.bills b
   where b.trip_id = p_trip_id
     and b.amount_paise = (select coalesce(sum(s.amount_paise), 0) from public.bill_shares s where s.bill_id = b.id)
     and (b.paid_by_member_id = v_me
          or exists (select 1 from public.bill_shares s where s.bill_id = b.id and s.member_id = v_me));

  return jsonb_build_object(
    'member_id', v_me,
    'net_rupees', v_my_net,
    'bill_count', v_bill_count,
    'payments', v_payments
  );
end;
$$;
revoke execute on function public.get_my_share(uuid) from public, anon;
grant  execute on function public.get_my_share(uuid) to authenticated;
