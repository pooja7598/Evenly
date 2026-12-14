-- =====================================================================
-- Evenly: remove UPI IDs completely.
-- Run this ONCE in Supabase > SQL Editor, on top of 01–10.
-- Evenly never asks for or stores a UPI ID. People pay outside the app,
-- then tap "Paid by UPI" or "Paid in cash" (settlements.method stays).
-- =====================================================================

-- My share: same as before, without the payee's UPI ID.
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

-- The UPI ID functions and column.
drop function if exists public.set_my_upi(text);
drop function if exists public.get_my_upi();
alter table public.members drop column if exists upi_id;
