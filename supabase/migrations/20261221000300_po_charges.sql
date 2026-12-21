-- Pair 1 (po-enh): tax and freight on purchase orders.
-- Additive; existing rows default to 0 and old app tabs keep working.
alter table public.purchase_orders
  add column tax numeric not null default 0,
  add column shipping numeric not null default 0;