-- Stock locations: Shop and Kitchen. Every movement carries a location.
-- stock_items is unchanged: one row and ID per item, so recipes keep working.
-- stock_levels holds the reorder point per (item, location).

-- Location on every movement (default Shop).
alter table public.stock_movements
  add column location text not null default 'shop'
    check (location in ('shop', 'kitchen'));

-- Allow 'transfer' as a movement reason.
alter table public.stock_movements
  drop constraint stock_movements_reason_check;
alter table public.stock_movements
  add constraint stock_movements_reason_check
    check (reason in ('opening','purchase','sale','wastage','correction','void','transfer'));

-- One reorder point per item per location, FK to stock_items.
create table public.stock_levels (
  business_id uuid not null references public.businesses on delete cascade,
  stock_id text not null,
  location text not null check (location in ('shop', 'kitchen')),
  reorder_level numeric not null default 0,
  updated_at timestamptz not null default now(),
  primary key (business_id, stock_id, location),
  foreign key (business_id, stock_id)
    references public.stock_items (business_id, id) on delete cascade
);

-- Backfill: every existing item gets a Shop level with its current reorder level.
insert into public.stock_levels (business_id, stock_id, location, reorder_level, updated_at)
  select business_id, id, 'shop', reorder_level, now() from public.stock_items
  on conflict (business_id, stock_id, location) do nothing;

create index on public.stock_levels (business_id, location);
create index on public.stock_movements (business_id, stock_id, location);

alter table public.stock_levels enable row level security;

grant select on public.stock_levels to authenticated;
create policy "members read stock levels" on public.stock_levels for select to authenticated
  using (private.is_member(business_id));

grant insert on public.stock_levels to authenticated;
create policy "managers insert stock levels" on public.stock_levels for insert to authenticated
  with check (private.has_role(business_id, '{owner,manager}'));

grant update on public.stock_levels to authenticated;
create policy "managers update stock levels" on public.stock_levels for update to authenticated
  using (private.has_role(business_id, '{owner,manager}'))
  with check (private.has_role(business_id, '{owner,manager}'));

-- QR orders: copy decide_guest_order exactly, only the stock_movements insert
-- gains location = 'shop' and by = private.staff_name(g.business_id).
create or replace function public.decide_guest_order(target uuid, accept boolean, reason text default '', pay_method text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  g public.guest_orders;
begin
  select * into g from public.guest_orders where id = target for update;
  if g.id is null or not private.has_role(g.business_id, array['owner', 'manager', 'cashier', 'waiter']::public.member_role[]) then
    raise exception 'You cannot handle that order';
  end if;

  if not accept then
    if length(trim(coalesce(reason, ''))) = 0 then raise exception 'Say why, so the customer knows'; end if;
    update public.guest_orders set status = 'rejected', reject_reason = left(trim(reason), 120),
      decided_by = (select auth.uid()), decided_at = now() where id = g.id;
    return;
  end if;

  perform private.accept_guest_order(g.id, pay_method, private.staff_name(g.business_id), (select auth.uid()));
end;
$$;
