-- =====================================================================
-- Evenly: phase 3, My share.
-- Run this ONCE in Supabase > SQL Editor, on top of 01 and 02.
-- =====================================================================

-- ---------- Privacy: you can only read your own shares ---------------
-- Until now any trip member could read every row of bill_shares, which
-- would let a phone work out what everyone owes. From now on you only
-- see your own rows; the netting below runs inside the database.

drop policy if exists "members can read bill shares" on public.bill_shares;

create policy "you can read your own shares"
  on public.bill_shares for select to authenticated
  using (exists (
    select 1 from public.members m
    where m.id = member_id and m.user_id = (select auth.uid())
  ));

-- The trip page still needs "split between N people", so keep a count on the bill.
alter table public.bills add column share_count int not null default 0;

update public.bills b
   set share_count = (select count(*) from public.bill_shares s where s.bill_id = b.id);

create or replace function public._sync_bill_share_count()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.bills b
     set share_count = (select count(*) from public.bill_shares s where s.bill_id = b.id)
   where b.id = coalesce(new.bill_id, old.bill_id);
  return null;
end;
$$;
revoke execute on function public._sync_bill_share_count() from public, anon, authenticated;

create trigger bill_shares_sync_count
  after insert or delete on public.bill_shares
  for each row execute function public._sync_bill_share_count();

-- ---------- My share: netting -----------------------------------------
-- For the signed-in phone, returns only its own result:
--   { member_id, net_rupees, bill_count,
--     payments: [ { member_id, name, direction: 'you_pay' | 'pays_you', amount_rupees } ] }
--
-- 1. For every member: net = total they paid - total of their shares.
--    Only complete bills count (shares add up to the bill), so an open
--    "Pick what you had" bill nobody has ticked yet is left out.
-- 2. Round each net to whole rupees. If rounding leaves a rupee over or
--    short, it goes to the payer (the member owed the most).
-- 3. Repeatedly match the member who owes most with the member owed most,
--    create a payment for the smaller amount, until everyone is at zero.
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

  -- Add names.
  select coalesce(jsonb_agg(p || jsonb_build_object('name', m.name) order by (p ->> 'amount_rupees')::bigint desc), '[]'::jsonb)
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
