-- =====================================================================
-- Evenly: phase 2, Add bill.
-- Run this ONCE in Supabase > SQL Editor, on top of 01-setup.sql.
-- =====================================================================

-- ---------- Bills: category and "open" state -------------------------

alter table public.bills
  add column category text not null default 'food_dining'
    check (category in ('travel', 'food_dining', 'shopping', 'home_bills', 'entertainment', 'transport')),
  -- true for "Pick what you had" bills: people tick "I was part of this" later.
  add column is_open boolean not null default false;
alter table public.bills alter column category drop default;

-- Bills are now added only through add_bill(), which also writes the shares.
drop policy if exists "members can add bills" on public.bills;
revoke insert on public.bills from authenticated;

-- ---------- Shares: who owes what on each bill -----------------------

create table public.bill_shares (
  id            uuid primary key default gen_random_uuid(),
  bill_id       uuid not null references public.bills (id) on delete cascade,
  member_id     uuid not null references public.members (id) on delete cascade,
  amount_paise  bigint not null check (amount_paise >= 0),
  created_at    timestamptz not null default now(),
  unique (bill_id, member_id)
);
create index bill_shares_member_id_idx on public.bill_shares (member_id);

alter table public.bill_shares enable row level security;
revoke all on public.bill_shares from anon;
grant select on public.bill_shares to authenticated;

create policy "members can read bill shares"
  on public.bill_shares for select to authenticated
  using (exists (
    select 1 from public.bills b
    where b.id = bill_id and (select public.is_trip_member(b.trip_id))
  ));

-- ---------- Helper: split an amount equally --------------------------
-- Rewrites a bill's shares so its participants split the total equally.
-- Leftover paise go one each to the first people in trip order, so the
-- shares always add up exactly to the bill.
create or replace function public._split_bill_equally(p_bill_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_total bigint;
  v_n     int;
begin
  select amount_paise into v_total from public.bills where id = p_bill_id;
  select count(*) into v_n from public.bill_shares where bill_id = p_bill_id;
  if v_n = 0 then return; end if;

  update public.bill_shares s
     set amount_paise = (v_total / v_n) + case when r.rn <= (v_total % v_n) then 1 else 0 end
    from (
      select s2.id, row_number() over (order by m.position, m.created_at) as rn
        from public.bill_shares s2
        join public.members m on m.id = s2.member_id
       where s2.bill_id = p_bill_id
    ) r
   where s.id = r.id;
end;
$$;
revoke execute on function public._split_bill_equally(uuid) from public, anon, authenticated;

-- ---------- Add a bill ------------------------------------------------
-- p_split_type:
--   'equal'  -> p_shares = [{"member_id": "..."}, ...]   (everyone not exempted)
--   'manual' -> p_shares = [{"member_id": "...", "amount_paise": 12300}, ...]
--               amounts must add up to p_amount_paise
--   'items'  -> p_shares ignored; bill is saved open
create or replace function public.add_bill(
  p_trip_id           uuid,
  p_title             text,
  p_amount_paise      bigint,
  p_paid_by_member_id uuid,
  p_category          text,
  p_split_type        text,
  p_shares            jsonb default '[]'::jsonb,
  p_method            text default 'form'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid       uuid := auth.uid();
  v_my_member uuid;
  v_bill_id   uuid;
  v_count     int;
  v_bad       int;
  v_sum       bigint;
begin
  if v_uid is null then raise exception 'Not signed in'; end if;

  select id into v_my_member from public.members
   where trip_id = p_trip_id and user_id = v_uid;
  if v_my_member is null then raise exception 'You are not on this trip'; end if;

  if p_amount_paise is null or p_amount_paise <= 0 or p_amount_paise > 10000000000 then
    raise exception 'Amount must be more than zero';
  end if;

  if not exists (select 1 from public.members where id = p_paid_by_member_id and trip_id = p_trip_id) then
    raise exception 'Who paid must be someone on this trip';
  end if;

  if p_split_type not in ('equal', 'manual', 'items') then
    raise exception 'Unknown split type';
  end if;

  if p_split_type <> 'items' then
    select count(*),
           count(*) filter (where m.id is null),
           coalesce(sum((x ->> 'amount_paise')::bigint), 0)
      into v_count, v_bad, v_sum
      from jsonb_array_elements(coalesce(p_shares, '[]'::jsonb)) x
      left join public.members m
        on m.id = (x ->> 'member_id')::uuid and m.trip_id = p_trip_id;

    if v_count = 0 then raise exception 'Pick at least one person for this bill'; end if;
    if v_bad > 0 then raise exception 'Everyone in the split must be on this trip'; end if;
    if p_split_type = 'manual' and v_sum <> p_amount_paise then
      raise exception 'Amounts add up to % paise, but the bill is % paise', v_sum, p_amount_paise;
    end if;
  end if;

  insert into public.bills (trip_id, title, amount_paise, paid_by_member_id, category, split_type, is_open, created_by)
  values (p_trip_id, btrim(p_title), p_amount_paise, p_paid_by_member_id, p_category, p_split_type,
          p_split_type = 'items', v_uid)
  returning id into v_bill_id;

  if p_split_type = 'equal' then
    insert into public.bill_shares (bill_id, member_id, amount_paise)
    select distinct v_bill_id, (x ->> 'member_id')::uuid, 0
      from jsonb_array_elements(p_shares) x;
    perform public._split_bill_equally(v_bill_id);
  elsif p_split_type = 'manual' then
    insert into public.bill_shares (bill_id, member_id, amount_paise)
    select v_bill_id, (x ->> 'member_id')::uuid, (x ->> 'amount_paise')::bigint
      from jsonb_array_elements(p_shares) x
     where (x ->> 'amount_paise')::bigint > 0;
  end if;

  insert into public.events (type, trip_id, member_id, user_id, properties)
  values ('bill_added', p_trip_id, v_my_member, v_uid,
          jsonb_build_object('bill_id', v_bill_id, 'method', coalesce(p_method, 'form'),
                             'split_type', p_split_type, 'category', p_category,
                             'amount_paise', p_amount_paise));

  return v_bill_id;
end;
$$;
revoke execute on function public.add_bill(uuid, text, bigint, uuid, text, text, jsonb, text) from public, anon;
grant  execute on function public.add_bill(uuid, text, bigint, uuid, text, text, jsonb, text) to authenticated;

-- ---------- "I was part of this" -------------------------------------
-- For open ("Pick what you had") bills: ticks or unticks the caller,
-- then re-splits the bill equally among everyone who has ticked.
create or replace function public.set_bill_participation(p_bill_id uuid, p_in boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid       uuid := auth.uid();
  v_trip_id   uuid;
  v_open      boolean;
  v_my_member uuid;
begin
  if v_uid is null then raise exception 'Not signed in'; end if;

  select trip_id, is_open into v_trip_id, v_open from public.bills where id = p_bill_id;
  if v_trip_id is null then raise exception 'Bill not found'; end if;
  if not v_open then raise exception 'This bill is not open for ticking'; end if;

  select id into v_my_member from public.members where trip_id = v_trip_id and user_id = v_uid;
  if v_my_member is null then raise exception 'You are not on this trip'; end if;

  if p_in then
    insert into public.bill_shares (bill_id, member_id, amount_paise)
    values (p_bill_id, v_my_member, 0)
    on conflict (bill_id, member_id) do nothing;
  else
    delete from public.bill_shares where bill_id = p_bill_id and member_id = v_my_member;
  end if;

  perform public._split_bill_equally(p_bill_id);

  insert into public.events (type, trip_id, member_id, user_id, properties)
  values (case when p_in then 'bill_ticked' else 'bill_unticked' end,
          v_trip_id, v_my_member, v_uid, jsonb_build_object('bill_id', p_bill_id));
end;
$$;
revoke execute on function public.set_bill_participation(uuid, boolean) from public, anon;
grant  execute on function public.set_bill_participation(uuid, boolean) to authenticated;
