-- Guest orders & menu:
--   1. guest_order rejects a cart that needs more of a stock item than is on
--      hand, counting every line together.
--   2. guest_menu stops sending each choice's internal stock recipe to guests.
--   3. private.accept_guest_order is (re)created: the live database has
--      public.decide_guest_order (from migration 20261222000100_stock_locations)
--      which calls private.accept_guest_order, but that function is missing
--      because migration 20261220001300_menu_auto_accept was never applied to
--      the live database. It is recreated here with corrected logic.
--   4. On accept, stock is re-checked under a per-stock-item lock so two
--      tables cannot both take the last shots, and stock is deducted once from
--      each selected choice's own recipe (Bottle = pack_size shots), falling
--      back to the product recipe when no chosen choice carries one.
--
-- Note: every reference to the per-call temp tables (_cart_need, _order_need)
-- uses EXECUTE, because PL/pgSQL validates static SQL at CREATE FUNCTION time
-- and those temp tables only exist inside a running call. Single-quoted strings
-- are used for EXECUTE (not $$) so they do not close the function's own $$ block.

-- ---- guest_menu: strip choice recipes from what guests receive ------------

create or replace function public.guest_menu(table_code text)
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
    -- No recipes, costs or stock: only what a menu shows. Choice recipes are
    -- stripped so guests cannot see which stock item a choice drains.
    'products', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', p.id, 'name', p.name, 'category', p.category, 'price', p.price,
          'image', p.image, 'popular', coalesce(p.popular, false), 'available', p.available,
          'options', coalesce((
            select jsonb_agg(
              (g.value - 'choices') || jsonb_build_object('choices', coalesce((
                select jsonb_agg(c.value - 'recipe' order by (c.value ->> 'name'))
                from jsonb_array_elements(coalesce(g.value -> 'choices', '[]'::jsonb)) c(value)
              ), '[]'::jsonb))
              order by (g.value ->> 'name')
            )
            from jsonb_array_elements(p.options) g(value)
          ), '[]'::jsonb)
        )
        order by p.sort nulls last, p.name
      )
      from public.products p where p.business_id = t.business_id), '[]'::jsonb));
end;
$$;

-- ---- guest_order: reject the whole cart when stock cannot cover it --------

create or replace function public.guest_order(table_code text, request uuid, cart jsonb, order_note text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare
  t public.dining_tables := private.guest_table(table_code);
  item jsonb;
  grp jsonb;
  chosen jsonb;
  sel jsonb;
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
  line_has_choice_recipe boolean;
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

  -- Temp table tallies the shots/units this whole cart needs from each stock
  -- item. DROP IF EXISTS makes the function idempotent if it ever runs twice
  -- in the same transaction/session; ON COMMIT DROP cleans it up afterwards.
  execute 'drop table if exists _cart_need';
  execute 'create temp table _cart_need (stock_id text primary key, qty numeric not null) on commit drop';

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
      select coalesce(jsonb_agg(jsonb_build_object('group', g.value ->> 'name', 'name', picked ->> (g.ord - 1))), '[]'::jsonb)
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

    price := p.price;
    full_total := 0;
    extra_total := 0;
    full_picked := false;
    matched_count := 0;
    selected_out := '[]'::jsonb;
    choices_out := '[]'::jsonb;
    line_has_choice_recipe := false;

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

          if chosen ? 'recipe' and jsonb_typeof(chosen -> 'recipe') = 'array' then
            line_has_choice_recipe := true;
          end if;
        end if;
      end loop;

      if coalesce((grp ->> 'required')::boolean, false) and used = 0 then
        raise exception 'Choose % for %.', grp ->> 'name', p.name;
      end if;
    end loop;

    -- Tally this line's stock need: chosen choice recipes (each x qty), or the
    -- product recipe when no chosen choice carries one. Summed into the cart
    -- total so two Jameson Bottles + three Jameson Shots count together.
    if line_has_choice_recipe then
      execute 'insert into _cart_need (stock_id, qty)
        select (r ->> ''stockId''), ((r ->> ''qty'')::numeric * $1)
        from jsonb_array_elements($2) sel
        join jsonb_array_elements($3) grp on grp.value ->> ''name'' = sel.value ->> ''group''
        cross join lateral jsonb_array_elements(coalesce(grp.value -> ''choices'', ''[]''::jsonb)) c(value)
        where c.value ->> ''name'' = sel.value ->> ''name''
          and c.value ? ''recipe''
        cross join lateral jsonb_array_elements(c.value -> ''recipe'') r'
      using amount, selected_in, p.options;
    else
      execute 'insert into _cart_need (stock_id, qty)
        select (r ->> ''stockId''), ((r ->> ''qty'')::numeric * $1)
        from jsonb_array_elements($2) r'
      using amount, p.recipe;
    end if;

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
  execute 'select s.name
    from _cart_need n
    join public.stock_items s on s.id = n.stock_id
    where coalesce((
      select sum(m.qty) from public.stock_movements m
      where m.business_id = $1 and m.stock_id = n.stock_id
        and m.location = ''shop''
    ), 0) < n.qty
    limit 1'
  using t.business_id into short_item;

  if short_item is not null then
    raise exception 'Not enough stock for %.', short_item;
  end if;

  insert into public.guest_orders (business_id, id, table_id, table_name, lines, total, note)
  values (t.business_id, request, t.id, t.name, built, sum_total, left(trim(coalesce(order_note, '')), 200));
end;
$$;

-- ---- private.accept_guest_order: (re)create with choice recipes ----------
--
-- The live database has public.decide_guest_order (migration
-- 20261222000100_stock_locations) which calls private.accept_guest_order, but
-- private.accept_guest_order is missing because migration
-- 20261220001300_menu_auto_accept was never applied to the live database.
-- Recreating it here fixes accepting guest orders. It now deducts each chosen
-- choice's own recipe and re-checks stock under a per-stock-item lock so two
-- tables cannot both take the last shots.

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

  -- Tallies stock this whole order needs, using each selected choice's own
  -- recipe (Jameson Bottle = 25 shots) and falling back to the product recipe
  -- when no chosen choice carries one. Stored once so the check and the
  -- deduction use identical figures.
  execute 'create temp table _order_need (stock_id text primary key, qty numeric not null) on commit drop';
  execute 'insert into _order_need (stock_id, qty)
    with lines as (
      select (value ->> ''productId'') as product_id,
             (value ->> ''qty'')::numeric as qty,
             value -> ''selected'' as selected,
             ord as pos
      from jsonb_array_elements($2) with ordinality as t(value, ord)
    ),
    line_flag as (
      select l.*,
             exists (
               select 1 from jsonb_array_elements(l.selected) sel
               join public.products p on p.business_id = $1 and p.id = l.product_id
               cross join lateral jsonb_array_elements(p.options) grp
               cross join lateral jsonb_array_elements(coalesce(grp.value -> ''choices'', ''[]''::jsonb)) ch
               where grp.value ->> ''name'' = sel.value ->> ''group''
                 and ch.value ->> ''name'' = sel.value ->> ''name''
                 and ch.value ? ''recipe''
             ) as has_recipe
      from lines l
      where l.selected is not null and jsonb_typeof(l.selected) = ''array'' and jsonb_array_length(l.selected) > 0
    ),
    all_lines as (
      select * from line_flag
      union all
      select l.product_id, l.qty, l.selected, l.pos, false
      from lines l
      where l.selected is null or jsonb_typeof(l.selected) <> ''array'' or jsonb_array_length(l.selected) = 0
    ),
    choice_needs as (
      select (r ->> ''stockId'') as stock_id,
             ((r ->> ''qty'')::numeric * al.qty) as need
      from all_lines al
      cross join lateral jsonb_array_elements(al.selected) sel
      join public.products p on p.business_id = $1 and p.id = al.product_id
      cross join lateral jsonb_array_elements(p.options) grp
      cross join lateral jsonb_array_elements(coalesce(grp.value -> ''choices'', ''[]''::jsonb)) ch
      cross join lateral jsonb_array_elements(ch.value -> ''recipe'') r
      where al.has_recipe
        and grp.value ->> ''name'' = sel.value ->> ''group''
        and ch.value ->> ''name'' = sel.value ->> ''name''
        and ch.value ? ''recipe''
    ),
    product_needs as (
      select (r ->> ''stockId'') as stock_id,
             ((r ->> ''qty'')::numeric * al.qty) as need
      from all_lines al
      join public.products p on p.business_id = $1 and p.id = al.product_id
      cross join lateral jsonb_array_elements(p.recipe) r
      where not al.has_recipe
    )
    select stock_id, sum(need)
    from (select stock_id, need from choice_needs
          union all
          select stock_id, need from product_needs) all_needs
    group by stock_id'
    using g.business_id, g.lines;

  -- Lock every stock item this order touches so two accepts cannot both take
  -- the last shots, then re-check that stock still covers the whole cart.
  execute 'select s.id from public.stock_items s
    where s.id = any(select stock_id from _order_need) for update';

  execute 'select s.name
    from _order_need n
    join public.stock_items s on s.id = n.stock_id
    where coalesce((
      select sum(m.qty) from public.stock_movements m
      where m.business_id = $1 and m.stock_id = n.stock_id
        and m.location = ''shop''
    ), 0) < n.qty
    limit 1'
  using g.business_id into short_item;

  if short_item is not null then
    raise exception 'Not enough stock for %.', short_item;
  end if;

  select p.name into short_item from jsonb_array_elements(g.lines) l
  join public.products p on p.business_id = g.business_id and p.id = l ->> 'productId'
  where not p.available limit 1;
  if short_item is not null then raise exception '% is sold out. Reject the order and tell the customer.', short_item; end if;

  insert into private.qr_counters (business_id, seq) values (g.business_id, 1)
  on conflict (business_id) do update set seq = c.seq + 1 returning c.seq into seq;

  made := exists (select 1 from jsonb_array_elements(g.lines) l
    join public.products p on p.business_id = g.business_id and p.id = l ->> 'productId' where p.prepared);

  insert into public.orders (business_id, id, receipt_no, order_no, type, table_no, lines, total, tax, method, tendered,
    cashier, status, prep_status, created_at, note)
  values (g.business_id, sale_id, 'QR-' || lpad(seq::text, 6, '0'),
    501 + (select count(*) from public.orders o where o.business_id = g.business_id and o.receipt_no like 'QR-%' and o.created_at >= day_start),
    'dine-in', g.table_name, g.lines, g.total, round(g.total - g.total / 1.18),
    case when settings.pay_first then pay_method else 'cash' end,
    case when settings.pay_first then g.total else 0 end,
    who,
    case when settings.pay_first then 'paid' else 'open' end,
    case when made and 'kitchen' = any (business.features) then 'new' else 'ready' end,
    now(), nullif(g.note, ''));

  -- Deduct stock once, from the per-choice recipes already tallied.
  execute 'insert into public.stock_movements (business_id, id, stock_id, qty, reason, ref, at, location)
    select g.business_id, gen_random_uuid()::text, n.stock_id, -n.qty, ''sale'', sale_id, now(), ''shop''
    from _order_need n';

  update public.guest_orders set status = 'accepted', order_id = sale_id, decided_by = by, decided_at = now() where id = g.id;
end;
$$;
