-- Menu options can now carry their own full price and a group may take several choices
-- ("Enable all"). The guest picks are validated against the menu here, never trusted
-- from the phone. New clients send `selected: [{group, name}]`; older clients that
-- send only `choices` (one name per group, in group order) keep working.

create or replace function public.guest_order(table_code text, request uuid, cart jsonb, order_note text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare
  t public.dining_tables := private.guest_table(table_code);
  item jsonb;
  grp jsonb;
  chosen jsonb;
  s jsonb;
  p public.products;
  options jsonb;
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
  used integer;
  group_count integer;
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
    if jsonb_typeof(item) <> 'object'
      or coalesce(item ->> 'qty', '') !~ '^[0-9]{1,2}$'
      or (item ->> 'qty')::integer not between 1 and 20 then
      raise exception 'A quantity must be between 1 and 20.';
    end if;
    amount := (item ->> 'qty')::integer;
    select * into p from public.products where business_id = t.business_id and id = item ->> 'productId';
    if p.id is null then raise exception 'The menu has changed. Reload the page.'; end if;
    if not p.available then raise exception '% is sold out.', p.name; end if;

    options := coalesce(p.options, '[]'::jsonb);
    if jsonb_typeof(options) <> 'array' then options := '[]'::jsonb; end if;
    group_count := jsonb_array_length(options);

    picked := coalesce(item -> 'choices', '[]'::jsonb);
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
      from jsonb_array_elements(options) with ordinality as g(value, ord)
      where g.ord <= jsonb_array_length(picked);
    else
      if jsonb_typeof(selected_in) <> 'array' then raise exception 'The menu has changed. Reload the page.'; end if;
      for s in select * from jsonb_array_elements(selected_in) loop
        if jsonb_typeof(s) <> 'object'
          or jsonb_typeof(s -> 'group') <> 'string'
          or jsonb_typeof(s -> 'name') <> 'string' then
          raise exception 'The menu has changed. Reload the page.';
        end if;
      end loop;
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

    for grp in select value from jsonb_array_elements(options) loop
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

  insert into public.guest_orders (business_id, id, table_id, table_name, lines, total, note)
  values (t.business_id, request, t.id, t.name, built, sum_total, left(trim(coalesce(order_note, '')), 200));
end;
$$;
