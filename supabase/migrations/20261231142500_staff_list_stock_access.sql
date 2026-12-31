-- superadmin_page_limits (applied just after cashier_stock_access) rebuilt staff_list from the
-- older version, so it lost stock_access. This returns both.
drop function public.staff_list(uuid);
create function public.staff_list(target uuid)
returns table (user_id uuid, name text, role public.member_role, email text, pin_hash text, hidden text[], stock_access boolean)
language plpgsql stable security definer set search_path = '' as $$
declare mine public.member_role := private.my_role(target);
begin
  if mine is null then raise exception 'Not your business'; end if;
  return query
  select m.user_id, coalesce(m.display_name, split_part(u.email, '@', 1)), m.role,
    case when mine in ('owner', 'manager') then u.email::text end,
    case when m.user_id = (select auth.uid()) or mine = 'owner'
      or (mine = 'manager' and m.role <> 'owner')
      or (mine = 'cashier' and m.role in ('cashier', 'kitchen', 'waiter'))
      or (mine in ('kitchen', 'waiter') and m.role = mine) then m.pin_hash end,
    private.hidden_pages(target, m.user_id),
    m.role = 'cashier' and m.stock_access
  from public.memberships m join auth.users u on u.id = m.user_id
  where m.business_id = target order by m.role, m.created_at;
end;
$$;
revoke all on function public.staff_list from public, anon;
grant execute on function public.staff_list to authenticated;

-- Someone whose Settings page is switched off does not hand out stock access either.
create or replace function public.set_stock_access(target uuid, member uuid, allowed boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  mine public.member_role := private.my_role(target);
  theirs public.member_role;
begin
  select role into theirs from public.memberships where business_id = target and user_id = member;
  if theirs is distinct from 'cashier' or not private.manages(mine, theirs)
     or private.pages_hidden(target, '{/settings}') then
    raise exception 'Only an owner or manager can give a cashier stock access.' using errcode = '42501';
  end if;
  update public.memberships set stock_access = allowed where business_id = target and user_id = member;
end;
$$;
