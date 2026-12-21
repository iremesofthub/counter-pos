-- Menu orders: a business may let them in without a person accepting each one.
-- Default is off: staff accept or reject, exactly as before.
-- Only when customers pay after eating: an order paid first needs a person to take the payment.

alter table public.menu_settings add column auto_accept boolean not null default false;

-- The accepting part of decide_guest_order, so staff and the automatic path make the sale the same way.
-- `who` is the name put on the sale; `by` is the staff member, null when the system accepted it.
create function private.accept_guest_order(target uuid, pay_method text, who text, by uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  g public.guest_orders;
  business public.businesses;
  settings public.menu_settings;
  seq integer;
  sale_id text := gen_random_uuid()::text;
  day_start timestamptz := date_trunc('day', now() at time zone 'Africa/Kigali') at time zone 'Africa/Kigali';
  made boolean;
  sold_out text;
begin
  select * into g from public.guest_orders where id = target for update;
  if g.id is null then raise exception 'You cannot handle that order'; end if;
  if g.status <> 'new' then raise exception 'Someone has already handled this order'; end if;

  select * into business from public.businesses where id = g.business_id;
  select * into settings from public.menu_settings where business_id = g.business_id;
  if coalesce(settings.pay_first, false) and (pay_method is null or pay_method not in ('cash', 'momo', 'card')) then
    raise exception 'Take the payment first and choose how it was paid';
  end if;

  select p.name into sold_out from jsonb_array_elements(g.lines) l
  join public.products p on p.business_id = g.business_id and p.id = l ->> 'productId'
  where not p.available limit 1;
  if sold_out is not null then raise exception '% is sold out. Reject the order and tell the customer.', sold_out; end if;

  -- Also makes two accepts in one business wait for each other, so numbers never repeat.
  insert into private.qr_counters as c (business_id, seq) values (g.business_id, 1)
  on conflict (business_id) do update set seq = c.seq + 1 returning c.seq into seq;

  made := exists (select 1 from jsonb_array_elements(g.lines) l
    join public.products p on p.business_id = g.business_id and p.id = l ->> 'productId' where p.prepared);

  insert into public.orders (business_id, id, receipt_no, order_no, type, table_no, lines, total, tax, method, tendered,
    cashier, status, prep_status, created_at, note)
  values (g.business_id, sale_id, 'QR-' || lpad(seq::text, 6, '0'),
    -- From 501 each day, apart from the numbers the tills give out on their own.
    501 + (select count(*) from public.orders o where o.business_id = g.business_id and o.receipt_no like 'QR-%' and o.created_at >= day_start),
    'dine-in', g.table_name, g.lines, g.total, round(g.total - g.total / 1.18),
    case when settings.pay_first then pay_method else 'cash' end,
    case when settings.pay_first then g.total else 0 end,
    who,
    case when settings.pay_first then 'paid' else 'open' end,
    case when made and 'kitchen' = any (business.features) then 'new' else 'ready' end,
    now(), nullif(g.note, ''));

  insert into public.stock_movements (business_id, id, stock_id, qty, reason, ref, at)
  select g.business_id, gen_random_uuid()::text, r ->> 'stockId', -sum((r ->> 'qty')::numeric * (l ->> 'qty')::numeric), 'sale', sale_id, now()
  from jsonb_array_elements(g.lines) l
  join public.products p on p.business_id = g.business_id and p.id = l ->> 'productId'
  cross join lateral jsonb_array_elements(p.recipe) r
  group by r ->> 'stockId';

  update public.guest_orders set status = 'accepted', order_id = sale_id, decided_by = by, decided_at = now() where id = g.id;
end;
$$;

-- Same checks and same behaviour as before; the accepting part moved into the function above.
create or replace function public.decide_guest_order(target uuid, accept boolean, reason text default '', pay_method text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  g public.guest_orders;
begin
  select * into g from public.guest_orders where id = target for update;
  if g.id is null or not private.has_role(g.business_id, array['owner', 'manager', 'cashier', 'waiter']::public.member_role[]) then
    raise exception 'You cannot handle that order';
  end if;
  if g.status <> 'new' then raise exception 'Someone has already handled this order'; end if;

  if not accept then
    if length(trim(coalesce(reason, ''))) = 0 then raise exception 'Say why, so the customer knows'; end if;
    update public.guest_orders set status = 'rejected', reject_reason = left(trim(reason), 120),
      decided_by = (select auth.uid()), decided_at = now() where id = g.id;
    return;
  end if;

  perform private.accept_guest_order(g.id, pay_method, private.staff_name(g.business_id), (select auth.uid()));
end;
$$;

-- When a customer's order arrives, accept it at once if the business chose that.
-- If anything goes wrong the order simply stays "new" for the staff, and the customer's order is not lost.
create function private.auto_accept_guest_order()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.menu_settings s where s.business_id = new.business_id and s.auto_accept and not s.pay_first) then
    begin
      perform private.accept_guest_order(new.id, null, 'QR menu (automatic)', null);
    exception when others then
      null;
    end;
  end if;
  return null;
end;
$$;
create trigger auto_accept after insert on public.guest_orders
  for each row execute function private.auto_accept_guest_order();

revoke all on function private.accept_guest_order, private.auto_accept_guest_order from public, anon, authenticated;
revoke all on function public.decide_guest_order from public, anon, authenticated;
grant execute on function public.decide_guest_order to authenticated;
