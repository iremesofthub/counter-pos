-- Customers could not send orders from the QR menu ("Something went wrong").
--   1. guest_order used `jsonb ->> bigint`, which does not exist, so every cart
--      sent without `selected` (any item with no options) failed.
--   2. A choice with its own stock recipe hit a syntax error.
--   3. Two lines needing the same stock item broke a primary key.
--   4. accept_guest_order used an undeclared alias and plpgsql variables inside
--      EXECUTE, so no order could be accepted.
-- Both functions now share one plain SQL tally, with no temp tables.

-- What these order lines take from each stock item. A line whose chosen choices
-- carry their own recipe uses those; otherwise the product's recipe.
create or replace function private.stock_need(target uuid, lines jsonb)
returns table (stock_id text, qty numeric)
language sql stable security definer set search_path = '' as $$
  with line as (
    select l.ord, (l.value ->> 'qty')::numeric as amount, p.recipe,
      (select jsonb_agg(c.value -> 'recipe')
       from jsonb_array_elements(coalesce(l.value -> 'selected', '[]'::jsonb)) s
       join jsonb_array_elements(p.options) g on g.value ->> 'name' = s.value ->> 'group'
       cross join lateral jsonb_array_elements(coalesce(g.value -> 'choices', '[]'::jsonb)) c
       where c.value ->> 'name' = s.value ->> 'name'
         and jsonb_typeof(c.value -> 'recipe') = 'array') as own
    from jsonb_array_elements(lines) with ordinality as l(value, ord)
    join public.products p on p.business_id = target and p.id = l.value ->> 'productId'
  ),
  part as (
    select r.value ->> 'stockId' as stock_id, (r.value ->> 'qty')::numeric * line.amount as qty
    from line
    cross join lateral jsonb_array_elements(line.own) o
    cross join lateral jsonb_array_elements(o.value) r
    union all
    select r.value ->> 'stockId', (r.value ->> 'qty')::numeric * line.amount
    from line
    cross join lateral jsonb_array_elements(coalesce(line.recipe, '[]'::jsonb)) r
    where line.own is null
  )
  select part.stock_id, sum(part.qty) from part group by part.stock_id;
$$;
revoke all on function private.stock_need from public, anon, authenticated;

create or replace function public.guest_order(table_code text, request uuid, cart jsonb, order_note text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare
  t public.dining_tables := private.guest_table(table_code);
  item jsonb;
  grp jsonb;
  chosen jsonb;
  p public.products;
  amount integer;
  price integer;
  full_total integer;
  extra_total integer;
  full_picked boolean;
  full_group boolean;
  price_charge integer;
  picked jsonb;
  selected_in jsonb;
  selected_out jsonb;
  choices_out jsonb;
  built_line jsonb;
  matched_count integer;
  group_count integer;
  used integer;
  short_item text;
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

  for item in select value from jsonb_array_elements(cart) loop
    if coalesce(item ->> 'qty', '') !~ '^[0-9]{1,2}$' or (item ->> 'qty')::integer not between 1 and 20 then
      raise exception 'A quantity must be between 1 and 20.';
    end if;
    amount := (item ->> 'qty')::integer;
    select * into p from public.products where business_id = t.business_id and id = item ->> 'productId';
    if p.id is null then raise exception 'The menu has changed. Reload the page.'; end if;
    if not p.available then raise exception '% is sold out.', p.name; end if;

    if p.options is null or jsonb_typeof(p.options) <> 'array' then
      p.options := '[]'::jsonb;
    end if;
    group_count := jsonb_array_length(p.options);

    picked := coalesce(item -> 'choices', '[]');
    if jsonb_typeof(picked) <> 'array' then raise exception 'The menu has changed. Reload the page.'; end if;
    selected_in := item -> 'selected';
    if selected_in is not null and jsonb_typeof(selected_in) = 'null' then selected_in := null; end if;

    if selected_in is null then
      -- Older clients sent one choice per group, in group order.
      if jsonb_array_length(picked) > group_count then
        raise exception 'The menu has changed. Reload the page.';
      end if;
      select coalesce(jsonb_agg(jsonb_build_object('group', g.value ->> 'name', 'name', picked ->> (g.ord - 1)::integer)), '[]'::jsonb)
      into selected_in
      from jsonb_array_elements(p.options) with ordinality as g(value, ord)
      where g.ord <= jsonb_array_length(picked);
    else
      if jsonb_typeof(selected_in) <> 'array' then raise exception 'The menu has changed. Reload the page.'; end if;
      if exists (
        select 1 from jsonb_array_elements(selected_in) s
        where jsonb_typeof(s.value) <> 'object'
           or jsonb_typeof(s.value -> 'group') <> 'string'
           or jsonb_typeof(s.value -> 'name') <> 'string'
      ) then
        raise exception 'The menu has changed. Reload the page.';
      end if;
      if exists (
        select 1 from jsonb_array_elements(selected_in) x
        group by x ->> 'group', x ->> 'name'
        having count(*) > 1
      ) then
        raise exception 'The menu has changed. Reload the page.';
      end if;
    end if;

    full_total := 0;
    extra_total := 0;
    full_picked := false;
    matched_count := 0;
    selected_out := '[]'::jsonb;
    choices_out := '[]'::jsonb;

    for grp in select value from jsonb_array_elements(p.options) loop
      full_group := (grp ->> 'pricing' = 'full')
        or (coalesce(grp ->> 'pricing', '') not in ('full', 'extra')
          and group_count = 1
          and coalesce((grp ->> 'required')::boolean, false));
      used := 0;

      for chosen in select value from jsonb_array_elements(coalesce(grp -> 'choices', '[]'::jsonb)) loop
        if exists (
          select 1 from jsonb_array_elements(selected_in) x
          where x ->> 'group' = grp ->> 'name' and x ->> 'name' = chosen ->> 'name'
        ) then
          used := used + 1;
          matched_count := matched_count + 1;
          if full_group then
            price_charge := coalesce((chosen ->> 'amount')::integer,
              p.price + coalesce((chosen ->> 'price')::integer, 0));
            full_total := full_total + price_charge;
            full_picked := true;
          else
            price_charge := coalesce((chosen ->> 'price')::integer, 0);
            extra_total := extra_total + price_charge;
          end if;
          choices_out := choices_out || jsonb_build_array(chosen ->> 'name');
          selected_out := selected_out || jsonb_build_array(jsonb_build_object(
            'group', grp ->> 'name', 'name', chosen ->> 'name', 'amount', price_charge));
        end if;
      end loop;

      if coalesce((grp ->> 'required')::boolean, false) and used = 0 then
        raise exception 'Choose % for %.', grp ->> 'name', p.name;
      end if;
    end loop;

    if matched_count <> jsonb_array_length(selected_in) then
      raise exception 'The menu has changed. Reload the page.';
    end if;
    if full_picked then
      price := full_total + extra_total;
    else
      price := p.price + extra_total;
    end if;

    sum_total := sum_total + price::bigint * amount;
    built_line := jsonb_build_object(
      'productId', p.id, 'name', p.name, 'unitPrice', price, 'qty', amount, 'choices', choices_out);
    if jsonb_array_length(selected_out) > 0 then
      built_line := built_line || jsonb_build_object('selected', selected_out);
    end if;
    built := built || jsonb_build_array(built_line);
  end loop;

  -- Reject the whole cart when any stock item cannot cover total demand.
  select s.name into short_item
  from private.stock_need(t.business_id, built) n
  join public.stock_items s on s.business_id = t.business_id and s.id = n.stock_id
  where coalesce((
    select sum(m.qty) from public.stock_movements m
    where m.business_id = t.business_id and m.stock_id = n.stock_id and m.location = 'shop'
  ), 0) < n.qty
  limit 1;
  if short_item is not null then
    raise exception 'Not enough stock for %.', short_item;
  end if;

  insert into public.guest_orders (business_id, id, table_id, table_name, lines, total, note)
  values (t.business_id, request, t.id, t.name, built, sum_total, left(trim(coalesce(order_note, '')), 200));
end;
$$;

create or replace function private.accept_guest_order(target uuid, pay_method text, who text, by uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  g public.guest_orders;
  business public.businesses;
  settings public.menu_settings;
  seq integer;
  sale_id text := gen_random_uuid()::text;
  day_start timestamptz := date_trunc('day', now() at time zone 'Africa/Kigali') at time zone 'Africa/Kigali';
  made boolean;
  short_item text;
begin
  select * into g from public.guest_orders where id = target for update;
  if g.id is null then raise exception 'You cannot handle that order'; end if;
  if g.status <> 'new' then raise exception 'Someone has already handled this order'; end if;

  select * into business from public.businesses where id = g.business_id;
  select * into settings from public.menu_settings where business_id = g.business_id;
  if coalesce(settings.pay_first, false) and (pay_method is null or pay_method not in ('cash', 'momo', 'card')) then
    raise exception 'Take the payment first and choose how it was paid';
  end if;

  select p.name into short_item from jsonb_array_elements(g.lines) l
  join public.products p on p.business_id = g.business_id and p.id = l ->> 'productId'
  where not p.available limit 1;
  if short_item is not null then raise exception '% is sold out. Reject the order and tell the customer.', short_item; end if;

  -- Lock every stock item this order touches so two accepts cannot both take
  -- the last shots, then check that stock still covers the whole order.
  perform 1 from public.stock_items s
  where s.business_id = g.business_id
    and s.id in (select n.stock_id from private.stock_need(g.business_id, g.lines) n)
  order by s.id
  for update;

  select s.name into short_item
  from private.stock_need(g.business_id, g.lines) n
  join public.stock_items s on s.business_id = g.business_id and s.id = n.stock_id
  where coalesce((
    select sum(m.qty) from public.stock_movements m
    where m.business_id = g.business_id and m.stock_id = n.stock_id and m.location = 'shop'
  ), 0) < n.qty
  limit 1;
  if short_item is not null then
    raise exception 'Not enough stock for %.', short_item;
  end if;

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

  insert into public.stock_movements (business_id, id, stock_id, qty, reason, ref, at, location)
  select g.business_id, gen_random_uuid()::text, n.stock_id, -n.qty, 'sale', sale_id, now(), 'shop'
  from private.stock_need(g.business_id, g.lines) n;

  update public.guest_orders set status = 'accepted', order_id = sale_id, decided_by = by, decided_at = now() where id = g.id;
end;
$$;
