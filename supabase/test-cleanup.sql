-- Removes what test-data.sql added. Run only when the owner asks to clean the test data.
-- Sales made while testing stay in Test Café; the full wipe before going live removes those.

delete from public.businesses where id = '7e570000-0000-4000-8000-0000000000b2';
delete from public.products where id = 'test-juice';
delete from public.stock_items where id = 'test-sugar';
-- Removing the accounts also removes their memberships.
delete from auth.users where id::text like '7e570000-0000-4000-8000-%';

-- The test payment of 1,000 RWF recorded against Test Café.
update public.businesses set plan_id = null, paid_until = null where id in (select business_id from public.subscription_payments where amount = 1000);
delete from public.subscription_payments where amount = 1000;
