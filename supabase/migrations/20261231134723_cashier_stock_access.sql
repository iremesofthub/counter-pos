-- An owner or manager can let one cashier add new stock items. Off for everyone until switched on.
-- Such a cashier may create an item with its starting quantity and nothing more: existing stock
-- stays as it is for them, so the switch cannot be used to hide a shortage.
-- Every cashier may also put a photo on the menu item they send for review.

alter table public.memberships add column stock_access boolean not null default false;
-- Who added it, while the admin has not saved it since.
alter table public.stock_items add column added_by text;

create function private.may_add_stock(target uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships m
    where m.business_id = target and m.user_id = (select auth.uid()) and m.role = 'cashier' and m.stock_access
  );
$$;

-- A cashier's new item that has not had its starting quantity yet.
create function private.awaits_opening(target uuid, item text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.stock_items s
    where s.business_id = target and s.id = item and s.added_by is not null
  ) and not exists (
    select 1 from public.stock_movements m
    where m.business_id = target and m.stock_id = item
  );
$$;

revoke all on function private.may_add_stock, private.awaits_opening from public, anon;
grant execute on function private.may_add_stock, private.awaits_opening to authenticated;

create policy "allowed cashier adds" on public.stock_items for insert to authenticated with check (
  private.may_add_stock(business_id) and added_by is not null
);

create policy "allowed cashier adds levels" on public.stock_levels for insert to authenticated with check (
  private.may_add_stock(business_id) and reorder_level = 0
);

create policy "allowed cashier opens" on public.stock_movements for insert to authenticated with check (
  private.may_add_stock(business_id) and reason = 'opening' and qty > 0 and cost is null
  and private.awaits_opening(business_id, stock_id)
);

-- A photo is allowed now, and one stock link for a cashier who may add stock.
drop policy "till adds for review" on public.products;
create policy "till adds for review" on public.products for insert to authenticated with check (
  private.has_role(business_id, '{cashier}')
  and review = 'pending' and available and price > 0 and discount = 0
  and options = '[]'::jsonb
  and (recipe = '[]'::jsonb or (private.may_add_stock(business_id) and jsonb_array_length(recipe) = 1))
  and (image is null or image like 'data:image/%' or image like 'https://res.cloudinary.com/%')
  and sort is null and coalesce(popular, false) = false
);

create function public.set_stock_access(target uuid, member uuid, allowed boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  mine public.member_role := private.my_role(target);
  theirs public.member_role;
begin
  select role into theirs from public.memberships where business_id = target and user_id = member;
  if theirs is distinct from 'cashier' or not private.manages(mine, theirs) then
    raise exception 'Only an owner or manager can give a cashier stock access.' using errcode = '42501';
  end if;
  update public.memberships set stock_access = allowed where business_id = target and user_id = member;
end;
$$;
revoke all on function public.set_stock_access from public, anon;
grant execute on function public.set_stock_access to authenticated;

-- The staff list also says who has the access.
drop function public.staff_list(uuid);
create function public.staff_list(target uuid)
returns table (user_id uuid, name text, role public.member_role, email text, pin_hash text, stock_access boolean)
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
      or (mine in ('kitchen', 'waiter') and m.role = mine) then m.pin_hash end,
    m.role = 'cashier' and m.stock_access
  from public.memberships m join auth.users u on u.id = m.user_id
  where m.business_id = target
  order by m.role, m.created_at;
end;
$$;
revoke all on function public.staff_list from public, anon;
grant execute on function public.staff_list to authenticated;
