-- Pair 2 (po-enh): parties, addresses and delivery details. Additive; all nullable,
-- so existing rows and old app tabs keep working.
alter table public.purchase_orders
  add column buyer text,
  add column ship_to text,
  add column bill_to text,
  add column expected_delivery date,
  add column shipping_method text;

alter table public.suppliers add column address text;