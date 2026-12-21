-- Pair 3 (po-enh): approval workflow. Additive columns; the status check is widened.
-- Old rows keep their values; old app tabs never write the new statuses.
alter table public.purchase_orders
  add column requested_by text,
  add column approved_by text,
  add column approved_at timestamptz;

alter table public.purchase_orders drop constraint purchase_orders_status_check;
alter table public.purchase_orders add constraint purchase_orders_status_check
  check (status in ('draft', 'approved', 'ordered', 'cancelled', 'closed'));