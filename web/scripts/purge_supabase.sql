-- Purge all application data (one-time, before going public)
-- Order matters: delete dependent rows before parents

DELETE FROM public.business_changes;
DELETE FROM public.table_messages;
DELETE FROM public.table_calls;
DELETE FROM public.guest_orders;
DELETE FROM public.menu_settings;
DELETE FROM public.dining_tables;
DELETE FROM public.goods_receipts;
DELETE FROM public.purchase_orders;
DELETE FROM public.suppliers;
DELETE FROM public.subscription_payments;
DELETE FROM public.plans;
DELETE FROM public.orders;
DELETE FROM public.stock_movements;
DELETE FROM public.stock_items;
DELETE FROM public.products;
DELETE FROM public.branches;
DELETE FROM public.memberships;
DELETE FROM public.businesses;

-- Purge all auth users (customers, staff, admins)
DELETE FROM auth.users;
