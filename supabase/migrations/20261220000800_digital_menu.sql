-- Digital menu: tables with QR codes, orders and calls from a customer's phone, and the waiter.
-- Customers are signed out and get no table access at all, only the guest_* functions,
-- which take the secret code printed in the table's QR code.

-- The new feature ----------------------------------------------------------

alter table public.businesses drop constraint businesses_features_check,
  add constraint businesses_features_check
    check (features <@ array['recipes', 'kitchen', 'reception', 'tables', 'digital_menu']),
  add constraint digital_menu_needs_tables check (not ('digital_menu' = any (features)) or 'tables' = any (features));
alter table public.plans drop constraint plans_features_check,
  add constraint plans_features_check
    check (features <@ array['recipes', 'kitchen', 'reception', 'tables', 'digital_menu']);
update public.plans set features = features || '{digital_menu}' where not is_free and 'tables' = any (features);

-- The waiter role ----------------------------------------------------------

create or replace function private.is_member(target uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.has_role(target, array['owner', 'manager', 'cashier', 'kitchen', 'waiter']::public.member_role[]);
$$;

create or replace function private.manages(mine public.member_role, theirs public.member_role)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce((mine = 'owner' and theirs <> 'owner') or (mine = 'manager' and theirs in ('cashier', 'kitchen', 'waiter')), false);
$$;

create or replace function public.staff_list(target uuid)
returns table (user_id uuid, name text, role public.member_role, email text, pin_hash text)
language plpgsql stable security definer set search_path = '' as $$
declare
  mine public.member_role := private.my_role(target);
begin
  if mine is null then
    raise exception 'Not your business';
  end if;
  return query
  select m.user_id, coalesce(m.display_name, split_part(u.email, '@', 1)), m.role,
    case when mine in ('owner', 'manager') then u.email::text end,
    case when m.user_id = (select auth.uid()) or mine = 'owner'
      or (mine = 'manager' and m.role <> 'owner')
      or (mine = 'cashier' and m.role in ('cashier', 'kitchen', 'waiter'))
      or (mine in ('kitchen', 'waiter') and m.role = mine) then m.pin_hash end
  from public.memberships m join auth.users u on u.id = m.user_id
  where m.business_id = target
  order by m.role, m.created_at;
end;
$$;

-- A table order may be sent to the kitchen before it is paid ("open") --------

alter table public.orders drop constraint orders_status_check,
  add constraint orders_status_check check (status in ('open', 'paid', 'void'));

create or replace function private.guard_order_update()
returns trigger language plpgsql set search_path = '' as $$
declare
  free text[] := array['status', 'prep_status', 'print_count', 'synced_at'];
begin
  -- Taking the payment of an open order also records how, and by whom.
  if old.status = 'open' and new.status = 'paid' then
    free := free || array['method', 'tendered', 'cashier'];
  end if;
  if (to_jsonb(new) - free) is distinct from (to_jsonb(old) - free) then
    raise exception 'A recorded sale cannot be edited';
  end if;
  if new.status is distinct from old.status then
    if old.status = 'void' then raise exception 'A void cannot be undone'; end if;
    if old.status = 'open' and new.status = 'paid' then
      if not private.has_role(old.business_id, array['owner', 'manager', 'cashier', 'waiter']::public.member_role[]) then
        raise exception 'You cannot take payments';
      end if;
    elsif new.status <> 'void' or not private.has_role(old.business_id, array['owner', 'manager']::public.member_role[]) then
      raise exception 'Only an owner or manager can void a sale';
    end if;
  end if;
  new.synced_at := now();
  return new;
end;
$$;

-- Tables, menu settings, orders and calls -----------------------------------

create table public.dining_tables (
  business_id uuid not null references public.businesses on delete cascade,
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 20),
  -- 122 random bits: what the QR code carries.
  code text not null unique default replace(gen_random_uuid()::text, '-', ''),
  branch_id uuid references public.branches,
  created_at timestamptz not null default now(),
  unique (business_id, name)
);
create trigger default_branch before insert or update of branch_id on public.dining_tables
  for each row execute function private.default_branch();

create table public.menu_settings (
  business_id uuid primary key references public.businesses on delete cascade,
  enabled boolean not null default true,
  pay_first boolean not null default false,
  name text not null default '' check (length(name) <= 60),
  logo text not null default '' check (length(logo) <= 300000),
  wifi_name text not null default '' check (length(wifi_name) <= 60),
  wifi_password text not null default '' check (length(wifi_password) <= 60),
  -- Where customers' phones reach this app; printed inside the QR codes.
  public_url text not null default '' check (public_url = '' or public_url ~ '^https?://[^/?#[:space:]]+$'),
  updated_at timestamptz not null default now()
);
-- Numbering of QR receipts, out of the reach of the settings form.
create table private.qr_counters (
  business_id uuid primary key references public.businesses on delete cascade,
  seq integer not null default 0
);

create table public.guest_orders (
  business_id uuid not null references public.businesses on delete cascade,
  -- Chosen by the customer's phone, so a retry never orders twice.
  id uuid primary key,
  table_id uuid references public.dining_tables on delete set null,
  table_name text not null,
  lines jsonb not null,
  total integer not null check (total >= 0),
  note text not null default '',
  status text not null default 'new' check (status in ('new', 'accepted', 'rejected')),
  reject_reason text not null default '',
  -- The sale made when the order was accepted.
  order_id text,
  decided_by uuid,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.guest_orders (business_id, status, created_at);
create index on public.guest_orders (table_id, created_at);

create table public.table_calls (
  business_id uuid not null references public.businesses on delete cascade,
  id uuid primary key default gen_random_uuid(),
  table_id uuid not null references public.dining_tables on delete cascade,
  table_name text not null,
  kind text not null check (kind in ('waiter', 'water', 'bill', 'help')),
  status text not null default 'new' check (status in ('new', 'accepted', 'done')),
  accepted_by text,
  created_at timestamptz not null default now()
);
create index on public.table_calls (business_id, status);
create index on public.table_calls (table_id, created_at);

alter table public.dining_tables enable row level security;
alter table public.menu_settings enable row level security;
alter table public.guest_orders enable row level security;
alter table public.table_calls enable row level security;
alter table private.qr_counters enable row level security;
revoke all on public.dining_tables, public.menu_settings, public.guest_orders, public.table_calls from anon, authenticated;
revoke all on private.qr_counters from public, anon, authenticated;

grant select, delete on public.dining_tables to authenticated;
grant insert (business_id, name), update (name) on public.dining_tables to authenticated;
grant select, insert, update on public.menu_settings to authenticated;
-- Orders and calls are written only by the functions below.
grant select on public.guest_orders, public.table_calls to authenticated;

create policy "members read" on public.dining_tables for select to authenticated using (private.is_member(business_id));
create policy "managers add" on public.dining_tables for insert to authenticated with check (private.has_role(business_id, '{owner,manager}'));
create policy "managers edit" on public.dining_tables for update to authenticated
  using (private.has_role(business_id, '{owner,manager}')) with check (private.has_role(business_id, '{owner,manager}'));
create policy "managers remove" on public.dining_tables for delete to authenticated using (private.has_role(business_id, '{owner,manager}'));

create policy "members read" on public.menu_settings for select to authenticated using (private.is_member(business_id));
create policy "managers add" on public.menu_settings for insert to authenticated with check (private.has_role(business_id, '{owner,manager}'));
create policy "managers edit" on public.menu_settings for update to authenticated
  using (private.has_role(business_id, '{owner,manager}')) with check (private.has_role(business_id, '{owner,manager}'));

create policy "members read" on public.guest_orders for select to authenticated using (private.is_member(business_id));
create policy "members read" on public.table_calls for select to authenticated using (private.is_member(business_id));

-- Replaces a table's code, so an old printed QR stops working.
create function public.renew_table_code(target uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  fresh text := replace(gen_random_uuid()::text, '-', '');
begin
  update public.dining_tables t set code = fresh
  where t.id = target and private.has_role(t.business_id, '{owner,manager}');
  if not found then raise exception 'You cannot change that table'; end if;
  return fresh;
end;
$$;

-- What a signed-out customer can do -----------------------------------------

-- On, chosen by the owner, and included in what the business pays for.
create function private.menu_open(target uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select 'digital_menu' = any (b.features)
      and (b.full_access or array['tables', 'digital_menu'] <@ coalesce(
        (select p.features from public.plans p where p.id = b.plan_id and b.paid_until >= current_date),
        (select p.features from public.plans p where p.is_free)))
      and coalesce((select s.enabled from public.menu_settings s where s.business_id = b.id), true)
    from public.businesses b where b.id = target), false);
$$;

create function private.guest_table(table_code text)
returns public.dining_tables language plpgsql stable security definer set search_path = '' as $$
declare
  t public.dining_tables;
begin
  select * into t from public.dining_tables d where d.code = table_code;
  if t.id is null then raise exception 'This QR code is no longer valid. Ask a waiter for help.'; end if;
  if not private.menu_open(t.business_id) then raise exception 'The digital menu is not available right now. Please order with a waiter.'; end if;
  return t;
end;
$$;

create function public.guest_menu(table_code text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  t public.dining_tables := private.guest_table(table_code);
  s public.menu_settings;
begin
  select * into s from public.menu_settings where business_id = t.business_id;
  return jsonb_build_object(
    'business', coalesce(nullif(s.name, ''), (select name from public.businesses where id = t.business_id)),
    'branch', coalesce((select name from public.branches where business_id = t.business_id order by updated_at, id limit 1), ''),
    'logo', coalesce(s.logo, ''),
    'table', t.name,
    'payFirst', coalesce(s.pay_first, false),
    'wifiName', coalesce(s.wifi_name, ''),
    'wifiPassword', coalesce(s.wifi_password, ''),
    -- No recipes, costs or stock: only what a menu shows.
    'products', coalesce((select jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', p.name, 'category', p.category, 'price', p.price, 'options', p.options,
        'image', p.image, 'popular', coalesce(p.popular, false), 'available', p.available)
        order by p.sort nulls last, p.name)
      from public.products p where p.business_id = t.business_id), '[]'::jsonb));
end;
$$;

-- `cart` is [{productId, qty, choices: [names, in the order of the product's option groups]}].
-- Names and prices come from the menu here, never from the phone.
create function public.guest_order(table_code text, request uuid, cart jsonb, order_note text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare
  t public.dining_tables := private.guest_table(table_code);
  item jsonb;
  grp jsonb;
  choice jsonb;
  p public.products;
  amount integer;
  price integer;
  picked jsonb;
  used integer;
  built jsonb := '[]';
  sum_total bigint := 0;
begin
  -- One order at a time per table, so the limits cannot be raced.
  perform pg_advisory_xact_lock(hashtextextended(t.id::text, 0));
  if exists (select 1 from public.guest_orders g where g.id = request and g.table_id = t.id) then return; end if;

  if (select count(*) from public.guest_orders g where g.table_id = t.id and g.status = 'new') >= 3 then
    raise exception 'Your earlier orders are still waiting. Please call a waiter.';
  end if;
  if exists (select 1 from public.guest_orders g where g.table_id = t.id and g.created_at > now() - interval '20 seconds') then
    raise exception 'Please wait a few seconds before ordering again.';
  end if;
  if (select count(*) from public.guest_orders g where g.table_id = t.id and g.created_at > now() - interval '1 hour') >= 20 then
    raise exception 'Too many orders from this table. Please call a waiter.';
  end if;
  if jsonb_typeof(cart) is distinct from 'array' or jsonb_array_length(cart) not between 1 and 30 then
    raise exception 'Choose between 1 and 30 items.';
  end if;

  for item in select * from jsonb_array_elements(cart) loop
    if coalesce(item ->> 'qty', '') !~ '^[0-9]{1,2}$' or (item ->> 'qty')::integer not between 1 and 20 then
      raise exception 'A quantity must be between 1 and 20.';
    end if;
    amount := (item ->> 'qty')::integer;
    select * into p from public.products where business_id = t.business_id and id = item ->> 'productId';
    if p.id is null then raise exception 'The menu has changed. Reload the page.'; end if;
    if not p.available then raise exception '% is sold out.', p.name; end if;

    picked := coalesce(item -> 'choices', '[]');
    if jsonb_typeof(picked) <> 'array' then raise exception 'The menu has changed. Reload the page.'; end if;
    used := 0;
    price := p.price;
    for grp in select * from jsonb_array_elements(p.options) loop
      select c into choice from jsonb_array_elements(grp -> 'choices') c where c ->> 'name' = picked ->> used limit 1;
      if choice is not null then
        price := price + (choice ->> 'price')::integer;
        used := used + 1;
      elsif (grp ->> 'required')::boolean then
        raise exception 'Choose % for %.', grp ->> 'name', p.name;
      end if;
    end loop;
    if used <> jsonb_array_length(picked) then raise exception 'The menu has changed. Reload the page.'; end if;

    sum_total := sum_total + price::bigint * amount;
    built := built || jsonb_build_object('productId', p.id, 'name', p.name, 'unitPrice', price, 'qty', amount, 'choices', picked);
  end loop;

  insert into public.guest_orders (business_id, id, table_id, table_name, lines, total, note)
  values (t.business_id, request, t.id, t.name, built, sum_total, left(trim(coalesce(order_note, '')), 200));
end;
$$;

-- Progress of the orders this phone holds the ids of, and the table's latest call.
create function public.guest_status(table_code text, ids uuid[])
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
          when o.prep_status = 'new' then 'received'
          else coalesce(o.prep_status, 'received') end,
        'reason', g.reject_reason,
        'orderNo', o.order_no,
        'paid', coalesce(o.status = 'paid', false))
        order by g.created_at desc)
      from public.guest_orders g
      left join public.orders o on o.business_id = g.business_id and o.id = g.order_id
      where g.table_id = t.id and g.id = any (ids[1:20])), '[]'::jsonb),
    'call', (select jsonb_build_object('kind', c.kind, 'status', c.status, 'by', c.accepted_by)
      from public.table_calls c
      where c.table_id = t.id and c.status <> 'done' and c.created_at > now() - interval '1 hour'
      order by c.created_at desc limit 1));
end;
$$;

create function public.guest_call(table_code text, call_kind text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  t public.dining_tables := private.guest_table(table_code);
begin
  perform pg_advisory_xact_lock(hashtextextended(t.id::text, 1));
  if exists (select 1 from public.table_calls c where c.table_id = t.id and c.created_at > now() - interval '2 minutes' and c.status <> 'done') then
    raise exception 'A waiter has already been called. Please wait a moment.';
  end if;
  insert into public.table_calls (business_id, table_id, table_name, kind) values (t.business_id, t.id, t.name, call_kind);
end;
$$;

-- What staff do with them ---------------------------------------------------

create function private.staff_name(target uuid)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce(m.display_name, split_part(u.email, '@', 1))
  from public.memberships m join auth.users u on u.id = m.user_id
  where m.business_id = target and m.user_id = (select auth.uid());
$$;

-- Accepting makes the sale and takes the stock; rejecting does neither.
create function public.decide_guest_order(target uuid, accept boolean, reason text default '', pay_method text default null)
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
    private.staff_name(g.business_id),
    case when settings.pay_first then 'paid' else 'open' end,
    case when made and 'kitchen' = any (business.features) then 'new' else 'ready' end,
    now(), nullif(g.note, ''));

  insert into public.stock_movements (business_id, id, stock_id, qty, reason, ref, at)
  select g.business_id, gen_random_uuid()::text, r ->> 'stockId', -sum((r ->> 'qty')::numeric * (l ->> 'qty')::numeric), 'sale', sale_id, now()
  from jsonb_array_elements(g.lines) l
  join public.products p on p.business_id = g.business_id and p.id = l ->> 'productId'
  cross join lateral jsonb_array_elements(p.recipe) r
  group by r ->> 'stockId';

  update public.guest_orders set status = 'accepted', order_id = sale_id,
    decided_by = (select auth.uid()), decided_at = now() where id = g.id;
end;
$$;

create function public.take_payment(target uuid, sale text, pay_method text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_role(target, array['owner', 'manager', 'cashier', 'waiter']::public.member_role[]) then
    raise exception 'You cannot take payments';
  end if;
  if pay_method is null or pay_method not in ('cash', 'momo', 'card') then raise exception 'Choose how it was paid'; end if;
  update public.orders set status = 'paid', method = pay_method, tendered = total, cashier = private.staff_name(target)
  where business_id = target and id = sale and status = 'open';
  if not found then raise exception 'That order is already paid or cancelled'; end if;
end;
$$;

create function public.answer_call(target uuid, new_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  c public.table_calls;
begin
  select * into c from public.table_calls where id = target for update;
  if c.id is null or not private.has_role(c.business_id, array['owner', 'manager', 'cashier', 'waiter']::public.member_role[]) then
    raise exception 'You cannot answer that call';
  end if;
  if new_status not in ('accepted', 'done') then raise exception 'Unknown answer'; end if;
  update public.table_calls set status = new_status, accepted_by = coalesce(accepted_by, private.staff_name(c.business_id))
  where id = c.id;
end;
$$;

revoke all on function private.menu_open, private.guest_table, private.staff_name from public, anon, authenticated;
revoke all on function public.renew_table_code, public.guest_menu, public.guest_order, public.guest_status, public.guest_call,
  public.decide_guest_order, public.take_payment, public.answer_call from public, anon, authenticated;
grant execute on function public.guest_menu, public.guest_order, public.guest_status, public.guest_call to anon, authenticated;
grant execute on function public.renew_table_code, public.decide_guest_order, public.take_payment, public.answer_call to authenticated;
