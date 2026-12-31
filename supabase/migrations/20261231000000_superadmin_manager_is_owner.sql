-- A manager owns their business. Where nobody has the owner role, the superadmin's list shows the manager.
create or replace function public.superadmin_businesses()
returns table (
  id uuid, name text, types text[], created_at timestamptz, full_access boolean, owner_email text,
  staff bigint, products bigint, stock_items bigint, orders bigint, sales bigint, last_sale timestamptz,
  plan_id uuid, paid_until date, sales_30d bigint, suspended_at timestamptz
) language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_superadmin();
  return query
  select b.id, b.name, b.types, b.created_at, b.full_access,
    (select u.email::text from public.memberships m join auth.users u on u.id = m.user_id
      where m.business_id = b.id and m.role in ('owner', 'manager')
      order by (m.role = 'owner') desc, u.created_at limit 1),
    (select count(*) from public.memberships m where m.business_id = b.id),
    (select count(*) from public.products p where p.business_id = b.id),
    (select count(*) from public.stock_items s where s.business_id = b.id),
    (select count(*) from public.orders o where o.business_id = b.id and o.status = 'paid'),
    (select coalesce(sum(o.total), 0)::bigint from public.orders o where o.business_id = b.id and o.status = 'paid'),
    (select max(o.created_at) from public.orders o where o.business_id = b.id and o.status = 'paid'),
    b.plan_id, b.paid_until,
    (select coalesce(sum(o.total), 0)::bigint from public.orders o
      where o.business_id = b.id and o.status = 'paid' and o.created_at >= now() - interval '30 days'),
    b.suspended_at
  from public.businesses b
  order by b.created_at;
end;
$$;
