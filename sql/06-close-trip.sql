-- =====================================================================
-- Evenly: phase 5, Close the trip.
-- Run this ONCE in Supabase > SQL Editor, on top of 01–05.
-- =====================================================================

-- ---------- Closed state ----------------------------------------------
alter table public.trips add column closed_at timestamptz;

-- ---------- Settlements -------------------------------------------------
-- One row per payment worked out when the trip closes. Amounts are whole rupees.
create table public.settlements (
  id              uuid primary key default gen_random_uuid(),
  trip_id         uuid not null references public.trips (id) on delete cascade,
  from_member_id  uuid not null references public.members (id) on delete cascade,
  to_member_id    uuid not null references public.members (id) on delete cascade,
  amount_rupees   bigint not null check (amount_rupees > 0),
  status          text not null default 'not_yet' check (status in ('not_yet', 'says_paid', 'settled')),
  method          text check (method in ('upi', 'cash')),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index settlements_trip_idx on public.settlements (trip_id);
create index settlements_from_idx on public.settlements (from_member_id);
create index settlements_to_idx on public.settlements (to_member_id);

alter table public.settlements enable row level security;
revoke all on public.settlements from anon;
grant select on public.settlements to authenticated;

-- Privacy: you only see payments you make or receive.
create policy "you can read your own settlements"
  on public.settlements for select to authenticated
  using (exists (
    select 1 from public.members m
    where m.user_id = (select auth.uid())
      and m.id in (from_member_id, to_member_id)
  ));

-- ---------- Netting for a whole trip ----------------------------------
-- Same rules as before: net = paid - shares on complete bills, round to whole
-- rupees, leftover rupee to the member owed most, then match the member who
-- owes most with the member owed most until everyone is at zero.
create or replace function public._net_trip(p_trip_id uuid)
returns table (from_member_id uuid, to_member_id uuid, amount_rupees bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ids uuid[]; v_nets bigint[]; v_residual bigint;
  v_i int; v_lo int; v_hi int; v_amt bigint;
begin
  with complete_bills as (
    select b.id, b.amount_paise, b.paid_by_member_id from public.bills b
     where b.trip_id = p_trip_id
       and b.amount_paise = (select coalesce(sum(s.amount_paise), 0) from public.bill_shares s where s.bill_id = b.id)
  ), nets as (
    select m.id, m.position, m.created_at,
           coalesce((select sum(cb.amount_paise) from complete_bills cb where cb.paid_by_member_id = m.id), 0)
         - coalesce((select sum(s.amount_paise) from public.bill_shares s
                       join complete_bills cb on cb.id = s.bill_id where s.member_id = m.id), 0) as net_paise
      from public.members m where m.trip_id = p_trip_id
  )
  select array_agg(id order by net_paise desc, position, created_at),
         array_agg(round(net_paise / 100.0)::bigint order by net_paise desc, position, created_at)
    into v_ids, v_nets from nets;

  if v_ids is null then return; end if;

  select coalesce(sum(n), 0) into v_residual from unnest(v_nets) n;
  if v_residual <> 0 then v_nets[1] := v_nets[1] - v_residual; end if;

  loop
    v_lo := null; v_hi := null;
    for v_i in 1 .. array_length(v_ids, 1) loop
      if v_nets[v_i] < 0 and (v_lo is null or v_nets[v_i] < v_nets[v_lo]) then v_lo := v_i; end if;
      if v_nets[v_i] > 0 and (v_hi is null or v_nets[v_i] > v_nets[v_hi]) then v_hi := v_i; end if;
    end loop;
    exit when v_lo is null or v_hi is null;
    v_amt := least(-v_nets[v_lo], v_nets[v_hi]);
    v_nets[v_lo] := v_nets[v_lo] + v_amt;
    v_nets[v_hi] := v_nets[v_hi] - v_amt;
    from_member_id := v_ids[v_lo]; to_member_id := v_ids[v_hi]; amount_rupees := v_amt;
    return next;
  end loop;
end;
$$;
revoke execute on function public._net_trip(uuid) from public, anon, authenticated;

-- ---------- My share (replaces the 04 version) -------------------------
-- Open trip: netting worked out live. Closed trip: read from settlements,
-- so everyone's number stays the same while they settle.
-- Each payment: { member_id, name, direction, amount_rupees, bills, status, method, settlement_id }
create or replace function public.get_my_share(p_trip_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_me uuid;
  v_closed timestamptz;
  v_raw jsonb;
  v_payments jsonb;
  v_net bigint;
  v_bill_count int;
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  select id into v_me from public.members where trip_id = p_trip_id and user_id = v_uid;
  if v_me is null then raise exception 'You are not on this trip'; end if;
  select closed_at into v_closed from public.trips where id = p_trip_id;

  if v_closed is null then
    select coalesce(jsonb_agg(jsonb_build_object(
             'member_id', case when n.from_member_id = v_me then n.to_member_id else n.from_member_id end,
             'direction', case when n.from_member_id = v_me then 'you_pay' else 'pays_you' end,
             'amount_rupees', n.amount_rupees,
             'status', null, 'method', null, 'settlement_id', null)), '[]'::jsonb)
      into v_raw
      from public._net_trip(p_trip_id) n
     where v_me in (n.from_member_id, n.to_member_id);
  else
    select coalesce(jsonb_agg(jsonb_build_object(
             'member_id', case when st.from_member_id = v_me then st.to_member_id else st.from_member_id end,
             'direction', case when st.from_member_id = v_me then 'you_pay' else 'pays_you' end,
             'amount_rupees', st.amount_rupees,
             'status', st.status, 'method', st.method, 'settlement_id', st.id)), '[]'::jsonb)
      into v_raw
      from public.settlements st
     where st.trip_id = p_trip_id and v_me in (st.from_member_id, st.to_member_id);
  end if;

  select coalesce(sum(case when p ->> 'direction' = 'pays_you' then 1 else -1 end * (p ->> 'amount_rupees')::bigint), 0)
    into v_net from jsonb_array_elements(v_raw) p;

  -- Add names, and the bills you and that person shared.
  select coalesce(jsonb_agg(
           p || jsonb_build_object(
             'name', m.name,
             'bills', (
               select coalesce(jsonb_agg(b.title order by b.created_at), '[]'::jsonb)
                 from public.bills b
                where b.trip_id = p_trip_id
                  and b.amount_paise = (select coalesce(sum(s.amount_paise), 0) from public.bill_shares s where s.bill_id = b.id)
                  and ((b.paid_by_member_id = m.id
                        and exists (select 1 from public.bill_shares s where s.bill_id = b.id and s.member_id = v_me))
                    or (b.paid_by_member_id = v_me
                        and exists (select 1 from public.bill_shares s where s.bill_id = b.id and s.member_id = m.id)))))
           order by (p ->> 'amount_rupees')::bigint desc), '[]'::jsonb)
    into v_payments
    from jsonb_array_elements(v_raw) p join public.members m on m.id = (p ->> 'member_id')::uuid;

  select count(*) into v_bill_count from public.bills b
   where b.trip_id = p_trip_id
     and b.amount_paise = (select coalesce(sum(s.amount_paise), 0) from public.bill_shares s where s.bill_id = b.id)
     and (b.paid_by_member_id = v_me
          or exists (select 1 from public.bill_shares s where s.bill_id = b.id and s.member_id = v_me));

  return jsonb_build_object('member_id', v_me, 'net_rupees', v_net, 'bill_count', v_bill_count,
                            'closed_at', v_closed, 'payments', v_payments);
end;
$$;
revoke execute on function public.get_my_share(uuid) from public, anon;
grant  execute on function public.get_my_share(uuid) to authenticated;

-- ---------- Close the trip ---------------------------------------------
create or replace function public.close_trip(p_trip_id uuid)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_me uuid;
  v_count int;
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  select id into v_me from public.members where trip_id = p_trip_id and user_id = v_uid and is_starter;
  if v_me is null then raise exception 'Only the person who started the trip can close it'; end if;

  -- Lock the trip row so two taps can't close it twice.
  perform 1 from public.trips where id = p_trip_id and closed_at is null for update;
  if not found then raise exception 'This trip is already closed'; end if;

  insert into public.settlements (trip_id, from_member_id, to_member_id, amount_rupees)
  select p_trip_id, n.from_member_id, n.to_member_id, n.amount_rupees from public._net_trip(p_trip_id) n;
  get diagnostics v_count = row_count;

  update public.trips set closed_at = now() where id = p_trip_id;

  insert into public.events (type, trip_id, member_id, user_id, properties)
  values ('trip_closed', p_trip_id, v_me, v_uid,
          jsonb_build_object(
            'settlement_count', v_count,
            'bill_count', (select count(*) from public.bills where trip_id = p_trip_id),
            'open_bills_left_out', (select count(*) from public.bills where trip_id = p_trip_id and share_count = 0)));
  return v_count;
end;
$$;
revoke execute on function public.close_trip(uuid) from public, anon;
grant  execute on function public.close_trip(uuid) to authenticated;

-- ---------- Read-only once closed --------------------------------------
-- Bills and splits can't change after closing.
create or replace function public._block_if_trip_closed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_trip uuid;
begin
  if tg_table_name = 'bill_shares' then
    select trip_id into v_trip from public.bills where id = coalesce(new.bill_id, old.bill_id);
  else
    v_trip := coalesce(new.trip_id, old.trip_id);
  end if;
  if exists (select 1 from public.trips where id = v_trip and closed_at is not null) then
    raise exception 'This trip is closed, so bills and splits can''t change';
  end if;
  return coalesce(new, old);
end;
$$;
revoke execute on function public._block_if_trip_closed() from public, anon, authenticated;

create trigger bills_locked_when_closed
  before insert or update or delete on public.bills
  for each row execute function public._block_if_trip_closed();
create trigger bill_shares_locked_when_closed
  before insert or update or delete on public.bill_shares
  for each row execute function public._block_if_trip_closed();

-- Members: nobody can be added, removed or renamed after closing.
-- Picking your name (user_id) still works, so friends can claim and settle.
create or replace function public._lock_members_when_closed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.trips where id = coalesce(new.trip_id, old.trip_id) and closed_at is not null) then
    if tg_op <> 'UPDATE'
       or new.name is distinct from old.name
       or new.trip_id is distinct from old.trip_id
       or new.is_starter is distinct from old.is_starter
       or new.position is distinct from old.position then
      raise exception 'This trip is closed, so members can''t change';
    end if;
  end if;
  return coalesce(new, old);
end;
$$;
revoke execute on function public._lock_members_when_closed() from public, anon, authenticated;

create trigger members_locked_when_closed
  before insert or update or delete on public.members
  for each row execute function public._lock_members_when_closed();
