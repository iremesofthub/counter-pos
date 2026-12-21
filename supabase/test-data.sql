-- TEST DATA ONLY. Everything here is named TEST and removed by test-cleanup.sql.
-- Each account signs in with its email and the PIN below. The PIN is also stored as
-- the account password, padded by pinPassword() in web/src/lib/pin.ts.
-- Test PINs: TEST Manager 1111, TEST Cashier 2222, TEST Kitchen 3333, TEST Waiter 4444, TEST Owner 5555.

insert into auth.users (instance_id, id, aud, role, email, confirmation_token, recovery_token, email_change, email_change_token_new, created_at, updated_at, email_confirmed_at, encrypted_password)
select '00000000-0000-0000-0000-000000000000', id::uuid, 'authenticated', 'authenticated', email, '', '', '', '', now(), now(), now(), extensions.crypt('counter-pin-' || pin, extensions.gen_salt('bf'))
from (values
  ('7e570000-0000-4000-8000-000000000001', 'test.manager@example.test', '1111'),
  ('7e570000-0000-4000-8000-000000000002', 'test.cashier@example.test', '2222'),
  ('7e570000-0000-4000-8000-000000000003', 'test.kitchen@example.test', '3333'),
  ('7e570000-0000-4000-8000-000000000004', 'test.supermarket@example.test', '5555'),
  ('7e570000-0000-4000-8000-000000000005', 'test.waiter@example.test', '4444')
) as u(id, email, pin);

insert into public.memberships (business_id, user_id, role, display_name, pin_hash)
select b.id, v.id::uuid, v.role::public.member_role, v.name, v.pin
from public.businesses b, (values
  ('7e570000-0000-4000-8000-000000000001', 'manager', 'TEST Manager', 'fefd8958175271a78440f9e14766130c:84b40e6ce737b50e5d2a457c9d2f7c0dce20a7faa13728590ac9ec7284196a2d'),
  ('7e570000-0000-4000-8000-000000000002', 'cashier', 'TEST Cashier', '783318d6c6dd41ee418458c9dd47cc2a:522b4faeec195c05050d5b7fb4a5105c4dbafdbf42f431f2b3d27988f226dcac'),
  ('7e570000-0000-4000-8000-000000000003', 'kitchen', 'TEST Kitchen', '7e21e53c2e931c1423f6744181020899:abfd3b1c6c4dc942aae69b47d1636db1fc5a6588cc1292061d24e6fabe8698b2'),
  ('7e570000-0000-4000-8000-000000000005', 'waiter', 'TEST Waiter', '21797af6882f88cb9caf562b39239c25:9f61b0df3b09e8dfb7f96b6418ce0ca2f0e38be649cb0eb08519abb4ef53d899')
) as v(id, role, name, pin)
where b.name = 'Test Café';

insert into public.products (business_id, id, name, category, price, prepared)
select id, 'test-juice', 'TEST Juice', 'Beverages', 1000, true from public.businesses where name = 'Test Café';
insert into public.stock_items (business_id, id, name, unit, reorder_level)
select id, 'test-sugar', 'TEST Sugar', 'g', 100 from public.businesses where name = 'Test Café';

-- A second business, to see it kept apart from the first.
insert into public.businesses (id, name, types, features)
values ('7e570000-0000-4000-8000-0000000000b2', 'TEST Supermarket', '{supermarket}', '{}');
insert into public.branches (business_id, name) values ('7e570000-0000-4000-8000-0000000000b2', 'TEST branch');
insert into public.memberships (business_id, user_id, role, display_name)
values ('7e570000-0000-4000-8000-0000000000b2', '7e570000-0000-4000-8000-000000000004', 'owner', 'TEST Owner');
insert into public.products (business_id, id, name, category, price, prepared)
values ('7e570000-0000-4000-8000-0000000000b2', 'test-rice', 'TEST Rice 1kg', 'Groceries', 1800, false);
