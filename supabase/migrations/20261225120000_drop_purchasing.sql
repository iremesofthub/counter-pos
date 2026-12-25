-- Suppliers, purchase orders and receiving were removed from the app (owner's request, 25 Dec 2026).
-- Stock is unaffected: it only ever changed through stock_movements.
-- Order matters: receipts refer to orders, orders refer to suppliers. No cascade, so anything
-- unexpected still depending on these stops the migration instead of being dropped with them.
drop table public.goods_receipts;
drop table public.purchase_orders;
drop table public.suppliers;
