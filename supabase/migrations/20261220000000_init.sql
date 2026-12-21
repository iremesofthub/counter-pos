-- Multi-business schema. Every row belongs to a business and row-level security
-- only lets members of that business see it.

create schema if not exists private;

create type public.member_role as enum ('owner', 'manager', 'cashier', 'kitchen');

create table public.businesses (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  created_at timestamptz not null default now()
);

create table public.branches (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses on delete cascade,
  name text not null,
  wifi_on boolean not null default false,
  wifi_name text not null default '',
  wifi_password text not null default '',
  updated_at timestamptz not null default now()
);

create table public.memberships (
  business_id uuid not null references public.businesses on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  role public.member_role not null,
  primary key (business_id, user_id)
);
create index on public.memberships (user_id);

-- ids of synced rows are created on the device, so they are unique per business.
create table public.products (
  business_id uuid not null references public.businesses on delete cascade,
  id text not null,
  name text not null,
  category text not null,
  price integer not null check (price >= 0),
  options jsonb not null default '[]',
  recipe jsonb not null default '[]',
  available boolean not null default true,
  prepared boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (business_id, id)
);

create table public.stock_items (
  business_id uuid not null references public.businesses on delete cascade,
  id text not null,
  name text not null,
  unit text not null,
  reorder_level numeric not null default 0,
  updated_at timestamptz not null default now(),
  primary key (business_id, id)
);

-- Append-only ledger: no update or delete policy exists.
create table public.stock_movements (
  business_id uuid not null references public.businesses on delete cascade,
  id text not null,
  stock_id text not null,
  qty numeric not null,
  reason text not null check (reason in ('opening', 'purchase', 'sale', 'wastage', 'correction', 'void')),
  ref text not null default '',
  at timestamptz not null,
  primary key (business_id, id)
);
create index on public.stock_movements (business_id, stock_id);

create table public.orders (
  business_id uuid not null references public.businesses on delete cascade,
  id text not null,
  receipt_no text not null,
  order_no integer not null,
  type text not null check (type in ('counter', 'takeaway', 'dine-in')),
  table_no text,
  lines jsonb not null,
  total integer not null check (total >= 0),
  tax integer not null check (tax >= 0),
  method text not null check (method in ('cash', 'momo', 'card')),
  tendered integer not null,
  cashier text not null,
  status text not null check (status in ('paid', 'void')),
  prep_status text not null check (prep_status in ('new', 'preparing', 'ready', 'served')),
  created_at timestamptz not null,
  print_count integer not null default 0,
  primary key (business_id, id),
  unique (business_id, receipt_no)
);
create index on public.orders (business_id, created_at);

-- Security definer so policies on memberships do not recurse.
create function private.has_role(target uuid, allowed public.member_role[])
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships m
    where m.business_id = target and m.user_id = (select auth.uid()) and m.role = any (allowed)
  );
$$;

create function private.is_member(target uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.has_role(target, array['owner', 'manager', 'cashier', 'kitchen']::public.member_role[]);
$$;

-- A recorded sale cannot be rewritten: only its status, progress and print count change,
-- and only an owner or manager can void it. A void cannot be undone.
create function private.guard_order_update()
returns trigger language plpgsql set search_path = '' as $$
begin
  if (to_jsonb(new) - array['status', 'prep_status', 'print_count'])
     is distinct from (to_jsonb(old) - array['status', 'prep_status', 'print_count']) then
    raise exception 'A recorded sale cannot be edited';
  end if;
  if new.status is distinct from old.status then
    if old.status = 'void' then
      raise exception 'A void cannot be undone';
    end if;
    if not private.has_role(old.business_id, array['owner', 'manager']::public.member_role[]) then
      raise exception 'Only an owner or manager can void a sale';
    end if;
  end if;
  return new;
end;
$$;

create trigger guard_order_update before update on public.orders
for each row execute function private.guard_order_update();

revoke all on all functions in schema private from public;
grant usage on schema private to authenticated;
grant execute on function private.has_role, private.is_member to authenticated;

alter table public.businesses enable row level security;
alter table public.branches enable row level security;
alter table public.memberships enable row level security;
alter table public.products enable row level security;
alter table public.stock_items enable row level security;
alter table public.stock_movements enable row level security;
alter table public.orders enable row level security;

-- Signed-out visitors get nothing.
revoke all on all tables in schema public from anon, authenticated;
grant select, update on public.businesses to authenticated;
grant select, insert, update on public.branches, public.products, public.stock_items, public.orders to authenticated;
grant select, insert on public.stock_movements to authenticated;
grant select on public.memberships to authenticated;

create policy "members read" on public.businesses for select to authenticated using (private.is_member(id));
create policy "owner updates" on public.businesses for update to authenticated
  using (private.has_role(id, '{owner}')) with check (private.has_role(id, '{owner}'));

create policy "own memberships" on public.memberships for select to authenticated
  using (user_id = (select auth.uid()) or private.has_role(business_id, '{owner,manager}'));

create policy "members read" on public.branches for select to authenticated using (private.is_member(business_id));
create policy "managers add" on public.branches for insert to authenticated with check (private.has_role(business_id, '{owner,manager}'));
create policy "managers edit" on public.branches for update to authenticated
  using (private.has_role(business_id, '{owner,manager}')) with check (private.has_role(business_id, '{owner,manager}'));

create policy "members read" on public.products for select to authenticated using (private.is_member(business_id));
create policy "managers add" on public.products for insert to authenticated with check (private.has_role(business_id, '{owner,manager}'));
create policy "staff edit" on public.products for update to authenticated
  using (private.has_role(business_id, '{owner,manager,kitchen}')) with check (private.has_role(business_id, '{owner,manager,kitchen}'));

create policy "members read" on public.stock_items for select to authenticated using (private.is_member(business_id));
create policy "managers add" on public.stock_items for insert to authenticated with check (private.has_role(business_id, '{owner,manager}'));
create policy "managers edit" on public.stock_items for update to authenticated
  using (private.has_role(business_id, '{owner,manager}')) with check (private.has_role(business_id, '{owner,manager}'));

create policy "members read" on public.stock_movements for select to authenticated using (private.is_member(business_id));
create policy "staff add" on public.stock_movements for insert to authenticated with check (private.has_role(business_id, '{owner,manager,cashier}'));

create policy "members read" on public.orders for select to authenticated using (private.is_member(business_id));
create policy "till adds" on public.orders for insert to authenticated with check (private.has_role(business_id, '{owner,manager,cashier}'));
create policy "staff edit" on public.orders for update to authenticated
  using (private.is_member(business_id)) with check (private.is_member(business_id));

-- The only way to create a business: the caller becomes its owner.
create function public.create_business(business_name text, branch_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  new_id uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'Sign in first';
  end if;
  insert into public.businesses (name) values (business_name) returning id into new_id;
  insert into public.branches (business_id, name) values (new_id, branch_name);
  insert into public.memberships (business_id, user_id, role) values (new_id, (select auth.uid()), 'owner');
  return new_id;
end;
$$;
revoke all on function public.create_business from public, anon;
grant execute on function public.create_business to authenticated;
