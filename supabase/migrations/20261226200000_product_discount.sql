-- A discount the admin sets on a menu item, in RWF off each one sold. The till no longer takes a typed discount.
alter table public.products add column discount integer not null default 0 check (discount >= 0);

-- Only owners and managers set it, though the kitchen may edit other parts of a product.
create function private.guard_discount()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null
     and new.discount is distinct from (case when tg_op = 'UPDATE' then old.discount else 0 end)
     and not private.has_role(new.business_id, '{owner,manager}') then
    raise exception 'Only an owner or manager can set a discount.' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger guard_discount before insert or update on public.products
  for each row execute function private.guard_discount();

-- Table orders are priced by the server, so it takes the discount off there too.
create function private.discount_guest_order()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  line jsonb;
  off integer;
  result jsonb := '[]'::jsonb;
begin
  for line in select value from jsonb_array_elements(new.lines) with ordinality order by ordinality loop
    select least(p.discount, (line ->> 'unitPrice')::integer) into off
      from public.products p where p.business_id = new.business_id and p.id = line ->> 'productId';
    if coalesce(off, 0) > 0 then
      line := line || jsonb_build_object('discount', off);
      new.total := new.total - off * (line ->> 'qty')::integer;
    end if;
    result := result || jsonb_build_array(line);
  end loop;
  new.lines := result;
  return new;
end;
$$;
create trigger discount_guest_order before insert on public.guest_orders
  for each row execute function private.discount_guest_order();

-- A table order that becomes a sale records what was taken off, for the receipt and reports.
create function private.record_line_discount()
returns trigger language plpgsql set search_path = '' as $$
begin
  if coalesce(new.discount, 0) = 0 then
    new.discount := (select sum((l ->> 'discount')::integer * (l ->> 'qty')::integer)
      from jsonb_array_elements(new.lines) l where l ? 'discount');
  end if;
  return new;
end;
$$;
create trigger record_line_discount before insert on public.orders
  for each row execute function private.record_line_discount();

-- The table menu shows the discounted price, so guest_menu sends it. Patched in place: the live
-- function has newer changes than the last migration file here, and they must survive.
do $do$
declare
  def text := pg_get_functiondef('public.guest_menu(text)'::regprocedure);
  mark constant text := $m$'image', p.image,$m$;
begin
  if strpos(def, mark) = 0 then
    raise exception 'guest_menu no longer lists the image; add the discount by hand.';
  end if;
  execute replace(def, mark, $m$'discount', p.discount, 'image', p.image,$m$);
end;
$do$;
