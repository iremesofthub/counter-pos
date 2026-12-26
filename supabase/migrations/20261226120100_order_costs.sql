-- Menu (QR) orders and table payments record what the stock cost.

-- Saves each menu order line's recipe and cost, as the till does for its own sales.
create function private.cost_menu_order()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  select coalesce(jsonb_agg(
    case when n.ingredients is null then l.value
      else l.value || jsonb_build_object('ingredients', n.ingredients)
        || case when n.costed then jsonb_build_object('unitCost', n.cost) else '{}'::jsonb end
    end order by l.ord), '[]'::jsonb)
  into new.lines
  from jsonb_array_elements(new.lines) with ordinality l(value, ord)
  cross join lateral (
    select jsonb_agg(jsonb_build_object('stockId', s.stock_id, 'qty', s.qty)) as ingredients,
      bool_and(coalesce(i.cost, 0) > 0) as costed,
      round(sum(s.qty * i.cost), 3) as cost
    from private.stock_need(new.business_id, jsonb_build_array(l.value || '{"qty": 1}'::jsonb)) s
    left join public.stock_items i on i.business_id = new.business_id and i.id = s.stock_id
  ) n;
  return new;
end;
$$;
revoke all on function private.cost_menu_order from public, anon, authenticated;
create trigger cost_menu_order before insert on public.orders
  for each row when (new.receipt_no like 'QR-%') execute function private.cost_menu_order();

create or replace function private.take_stock_when_paid()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- Orders accepted before this rule already took their stock.
  if not exists (select 1 from public.stock_movements m
                 where m.business_id = new.business_id and m.ref = new.id and m.reason = 'sale') then
    insert into public.stock_movements (business_id, id, stock_id, qty, reason, ref, at, location, cost)
    select new.business_id, gen_random_uuid()::text, n.stock_id, -n.qty, 'sale', new.id, now(), 'shop', nullif(s.cost, 0)
    from private.stock_need(new.business_id, new.lines) n
    join public.stock_items s on s.business_id = new.business_id and s.id = n.stock_id;
  end if;
  return null;
end;
$$;
