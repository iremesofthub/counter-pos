-- Table orders are recorded (stock, reports, receipt) only once the money is in.
--   * Accepting a menu order makes an open, unpaid order. No stock is taken yet.
--   * Money taken by one person is confirmed by another: waiter and cashier.
--   * A confirmed Pesapal payment needs no person.

-- Who took the money and who confirmed it. approved_at is null while it waits.
create table public.payment_claims (
  business_id uuid not null references public.businesses on delete cascade,
  sale_id text not null,
  method text not null check (method in ('cash', 'momo', 'card')),
  claimed_by uuid,
  claimed_name text not null default '',
  claimed_role public.member_role,
  claimed_at timestamptz not null default now(),
  approved_by uuid,
  approved_name text,
  approved_at timestamptz,
  primary key (business_id, sale_id)
);
alter table public.payment_claims enable row level security;
revoke all on public.payment_claims from anon, authenticated;
grant select on public.payment_claims to authenticated;
create policy "serving staff read" on public.payment_claims for select to authenticated
  using (private.has_role(business_id, array['owner', 'manager', 'cashier', 'waiter']::public.member_role[]));

-- Pay-first orders kept out of the kitchen until paid.
create table private.held_sales (business_id uuid not null, sale_id text not null, primary key (business_id, sale_id));
create table private.pesapal_payments (
  tracking_id text primary key,
  business_id uuid not null,
  sale_id text not null,
  amount integer not null,
  created_at timestamptz not null default now()
);
-- Only the hash of the secret the app's server proves itself with. Filled by hand, never in a migration.
create table private.app_secrets (name text primary key, hash text not null);
alter table private.held_sales enable row level security;
alter table private.pesapal_payments enable row level security;
alter table private.app_secrets enable row level security;
revoke all on private.held_sales, private.pesapal_payments, private.app_secrets from public, anon, authenticated;

-- An open order becomes paid only through the functions below, never by a direct update.
create or replace function private.guard_order_update()
returns trigger language plpgsql set search_path = '' as $$
declare
  free text[] := array['status', 'prep_status', 'print_count', 'synced_at'];
begin
  if old.status = 'open' and new.status = 'paid' then
    free := free || array['method', 'tendered', 'cashier'];
  end if;
  if (to_jsonb(new) - free) is distinct from (to_jsonb(old) - free) then
    raise exception 'A recorded sale cannot be edited';
  end if;
  if new.status is distinct from old.status then
    if old.status = 'void' then raise exception 'A void cannot be undone'; end if;
    if old.status = 'open' and new.status = 'paid' then
      if coalesce(current_setting('app.settle', true), '') <> '1' then
        raise exception 'Record the payment from the payment buttons';
      end if;
    elsif new.status <> 'void' or not private.has_role(old.business_id, array['owner', 'manager']::public.member_role[]) then
      raise exception 'Only an owner or manager can void a sale';
    end if;
  end if;
  new.synced_at := now();
  return new;
end;
$$;

-- Paying is what takes the stock.
create function private.take_stock_when_paid()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- Orders accepted before this rule already took their stock.
  if not exists (select 1 from public.stock_movements m
                 where m.business_id = new.business_id and m.ref = new.id and m.reason = 'sale') then
    insert into public.stock_movements (business_id, id, stock_id, qty, reason, ref, at, location)
    select new.business_id, gen_random_uuid()::text, n.stock_id, -n.qty, 'sale', new.id, now(), 'shop'
    from private.stock_need(new.business_id, new.lines) n
    join public.stock_items s on s.business_id = new.business_id and s.id = n.stock_id;
  end if;
  return null;
end;
$$;
create trigger take_stock_when_paid after update of status on public.orders
  for each row when (old.status = 'open' and new.status = 'paid')
  execute function private.take_stock_when_paid();

create function private.settle(target uuid, sale text, pay_method text, taken_by text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  held boolean;
  made boolean;
begin
  delete from private.held_sales h where h.business_id = target and h.sale_id = sale;
  held := found;
  select exists (select 1 from public.orders o
    cross join lateral jsonb_array_elements(o.lines) l
    join public.products p on p.business_id = o.business_id and p.id = l ->> 'productId'
    join public.businesses b on b.id = o.business_id
    where o.business_id = target and o.id = sale and p.prepared and 'kitchen' = any (b.features)) into made;

  perform set_config('app.settle', '1', true);
  update public.orders set status = 'paid', method = pay_method, tendered = total, cashier = taken_by,
    prep_status = case when not held then prep_status when made then 'new' else 'ready' end
  where business_id = target and id = sale and status = 'open';
  if not found then raise exception 'That order is already paid or cancelled'; end if;
  perform set_config('app.settle', '', true);
end;
$$;

-- Returns 'paid', or 'waiting' when a second person has to confirm.
drop function public.take_payment(uuid, text, text);
create function public.take_payment(target uuid, sale text, pay_method text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  mine public.member_role := private.my_role(target);
  claim public.payment_claims;
  me text;
begin
  if mine is null or mine not in ('owner', 'manager', 'cashier', 'waiter') then
    raise exception 'You cannot take payments';
  end if;
  if pay_method is null or pay_method not in ('cash', 'momo', 'card') then raise exception 'Choose how it was paid'; end if;
  perform 1 from public.orders o where o.business_id = target and o.id = sale and o.status = 'open' for update;
  if not found then raise exception 'That order is already paid or cancelled'; end if;
  select * into claim from public.payment_claims c where c.business_id = target and c.sale_id = sale;
  me := private.staff_name(target);

  -- Owners and managers need nobody else; neither does a cashier in a business without waiters.
  if mine in ('owner', 'manager') or (mine = 'cashier' and claim.sale_id is null and not exists (
      select 1 from public.memberships m where m.business_id = target and m.role = 'waiter')) then
    insert into public.payment_claims as c (business_id, sale_id, method, claimed_by, claimed_name, claimed_role, approved_by, approved_name, approved_at)
    values (target, sale, pay_method, (select auth.uid()), me, mine, (select auth.uid()), me, now())
    on conflict (business_id, sale_id) do update
      set method = excluded.method, approved_by = excluded.approved_by, approved_name = excluded.approved_name, approved_at = now();
    perform private.settle(target, sale, pay_method, coalesce(claim.claimed_name, me));
    return 'paid';
  end if;

  if claim.sale_id is not null then raise exception 'This payment is already waiting to be approved'; end if;
  insert into public.payment_claims (business_id, sale_id, method, claimed_by, claimed_name, claimed_role)
  values (target, sale, pay_method, (select auth.uid()), me, mine);
  return 'waiting';
end;
$$;

-- The second person: a cashier confirms a waiter's money, a waiter confirms a cashier's.
create function public.approve_payment(target uuid, sale text, ok boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  mine public.member_role := private.my_role(target);
  claim public.payment_claims;
begin
  if mine is null or mine not in ('owner', 'manager', 'cashier', 'waiter') then
    raise exception 'You cannot approve payments';
  end if;
  select * into claim from public.payment_claims c
  where c.business_id = target and c.sale_id = sale and c.approved_at is null for update;
  if claim.sale_id is null then raise exception 'There is no payment waiting for that order'; end if;
  if mine not in ('owner', 'manager') then
    if claim.claimed_by = (select auth.uid()) then raise exception 'Someone else has to approve your payment'; end if;
    if mine = claim.claimed_role then
      raise exception '%', case when mine = 'waiter' then 'A cashier has to approve this' else 'A waiter has to approve this' end;
    end if;
  end if;
  if not ok then
    delete from public.payment_claims c where c.business_id = target and c.sale_id = sale;
    return;
  end if;
  update public.payment_claims c set approved_by = (select auth.uid()), approved_name = private.staff_name(target), approved_at = now()
  where c.business_id = target and c.sale_id = sale;
  perform private.settle(target, sale, claim.method, claim.claimed_name);
end;
$$;

-- Accepting makes an unpaid order. The payment method is no longer taken here.
create or replace function private.accept_guest_order(target uuid, pay_method text, who text, by uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  g public.guest_orders;
  business public.businesses;
  pay_first boolean;
  seq integer;
  sale_id text := gen_random_uuid()::text;
  day_start timestamptz := date_trunc('day', now() at time zone 'Africa/Kigali') at time zone 'Africa/Kigali';
  made boolean;
  promised jsonb;
  short_item text;
begin
  select * into g from public.guest_orders where id = target for update;
  if g.id is null then raise exception 'You cannot handle that order'; end if;
  if g.status <> 'new' then raise exception 'Someone has already handled this order'; end if;

  select * into business from public.businesses where id = g.business_id;
  select coalesce((select s.pay_first from public.menu_settings s where s.business_id = g.business_id), false) into pay_first;

  select p.name into short_item from jsonb_array_elements(g.lines) l
  join public.products p on p.business_id = g.business_id and p.id = l ->> 'productId'
  where not p.available limit 1;
  if short_item is not null then raise exception '% is sold out. Reject the order and tell the customer.', short_item; end if;

  perform 1 from public.stock_items s
  where s.business_id = g.business_id
    and s.id in (select n.stock_id from private.stock_need(g.business_id, g.lines) n)
  order by s.id
  for update;

  -- Stock is only taken when paid, so today's unpaid orders still count against it.
  select coalesce(jsonb_agg(l.value), '[]'::jsonb) into promised
  from public.orders o cross join lateral jsonb_array_elements(o.lines) l
  where o.business_id = g.business_id and o.status = 'open' and o.created_at > now() - interval '24 hours'
    and not exists (select 1 from public.stock_movements m
                    where m.business_id = o.business_id and m.ref = o.id and m.reason = 'sale');

  select s.name into short_item
  from private.stock_need(g.business_id, g.lines || promised) n
  join public.stock_items s on s.business_id = g.business_id and s.id = n.stock_id
  where n.stock_id in (select w.stock_id from private.stock_need(g.business_id, g.lines) w)
    and coalesce((
      select sum(m.qty) from public.stock_movements m
      where m.business_id = g.business_id and m.stock_id = n.stock_id and m.location = 'shop'
    ), 0) < n.qty
  limit 1;
  if short_item is not null then
    raise exception 'Not enough stock for %.', short_item;
  end if;

  insert into private.qr_counters as c (business_id, seq) values (g.business_id, 1)
  on conflict (business_id) do update set seq = c.seq + 1 returning c.seq into seq;

  made := exists (select 1 from jsonb_array_elements(g.lines) l
    join public.products p on p.business_id = g.business_id and p.id = l ->> 'productId' where p.prepared);

  insert into public.orders (business_id, id, receipt_no, order_no, type, table_no, lines, total, tax, method, tendered,
    cashier, status, prep_status, created_at, note)
  values (g.business_id, sale_id, 'QR-' || lpad(seq::text, 6, '0'),
    501 + (select count(*) from public.orders o where o.business_id = g.business_id and o.receipt_no like 'QR-%' and o.created_at >= day_start),
    'dine-in', g.table_name, g.lines, g.total, round(g.total - g.total / 1.18),
    'cash', 0, who, 'open',
    case when pay_first then 'served' when made and 'kitchen' = any (business.features) then 'new' else 'ready' end,
    now(), nullif(g.note, ''));
  if pay_first then
    insert into private.held_sales values (g.business_id, sale_id);
  end if;

  update public.guest_orders set status = 'accepted', order_id = sale_id, decided_by = by, decided_at = now() where id = g.id;
end;
$$;

create or replace function public.guest_status(table_code text, ids uuid[])
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  t public.dining_tables := private.guest_table(table_code);
begin
  return jsonb_build_object(
    'orders', coalesce((select jsonb_agg(jsonb_build_object(
        'id', g.id, 'at', g.created_at, 'lines', g.lines, 'total', g.total, 'note', g.note,
        'state', case
          when g.status = 'new' then 'sent'
          when g.status = 'rejected' then 'rejected'
          when o.status = 'void' then 'cancelled'
          when h.sale_id is not null then 'received'
          when o.prep_status = 'new' then 'received'
          else coalesce(o.prep_status, 'received') end,
        'reason', g.reject_reason,
        'orderNo', o.order_no,
        'paid', coalesce(o.status = 'paid', false),
        'waiting', coalesce(o.status = 'open' and c.sale_id is not null and c.approved_at is null, false),
        'receiptNo', case when o.status = 'paid' then o.receipt_no end,
        'method', case when o.status = 'paid' then o.method end,
        'paidAt', case when o.status = 'paid' then c.approved_at end,
        'tracking', case when o.status = 'open' then (select x.tracking_id from private.pesapal_payments x
          where x.business_id = o.business_id and x.sale_id = o.id and x.created_at > now() - interval '30 minutes'
          order by x.created_at desc limit 1) end)
        order by g.created_at desc)
      from public.guest_orders g
      left join public.orders o on o.business_id = g.business_id and o.id = g.order_id
      left join public.payment_claims c on c.business_id = g.business_id and c.sale_id = g.order_id
      left join private.held_sales h on h.business_id = g.business_id and h.sale_id = g.order_id
      where g.table_id = t.id and g.id = any (ids[1:20])), '[]'::jsonb),
    'call', (select jsonb_build_object('kind', c.kind, 'status', c.status, 'by', c.accepted_by)
      from public.table_calls c
      where c.table_id = t.id and c.status <> 'done' and c.created_at > now() - interval '1 hour'
      order by c.created_at desc limit 1));
end;
$$;

-- What the app's server needs to start a Pesapal payment for this table's own order.
create function public.guest_bill(table_code text, request uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  t public.dining_tables := private.guest_table(table_code);
  found_bill jsonb;
begin
  select jsonb_build_object('sale', o.id, 'total', o.total, 'orderNo', o.order_no) into found_bill
  from public.guest_orders g
  join public.orders o on o.business_id = g.business_id and o.id = g.order_id
  where g.table_id = t.id and g.id = request and o.status = 'open';
  if found_bill is null then raise exception 'There is nothing to pay for that order.'; end if;
  return found_bill;
end;
$$;

create function private.check_secret(secret text)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from private.app_secrets s where s.name = 'pesapal'
      and s.hash = encode(sha256(convert_to(coalesce(secret, ''), 'UTF8')), 'hex')) then
    raise exception 'Not allowed';
  end if;
end;
$$;

create function public.pesapal_started(secret text, table_code text, request uuid, tracking text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  bill jsonb;
  t public.dining_tables;
begin
  perform private.check_secret(secret);
  bill := public.guest_bill(table_code, request);
  t := private.guest_table(table_code);
  insert into private.pesapal_payments (tracking_id, business_id, sale_id, amount)
  values (tracking, t.business_id, bill ->> 'sale', (bill ->> 'total')::integer)
  on conflict (tracking_id) do nothing;
end;
$$;

-- Called by the app's server only, after Pesapal itself says the payment completed.
create function public.pesapal_confirm(secret text, tracking text, paid_amount numeric, pay_method text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  x private.pesapal_payments;
  sale_status text;
begin
  perform private.check_secret(secret);
  select * into x from private.pesapal_payments p where p.tracking_id = tracking;
  if x.tracking_id is null then raise exception 'Unknown payment'; end if;
  if paid_amount is null or paid_amount < x.amount then raise exception 'The amount paid is too low'; end if;
  select o.status into sale_status from public.orders o where o.business_id = x.business_id and o.id = x.sale_id for update;
  if sale_status is distinct from 'open' then return coalesce(sale_status, 'gone'); end if;
  insert into public.payment_claims as c (business_id, sale_id, method, claimed_name, approved_name, approved_at)
  values (x.business_id, x.sale_id, case when pay_method = 'card' then 'card' else 'momo' end, 'Pesapal', 'Pesapal', now())
  on conflict (business_id, sale_id) do update
    set method = excluded.method, claimed_name = 'Pesapal', approved_by = null, approved_name = 'Pesapal', approved_at = now();
  perform private.settle(x.business_id, x.sale_id, case when pay_method = 'card' then 'card' else 'momo' end, 'Pesapal');
  return 'paid';
end;
$$;

revoke all on function private.take_stock_when_paid, private.settle, private.check_secret from public, anon, authenticated;
revoke all on function public.take_payment, public.approve_payment, public.guest_bill, public.pesapal_started, public.pesapal_confirm
  from public, anon, authenticated;
grant execute on function public.take_payment, public.approve_payment to authenticated;
grant execute on function public.guest_bill, public.pesapal_started, public.pesapal_confirm to anon, authenticated;
