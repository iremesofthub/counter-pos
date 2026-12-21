-- Suppliers, purchase orders and goods receipts. Owners and managers only.
-- Stock itself still changes only through stock_movements.

create table public.suppliers (
  business_id uuid not null references public.businesses on delete cascade,
  id text not null,
  name text not null check (length(trim(name)) > 0),
  phone text,
  email text,
  note text,
  primary key (business_id, id)
);

create table public.purchase_orders (
  business_id uuid not null references public.businesses on delete cascade,
  id text not null,
  number text not null,
  supplier_id text not null,
  lines jsonb not null check (jsonb_typeof(lines) = 'array'),
  status text not null check (status in ('draft', 'ordered', 'cancelled')),
  note text not null default '',
  created_at timestamptz not null,
  primary key (business_id, id),
  foreign key (business_id, supplier_id) references public.suppliers (business_id, id)
);

create table public.goods_receipts (
  business_id uuid not null references public.businesses on delete cascade,
  id text not null,
  order_id text not null,
  lines jsonb not null check (jsonb_typeof(lines) = 'array'),
  ref text not null default '',
  at timestamptz not null,
  primary key (business_id, id),
  foreign key (business_id, order_id) references public.purchase_orders (business_id, id)
);

alter table public.suppliers enable row level security;
alter table public.purchase_orders enable row level security;
alter table public.goods_receipts enable row level security;

revoke all on public.suppliers, public.purchase_orders, public.goods_receipts from anon, authenticated;
grant select, insert, update on public.suppliers, public.purchase_orders to authenticated;
-- A receipt is a record of what arrived: add only.
grant select, insert on public.goods_receipts to authenticated;

create policy "managers" on public.suppliers for all to authenticated
  using (private.has_role(business_id, '{owner,manager}'))
  with check (private.has_role(business_id, '{owner,manager}'));
create policy "managers" on public.purchase_orders for all to authenticated
  using (private.has_role(business_id, '{owner,manager}'))
  with check (private.has_role(business_id, '{owner,manager}'));
create policy "managers" on public.goods_receipts for all to authenticated
  using (private.has_role(business_id, '{owner,manager}'))
  with check (private.has_role(business_id, '{owner,manager}'));
