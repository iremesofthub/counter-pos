-- Superadmin (the owner of the system), free full access, and the branch on sales and stock.

-- Filled in by hand in the database only: no policy or function can add to it.
create table private.superadmins (
  user_id uuid primary key references auth.users on delete cascade
);
revoke all on private.superadmins from public, anon, authenticated;

create function private.is_superadmin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.superadmins s where s.user_id = (select auth.uid()));
$$;
revoke all on function private.is_superadmin from public;

create function public.is_superadmin()
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_superadmin();
$$;
revoke all on function public.is_superadmin from public, anon;
grant execute on function public.is_superadmin to authenticated;

-- All paid features without a subscription. Owners cannot set it: they may only update `name`.
alter table public.businesses add column full_access boolean not null default false;

create function public.set_full_access(target uuid, allow boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_superadmin() then
    raise exception 'Only the superadmin can do this';
  end if;
  update public.businesses set full_access = allow where id = target;
end;
$$;
revoke all on function public.set_full_access from public, anon;
grant execute on function public.set_full_access to authenticated;

create function public.superadmin_businesses()
returns table (
  id uuid, name text, types text[], created_at timestamptz, full_access boolean, owner_email text,
  staff bigint, products bigint, stock_items bigint, orders bigint, sales bigint, last_sale timestamptz
) language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_superadmin() then
    raise exception 'Only the superadmin can see all businesses';
  end if;
  return query
  select b.id, b.name, b.types, b.created_at, b.full_access,
    (select u.email::text from public.memberships m join auth.users u on u.id = m.user_id
      where m.business_id = b.id and m.role = 'owner' order by u.created_at limit 1),
    (select count(*) from public.memberships m where m.business_id = b.id),
    (select count(*) from public.products p where p.business_id = b.id),
    (select count(*) from public.stock_items s where s.business_id = b.id),
    (select count(*) from public.orders o where o.business_id = b.id and o.status = 'paid'),
    (select coalesce(sum(o.total), 0)::bigint from public.orders o where o.business_id = b.id and o.status = 'paid'),
    (select max(o.created_at) from public.orders o where o.business_id = b.id and o.status = 'paid')
  from public.businesses b
  order by b.created_at;
end;
$$;
revoke all on function public.superadmin_businesses from public, anon;
grant execute on function public.superadmin_businesses to authenticated;

-- One branch per business for now. The server fills it in, so tills need no change.
alter table public.orders add column branch_id uuid references public.branches;
alter table public.stock_items add column branch_id uuid references public.branches;
alter table public.stock_movements add column branch_id uuid references public.branches;

create function private.default_branch()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.branch_id is null then
    select b.id into new.branch_id from public.branches b where b.business_id = new.business_id order by b.updated_at, b.id limit 1;
  elsif not exists (select 1 from public.branches b where b.id = new.branch_id and b.business_id = new.business_id) then
    raise exception 'That branch belongs to another business';
  end if;
  return new;
end;
$$;
revoke all on function private.default_branch from public;

-- Existing rows. A recorded sale cannot otherwise be edited, so its guard steps aside once.
alter table public.orders disable trigger guard_order_update;
update public.orders t set branch_id = (select b.id from public.branches b where b.business_id = t.business_id order by b.updated_at, b.id limit 1);
alter table public.orders enable trigger guard_order_update;
update public.stock_items t set branch_id = (select b.id from public.branches b where b.business_id = t.business_id order by b.updated_at, b.id limit 1);
update public.stock_movements t set branch_id = (select b.id from public.branches b where b.business_id = t.business_id order by b.updated_at, b.id limit 1);

create trigger default_branch before insert or update of branch_id on public.orders for each row execute function private.default_branch();
create trigger default_branch before insert or update of branch_id on public.stock_items for each row execute function private.default_branch();
create trigger default_branch before insert or update of branch_id on public.stock_movements for each row execute function private.default_branch();
