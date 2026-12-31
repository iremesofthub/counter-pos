-- The superadmin chooses which pages a business's staff can open, for a whole role or for one
-- person, and can add a product for any business (owner, 31 Dec 2026).
--
-- A limit only takes pages away from what the role already opens. With no row, nothing changes.
-- A person's own row replaces their role's row, so it can give back what the role lost.
--
-- Sales and their stock movements are deliberately not refused here: a till that sold offline
-- must always be able to upload.

create table public.page_limits (
  id bigint generated always as identity primary key,
  business_id uuid not null references public.businesses on delete cascade,
  role public.member_role,
  user_id uuid,
  hidden text[] not null check (hidden <@ array['/', '/pos', '/new-product', '/pickup', '/kitchen', '/reception',
    '/waiter', '/stock', '/stock/reports', '/menu', '/settings/tables', '/close', '/reports', '/settings']),
  check ((role is null) <> (user_id is null)),
  foreign key (business_id, user_id) references public.memberships (business_id, user_id) on delete cascade
);
create unique index on public.page_limits (business_id, role) where role is not null;
create unique index on public.page_limits (business_id, user_id) where user_id is not null;
-- No policy and no grant: only the functions below read or write it.
alter table public.page_limits enable row level security;
revoke all on public.page_limits from anon, authenticated;

create trigger log_activity after insert or update or delete on public.page_limits
  for each row execute function private.log_activity();

create function private.hidden_pages(target uuid, who uuid)
returns text[] language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select l.hidden from public.page_limits l where l.business_id = target and l.user_id = who),
    (select l.hidden from public.page_limits l join public.memberships m
       on m.business_id = l.business_id and m.role = l.role
     where l.business_id = target and m.user_id = who),
    '{}');
$$;

-- True when the signed-in person has lost every one of these pages.
create function private.pages_hidden(target uuid, pages text[])
returns boolean language sql stable security definer set search_path = '' as $$
  select private.hidden_pages(target, (select auth.uid())) @> pages;
$$;
revoke all on function private.hidden_pages, private.pages_hidden from public, anon, authenticated;
grant execute on function private.pages_hidden to authenticated;

-- Server side of hiding a page. Restrictive: these only ever narrow what the role already allows.

create policy "page limit add" on public.products as restrictive for insert to authenticated with check (
  case when private.has_role(business_id, '{cashier}') then not private.pages_hidden(business_id, '{/new-product}')
  else not private.pages_hidden(business_id, '{/menu,/stock}') end);
create policy "page limit edit" on public.products as restrictive for update to authenticated using (true) with check (
  case when private.has_role(business_id, '{kitchen}') then not private.pages_hidden(business_id, '{/kitchen}')
  else not private.pages_hidden(business_id, '{/menu,/stock}') end);

create policy "page limit add" on public.stock_items as restrictive for insert to authenticated
  with check (not private.pages_hidden(business_id, '{/stock}'));
create policy "page limit edit" on public.stock_items as restrictive for update to authenticated
  using (true) with check (not private.pages_hidden(business_id, '{/stock}'));
create policy "page limit add" on public.stock_levels as restrictive for insert to authenticated
  with check (not private.pages_hidden(business_id, '{/stock}'));
create policy "page limit edit" on public.stock_levels as restrictive for update to authenticated
  using (true) with check (not private.pages_hidden(business_id, '{/stock}'));

create policy "page limit add" on public.close_sheets as restrictive for insert to authenticated
  with check (not private.pages_hidden(business_id, '{/close}'));

create policy "page limit add" on public.dining_tables as restrictive for insert to authenticated
  with check (not private.pages_hidden(business_id, '{/settings/tables}'));
create policy "page limit edit" on public.dining_tables as restrictive for update to authenticated
  using (true) with check (not private.pages_hidden(business_id, '{/settings/tables}'));
create policy "page limit remove" on public.dining_tables as restrictive for delete to authenticated
  using (not private.pages_hidden(business_id, '{/settings/tables}'));

-- Staff are managed from Settings, through functions that row-level security does not reach.
create function private.guard_settings_page()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  r record;
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  -- Saving your own name or PIN is not managing staff.
  if tg_table_name = 'memberships' then
    if old.user_id = (select auth.uid()) then return r; end if;
  end if;
  if private.pages_hidden(r.business_id, '{/settings}') then
    raise exception 'Settings has been switched off for your account.' using errcode = '42501';
  end if;
  return r;
end;
$$;
revoke all on function private.guard_settings_page from public, anon, authenticated;
create trigger guard_settings_page before insert or update or delete on public.invitations
  for each row execute function private.guard_settings_page();
create trigger guard_settings_page before update of role or delete on public.memberships
  for each row execute function private.guard_settings_page();

-- Devices learn each person's hidden pages with the staff list, so it works offline too.
drop function public.staff_list(uuid);
create function public.staff_list(target uuid)
returns table (user_id uuid, name text, role public.member_role, email text, pin_hash text, hidden text[])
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
    private.hidden_pages(target, m.user_id)
  from public.memberships m join auth.users u on u.id = m.user_id
  where m.business_id = target
  order by m.role, m.created_at;
end;
$$;
revoke all on function public.staff_list from public, anon;
grant execute on function public.staff_list to authenticated;

-- What the superadmin has set for one business.
create function public.superadmin_page_limits(target uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_superadmin();
  return jsonb_build_object(
    'roles', coalesce((select jsonb_object_agg(l.role, l.hidden) from public.page_limits l
      where l.business_id = target and l.role is not null), '{}'),
    'people', coalesce((select jsonb_object_agg(l.user_id, l.hidden) from public.page_limits l
      where l.business_id = target and l.user_id is not null), '{}'));
end;
$$;

-- Exactly one of for_role and member. A null list removes the limit: the role's usual pages for a
-- role, the role's setting for a person.
create function public.superadmin_set_pages(target uuid, for_role public.member_role, member uuid, hidden_list text[])
returns void language plpgsql security definer set search_path = '' as $$
declare
  who text;
begin
  perform private.require_superadmin();
  if (for_role is null) = (member is null) then raise exception 'Choose a role or a person'; end if;
  if not exists (select 1 from public.businesses b where b.id = target) then
    raise exception 'That business does not exist';
  end if;
  if member is not null then
    select coalesce(m.display_name, 'A person') into who from public.memberships m
      where m.business_id = target and m.user_id = member;
    if who is null then raise exception 'That person is not in this business'; end if;
  end if;

  delete from public.page_limits l where l.business_id = target
    and (l.role = for_role or l.user_id = member);
  -- An empty list for a role is the same as no limit; for a person it overrides the role.
  if hidden_list is not null and (member is not null or cardinality(hidden_list) > 0) then
    insert into public.page_limits (business_id, role, user_id, hidden) values (target, for_role, member, hidden_list);
  end if;

  perform private.log_action(target, 'Changed page access',
    coalesce(who, 'Every ' || for_role::text) || ': ' || case
      when hidden_list is null then 'back to the usual pages'
      when cardinality(hidden_list) = 0 then 'all the pages of the role'
      else 'hidden ' || array_to_string(hidden_list, ', ') end);
end;
$$;

-- Name, category and price, like the business's own quick add. Recipe, discount and photo are
-- added by the business.
create function public.superadmin_add_product(target uuid, new_name text, new_category text, new_price integer,
  is_prepared boolean, new_area text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare
  new_id text := gen_random_uuid()::text;
begin
  perform private.require_superadmin();
  if not exists (select 1 from public.businesses b where b.id = target) then
    raise exception 'That business does not exist';
  end if;
  if coalesce(trim(new_name), '') = '' or coalesce(trim(new_category), '') = '' then
    raise exception 'The product needs a name and a category';
  end if;
  if new_price is null or new_price < 0 then raise exception 'Enter a price of 0 or more'; end if;
  if exists (select 1 from public.products p where p.business_id = target and lower(p.name) = lower(trim(new_name))) then
    raise exception 'This business already has a product called %', trim(new_name);
  end if;
  insert into public.products (business_id, id, name, category, price, prepared, area)
  values (target, new_id, trim(new_name), trim(new_category), new_price, coalesce(is_prepared, true), new_area);
  perform private.log_action(target, 'Added a product', trim(new_name) || ' (' || new_price || ' RWF)');
  return new_id;
end;
$$;

revoke all on function public.superadmin_page_limits, public.superadmin_set_pages, public.superadmin_add_product
  from public, anon;
grant execute on function public.superadmin_page_limits, public.superadmin_set_pages, public.superadmin_add_product
  to authenticated;
