-- =====================================================================
-- Evenly: phases 6 and 7, Settle and Coming back to you.
-- Run this ONCE in Supabase > SQL Editor, on top of 01–06.
-- =====================================================================

-- ---------- UPI IDs ----------------------------------------------------
-- Stored on your member rows. Hidden from direct reads: a friend only gets
-- your UPI ID through get_my_share(), and only when they owe you.
alter table public.members
  add column upi_id text
  check (upi_id is null or upi_id ~ '^[A-Za-z0-9._-]{2,255}@[A-Za-z0-9.-]{2,64}$');

revoke select on public.members from authenticated;
grant select (id, trip_id, name, user_id, is_starter, position, created_at) on public.members to authenticated;

-- Sets your UPI ID on every trip you're in (send null or '' to remove it).
create or replace function public.set_my_upi(p_upi_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := auth.uid(); v_upi text := nullif(btrim(p_upi_id), '');
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  if v_upi is not null and v_upi !~ '^[A-Za-z0-9._-]{2,255}@[A-Za-z0-9.-]{2,64}$' then
    raise exception 'That doesn''t look like a UPI ID. It should look like name@bank';
  end if;
  update public.members set upi_id = v_upi where user_id = v_uid;
end;
$$;
revoke execute on function public.set_my_upi(text) from public, anon;
grant  execute on function public.set_my_upi(text) to authenticated;

create or replace function public.get_my_upi()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select upi_id from public.members
   where user_id = (select auth.uid()) and upi_id is not null
   order by created_at desc limit 1;
$$;
revoke execute on function public.get_my_upi() from public, anon;
grant  execute on function public.get_my_upi() to authenticated;

-- (The closed-trip member lock from 06 already allows upi_id changes.)

-- ---------- Settlement states -----------------------------------------
-- not_yet -> says_paid (friend) -> confirmed (payer). written_off is kept for
-- later and never counts as settled.
alter table public.settlements drop constraint if exists settlements_status_check;
update public.settlements set status = 'confirmed' where status = 'settled';
alter table public.settlements
  add constraint settlements_status_check
  check (status in ('not_yet', 'says_paid', 'confirmed', 'written_off'));
alter table public.settlements
  add column says_paid_at timestamptz,
  add column confirmed_at timestamptz;

-- Friend: "Yes, I paid" (UPI or cash).
create or replace function public.mark_says_paid(p_settlement_id uuid, p_method text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := auth.uid(); v_s public.settlements%rowtype;
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  if p_method not in ('upi', 'cash') then raise exception 'Pick UPI or cash'; end if;

  select s.* into v_s from public.settlements s
    join public.members m on m.id = s.from_member_id
   where s.id = p_settlement_id and m.user_id = v_uid
   for update of s;
  if v_s.id is null then raise exception 'This payment isn''t yours to mark'; end if;
  if v_s.status = 'confirmed' then raise exception 'This payment is already settled'; end if;
  if v_s.status = 'written_off' then raise exception 'This payment was written off'; end if;

  update public.settlements
     set status = 'says_paid', method = p_method, says_paid_at = now(), updated_at = now()
   where id = v_s.id;

  insert into public.events (type, trip_id, member_id, user_id, properties)
  values ('says_paid', v_s.trip_id, v_s.from_member_id, v_uid,
          jsonb_build_object('settlement_id', v_s.id, 'method', p_method, 'amount_rupees', v_s.amount_rupees,
                             'hours_since_closed', round(extract(epoch from (now() - (select closed_at from public.trips where id = v_s.trip_id))) / 3600.0, 2)));
end;
$$;
revoke execute on function public.mark_says_paid(uuid, text) from public, anon;
grant  execute on function public.mark_says_paid(uuid, text) to authenticated;

-- Payer: Confirm.
create or replace function public.confirm_settlement(p_settlement_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := auth.uid(); v_s public.settlements%rowtype;
begin
  if v_uid is null then raise exception 'Not signed in'; end if;

  select s.* into v_s from public.settlements s
    join public.members m on m.id = s.to_member_id
   where s.id = p_settlement_id and m.user_id = v_uid
   for update of s;
  if v_s.id is null then raise exception 'Only the person being paid can confirm this'; end if;
  if v_s.status <> 'says_paid' then raise exception 'There''s nothing to confirm yet'; end if;

  update public.settlements
     set status = 'confirmed', confirmed_at = now(), updated_at = now()
   where id = v_s.id;

  insert into public.events (type, trip_id, member_id, user_id, properties)
  values ('confirmed', v_s.trip_id, v_s.to_member_id, v_uid,
          jsonb_build_object('settlement_id', v_s.id, 'method', v_s.method, 'amount_rupees', v_s.amount_rupees,
                             'hours_since_says_paid', round(extract(epoch from (now() - v_s.says_paid_at)) / 3600.0, 2)));
end;
$$;
revoke execute on function public.confirm_settlement(uuid) from public, anon;
grant  execute on function public.confirm_settlement(uuid) to authenticated;

-- ---------- Coming back to you (payer only) -----------------------------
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
      'payments', coalesce(jsonb_agg(jsonb_build_object(
          'settlement_id', s.id, 'member_id', m.id, 'name', m.name, 'joined', m.user_id is not null,
          'amount_rupees', s.amount_rupees, 'status', s.status, 'method', s.method,
          'says_paid_at', s.says_paid_at, 'confirmed_at', s.confirmed_at)
        order by case s.status when 'says_paid' then 0 when 'not_yet' then 1 when 'confirmed' then 2 else 3 end,
                 s.amount_rupees desc, m.position), '[]'::jsonb)
    )
    from public.settlements s
    join public.members m on m.id = s.from_member_id
   where s.trip_id = p_trip_id and s.to_member_id = v_me
  );
end;
$$;
revoke execute on function public.get_coming_back(uuid) from public, anon;
grant  execute on function public.get_coming_back(uuid) to authenticated;

-- ---------- My share: add the payee's UPI ID ---------------------------
-- Same as 06, plus 'upi_id' on payments you make (only then).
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

  select coalesce(jsonb_agg(
           p || jsonb_build_object(
             'name', m.name,
             'upi_id', case when p ->> 'direction' = 'you_pay' then m.upi_id end,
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
