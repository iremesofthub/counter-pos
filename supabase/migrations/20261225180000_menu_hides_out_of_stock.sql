-- The QR menu no longer shows what cannot be made: items marked sold out, items
-- whose stock is used up, and option choices that stock cannot cover. It counts
-- Shop stock, the same stock guest_order and accept_guest_order check.

-- Can the Shop cover one unit of this recipe?
create or replace function private.in_stock(target uuid, recipe jsonb)
returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (
    select 1
    from jsonb_array_elements(case when jsonb_typeof(recipe) = 'array' then recipe else '[]'::jsonb end) r
    join public.stock_items s on s.business_id = target and s.id = r.value ->> 'stockId'
    group by s.id
    having sum((r.value ->> 'qty')::numeric) > coalesce((
      select sum(m.qty) from public.stock_movements m
      where m.business_id = target and m.stock_id = s.id and m.location = 'shop'), 0)
  );
$$;
revoke all on function private.in_stock from public, anon, authenticated;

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
    -- No recipes, costs or stock: only what a menu shows.
    'products', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', p.id, 'name', p.name, 'category', p.category, 'price', p.price,
          'image', p.image, 'popular', coalesce(p.popular, false), 'available', true,
          'options', o.options
        )
        order by p.sort nulls last, p.name
      )
      from public.products p
      -- The option groups with only the choices that can be served.
      cross join lateral (
        select
          coalesce(jsonb_agg(
            (g.value - 'choices') || jsonb_build_object('choices', k.choices)
            order by (g.value ->> 'name')), '[]'::jsonb) as options,
          -- A required group with nothing left to choose.
          coalesce(bool_or(coalesce((g.value ->> 'required')::boolean, false) and k.kept = 0), false) as blocked,
          -- A required group that always brings its own recipe, so the product's is not used.
          coalesce(bool_or(coalesce((g.value ->> 'required')::boolean, false) and k.kept > 0 and k.plain = 0), false) as own_recipe
        from jsonb_array_elements(case when jsonb_typeof(p.options) = 'array' then p.options else '[]'::jsonb end) g(value)
        cross join lateral (
          select
            coalesce(jsonb_agg(c.value - 'recipe' order by (c.value ->> 'name')), '[]'::jsonb) as choices,
            count(*) as kept,
            count(*) filter (where coalesce(jsonb_typeof(c.value -> 'recipe'), '') <> 'array') as plain
          from jsonb_array_elements(coalesce(g.value -> 'choices', '[]'::jsonb)) c(value)
          where private.in_stock(t.business_id, c.value -> 'recipe')
        ) k
      ) o
      where p.business_id = t.business_id and p.available and not o.blocked
        and (o.own_recipe or private.in_stock(t.business_id, p.recipe))
    ), '[]'::jsonb));
end;
$$;
