-- Role tests for 20261227120000_superadmin_platform.sql. Run it after the migration, as the
-- database owner (SQL editor, or psql -v ON_ERROR_STOP=1 -f). Everything is inside one
-- transaction that rolls back, so it leaves nothing behind. The first failed check stops it
-- with "FAIL: ..."; a run with no error means every check passed.

begin;

-- Helpers ------------------------------------------------------------------

-- Sign in as one of the test users; null is a signed-out visitor.
create function pg_temp.act_as(n int) returns void language plpgsql as $$
declare
  who text := case when n is null then '' else '00000000-0000-4000-8000-00000000000' || n end;
begin
  perform set_config('request.jwt.claim.sub', who, true);
  perform set_config('request.jwt.claims', case when n is null then '' else json_build_object('sub', who, 'role', 'authenticated')::text end, true);
  perform set_config('role', case when n is null then 'anon' else 'authenticated' end, true);
end $$;

create function pg_temp.as_admin() returns void language sql as $$
  select set_config('role', 'none', true);
$$;

create function pg_temp.ok(passed boolean, label text) returns void language plpgsql as $$
begin
  if passed is not true then raise exception 'FAIL: %', label; end if;
end $$;

-- The statement must fail, and for the expected reason.
create function pg_temp.refused(statement text, reason text, label text) returns void language plpgsql as $$
declare
  ran boolean := false;
begin
  begin
    execute statement;
    ran := true;
  exception when others then
    if sqlerrm !~* reason then raise exception 'FAIL: % failed for the wrong reason: %', label, sqlerrm; end if;
  end;
  if ran then raise exception 'FAIL: % was allowed', label; end if;
end $$;

-- Fixtures -----------------------------------------------------------------
-- Users: 1 superadmin, 2 owner of A, 3 manager, 4 cashier, 5 kitchen, 6 waiter,
--        7 spare cashier, 8 owner of B, 9 invited, not yet a member.

insert into auth.users (instance_id, id, aud, role, email)
select '00000000-0000-0000-0000-000000000000', ('00000000-0000-4000-8000-00000000000' || n)::uuid,
  'authenticated', 'authenticated', 'test-platform-' || n || '@example.test'
from generate_series(1, 9) n;

insert into private.superadmins (user_id) values ('00000000-0000-4000-8000-000000000001');

insert into public.businesses (id, name, types, features, full_access) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'TEST Cafe A', '{coffee}', '{recipes,kitchen,reception,tables,digital_menu}', true),
  ('bbbbbbbb-0000-4000-8000-000000000001', 'TEST Cafe B', '{coffee}', '{tables}', true);
insert into public.branches (business_id, name) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'TEST Main'),
  ('bbbbbbbb-0000-4000-8000-000000000001', 'TEST Main');

insert into public.memberships (business_id, user_id, role, display_name)
select 'aaaaaaaa-0000-4000-8000-000000000001', ('00000000-0000-4000-8000-00000000000' || n)::uuid, r::public.member_role, 'TEST ' || r || ' ' || n
from (values (2, 'owner'), (3, 'manager'), (4, 'cashier'), (5, 'kitchen'), (6, 'waiter'), (7, 'cashier')) v(n, r);
insert into public.memberships (business_id, user_id, role, display_name) values
  ('bbbbbbbb-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000008', 'owner', 'TEST owner B');

insert into public.products (business_id, id, name, category, price) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'TEST-p1', 'TEST Coffee', 'Drinks', 1000);
insert into public.stock_items (business_id, id, name, unit) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'TEST-s1', 'TEST Beans', 'kg');
insert into public.orders (business_id, id, receipt_no, order_no, type, lines, total, method, tendered, cashier, status, prep_status, created_at)
select 'aaaaaaaa-0000-4000-8000-000000000001', 'TEST-o' || n, 'TEST-' || n, n, 'counter',
  '[{"productId":"TEST-p1","name":"TEST Coffee","qty":1,"unitPrice":1000,"discount":100}]', 900, 'cash', 900, 'TEST', s, 'served', now()
from (values (1, 'paid'), (2, 'open')) v(n, s);
insert into public.dining_tables (business_id, id, name, code) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000001', 'TEST 1', 'testplatformcode');
insert into public.menu_settings (business_id) values ('aaaaaaaa-0000-4000-8000-000000000001');
insert into public.table_calls (business_id, id, table_id, table_name, kind, status, created_at) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'dddddddd-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000001',
   'TEST 1', 'bill', 'done', now() - interval '1 day');
insert into public.table_messages (business_id, table_id, chat, from_staff, body, created_at) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000001',
   'eeeeeeee-0000-4000-8000-000000000001', false, 'TEST hello', now() - interval '1 day');

-- Before suspension: the menu works, and there is an invite and a waiting order.
select pg_temp.act_as(null);
select public.guest_menu('testplatformcode');
select public.guest_order('testplatformcode', 'ffffffff-0000-4000-8000-000000000001', '[{"productId":"TEST-p1","qty":1}]');
select pg_temp.as_admin();
select pg_temp.act_as(2);
select set_config('test.token', public.create_invite('aaaaaaaa-0000-4000-8000-000000000001', 'cashier'), true);
select pg_temp.as_admin();

-- Only the superadmin ------------------------------------------------------

do $$
declare
  a constant text := '''aaaaaaaa-0000-4000-8000-000000000001''';
  member constant text := '''00000000-0000-4000-8000-000000000007''';
  calls text[] := array[
    'select * from public.superadmin_businesses()',
    format('select public.superadmin_business(%s)', a),
    format('select public.superadmin_sales(%s, current_date - 1, current_date + 1)', a),
    format('select public.superadmin_set_suspended(%s, true, ''TEST'')', a),
    format('select public.superadmin_set_role(%s, %s, ''waiter'')', a, member),
    format('select public.superadmin_remove_staff(%s, %s)', a, member),
    format('select public.superadmin_cancel_invite(%s, gen_random_uuid())', a),
    format('select public.superadmin_set_config(%s, ''{coffee}'', ''{}'')', a),
    format('select public.superadmin_set_profile(%s, ''TEST x'', ''TEST y'', '''', '''')', a),
    format('select public.superadmin_save_product(%s, ''TEST-p1'', ''TEST x'', 1, true)', a),
    format('select public.superadmin_save_stock(%s, ''TEST-s1'', ''TEST x'', 1)', a),
    format('select public.set_full_access(%s, false)', a),
    format('select public.record_payment(%s, gen_random_uuid(), current_date + 30, 1)', a),
    'select public.save_plan(null, ''TEST plan'', 1, ''{}'', false)',
    format('select public.superadmin_page_limits(%s)', a),
    format('select public.superadmin_set_pages(%s, ''cashier'', null, ''{}'')', a),
    format('select public.superadmin_add_product(%s, ''TEST x'', ''x'', 1, true)', a)
  ];
  call text;
  who int;
begin
  -- A superadmin_* function added later must be added to this list.
  perform pg_temp.ok(not exists (
    select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'superadmin\_%'
      and not exists (select 1 from unnest(calls) c where c like '%public.' || p.proname || '(%')),
    'every superadmin_* function is tested');

  -- Owner of A, manager, cashier, kitchen, waiter, owner of B, an account with no business, signed out.
  foreach who in array array[2, 3, 4, 5, 6, 8, 9, null]::int[] loop
    perform pg_temp.act_as(who);
    foreach call in array calls loop
      perform pg_temp.refused(call, 'Only the superadmin|permission denied', coalesce('user ' || who, 'anon') || ': ' || call);
    end loop;
    perform pg_temp.as_admin();
  end loop;
end $$;

-- The superadmin -----------------------------------------------------------

do $$
declare
  a constant uuid := 'aaaaaaaa-0000-4000-8000-000000000001';
  spare constant uuid := '00000000-0000-4000-8000-000000000007';
  owner constant uuid := '00000000-0000-4000-8000-000000000002';
  today date := (now() at time zone 'Africa/Kigali')::date;
  got jsonb;
  invite uuid;
  paid_plan uuid;
begin
  select i.id into invite from public.invitations i where i.business_id = a;
  select p.id into paid_plan from public.plans p where not p.is_free limit 1;
  perform pg_temp.act_as(1);

  perform pg_temp.ok((select count(*) from public.superadmin_businesses() s where s.id = a and s.suspended_at is null) = 1,
    'superadmin lists businesses');
  got := public.superadmin_business(a);
  perform pg_temp.ok(jsonb_array_length(got -> 'staff') = 6 and jsonb_array_length(got -> 'products') = 1, 'superadmin reads one business');
  perform pg_temp.ok(got::text !~ 'testplatformcode|pin_hash|token_hash', 'no table code or hash is returned');
  got := public.superadmin_sales(a, today, today);
  perform pg_temp.ok((got ->> 'total')::int = 900 and (got ->> 'count')::int = 1, 'superadmin reads sales');
  perform pg_temp.ok((got -> 'items' -> 0 ->> 'total')::int = 900, 'item totals take off the discount');
  -- No table policy lets the superadmin in.
  perform pg_temp.ok((select count(*) from public.orders) = 0 and (select count(*) from public.products) = 0,
    'superadmin reads no rows directly');

  perform public.superadmin_set_config(a, '{coffee,bar}', '{recipes,kitchen,reception,tables,digital_menu}');
  perform public.superadmin_set_profile(a, 'TEST Cafe A2', 'TEST Branch', '0780000000', 'TEST street');
  perform public.superadmin_save_product(a, 'TEST-p1', 'TEST Coffee', 1100, true);
  perform public.superadmin_save_stock(a, 'TEST-s1', 'TEST Beans', 5);
  perform public.superadmin_set_role(a, spare, 'waiter');
  perform pg_temp.refused(format('select public.superadmin_set_role(%L, %L, ''owner'')', a, spare), 'made an owner', 'making an owner');
  perform pg_temp.refused(format('select public.superadmin_set_role(%L, %L, ''cashier'')', a, owner), 'cannot change', 'changing an owner');
  perform pg_temp.refused(format('select public.superadmin_remove_staff(%L, %L)', a, owner), 'cannot remove', 'removing an owner');
  perform public.superadmin_remove_staff(a, spare);
  perform public.superadmin_cancel_invite(a, invite);
  perform pg_temp.refused(format('select public.superadmin_cancel_invite(%L, %L)', a, invite), 'cannot cancel', 'cancelling twice');
  perform public.set_full_access(a, true);
  perform public.record_payment(a, paid_plan, current_date + 30, 1000);

  perform pg_temp.as_admin();
  perform pg_temp.ok((select name from public.businesses where id = a) = 'TEST Cafe A2', 'profile saved');
  perform pg_temp.ok((select price from public.products where business_id = a and id = 'TEST-p1') = 1100, 'product saved');
  perform pg_temp.ok((select reorder_level from public.stock_levels where business_id = a and stock_id = 'TEST-s1' and location = 'shop') = 5,
    'reorder level saved');
  perform pg_temp.ok((select count(*) from public.business_changes where business_id = a) = 1, 'type change recorded');
  perform pg_temp.ok((select count(*) from public.platform_actions where business_id = a) = 9, 'every change is logged');
end $$;

-- A new invite, to try while suspended.
select pg_temp.act_as(2);
select set_config('test.token', public.create_invite('aaaaaaaa-0000-4000-8000-000000000001', 'cashier'), true);
select pg_temp.as_admin();

-- Suspended ----------------------------------------------------------------

select set_config('test.before', (select concat_ws(',',
  (select count(*) from public.memberships where business_id = 'aaaaaaaa-0000-4000-8000-000000000001'),
  (select count(*) from public.products where business_id = 'aaaaaaaa-0000-4000-8000-000000000001'),
  (select count(*) from public.orders where business_id = 'aaaaaaaa-0000-4000-8000-000000000001'),
  (select count(*) from public.stock_items where business_id = 'aaaaaaaa-0000-4000-8000-000000000001'))), true);

select pg_temp.act_as(1);
select public.superadmin_set_suspended('aaaaaaaa-0000-4000-8000-000000000001', true, 'TEST unpaid');
select pg_temp.ok((select count(*) from public.superadmin_businesses() s
  where s.id = 'aaaaaaaa-0000-4000-8000-000000000001' and s.suspended_at is not null) = 1, 'listed as suspended');
select pg_temp.as_admin();

do $$
declare
  a constant uuid := 'aaaaaaaa-0000-4000-8000-000000000001';
  code constant text := 'testplatformcode';
  chat constant uuid := 'eeeeeeee-0000-4000-8000-000000000001';
  pin constant text := repeat('a', 32) || ':' || repeat('b', 64);
  guest_order_id uuid := 'ffffffff-0000-4000-8000-000000000001';
  token text := current_setting('test.token');
  who int;
  call text;
  touched int;
begin
  -- Customers.
  perform pg_temp.act_as(null);
  foreach call in array array[
    format('select public.guest_menu(%L)', code),
    format('select public.guest_order(%L, gen_random_uuid(), %L)', code, '[{"productId":"TEST-p1","qty":1}]'),
    format('select public.guest_status(%L, array[%L]::uuid[])', code, guest_order_id),
    format('select public.guest_bill(%L, %L)', code, guest_order_id),
    format('select public.guest_call(%L, ''waiter'')', code),
    format('select public.guest_call_waiter(%L, ''waiter'', ''TEST waiter 6'')', code),
    format('select public.guest_waiters(%L)', code),
    format('select public.guest_message(%L, %L, ''TEST'')', code, chat),
    format('select public.guest_messages(%L, %L)', code, chat)
  ] loop
    perform pg_temp.refused(call, 'menu is not available', 'guest while suspended: ' || call);
  end loop;
  perform pg_temp.as_admin();

  perform pg_temp.act_as(9);
  perform pg_temp.refused(format('select public.invite_info(%L)', token), 'suspended', 'invite link while suspended');
  perform pg_temp.refused(format('select public.accept_invite(%L, ''TEST new'', %L)', token, pin), 'suspended', 'joining while suspended');
  perform pg_temp.as_admin();

  -- Staff, every role.
  for who in 2..6 loop
    perform pg_temp.act_as(who);
    perform pg_temp.ok((select count(*) from public.businesses) = 0 and (select count(*) from public.products) = 0
      and (select count(*) from public.orders) = 0 and (select count(*) from public.stock_items) = 0
      and (select count(*) from public.platform_actions) = 0, 'user ' || who || ' reads nothing while suspended');
    -- They can still learn that they are suspended.
    perform pg_temp.ok((public.business_plan(a) ->> 'suspended')::boolean, 'user ' || who || ' is told it is suspended');
    perform pg_temp.ok(public.business_plan(a) ->> 'suspendedReason' = 'TEST unpaid', 'user ' || who || ' is told why');
    update public.products set available = false where business_id = a;
    get diagnostics touched = row_count;
    perform pg_temp.ok(touched = 0, 'user ' || who || ' edits no product');
    update public.orders set print_count = 1 where business_id = a;
    get diagnostics touched = row_count;
    perform pg_temp.ok(touched = 0, 'user ' || who || ' edits no order');

    foreach call in array array[
      format('insert into public.orders (business_id, id, receipt_no, order_no, type, lines, total, method, tendered, cashier, status, prep_status, created_at)
        values (%L, ''TEST-x'', ''TEST-x'', 9, ''counter'', ''[]'', 0, ''cash'', 0, ''TEST'', ''paid'', ''served'', now())', a),
      format('insert into public.stock_movements (business_id, id, stock_id, qty, reason, at) values (%L, ''TEST-x'', ''TEST-s1'', -1, ''sale'', now())', a),
      format('select public.take_payment(%L, ''TEST-o2'', ''cash'')', a),
      format('select public.approve_payment(%L, ''TEST-o2'', true)', a),
      format('select public.decide_guest_order((select %L::uuid), true)', guest_order_id),
      'select public.answer_call(''dddddddd-0000-4000-8000-000000000001'', ''done'')',
      format('select public.reply_message(%L, ''TEST'')', chat),
      'select public.renew_table_code(''cccccccc-0000-4000-8000-000000000001'')',
      format('select public.set_pin(%L, ''TEST'', %L)', a, pin),
      format('select public.staff_list(%L)', a),
      format('select public.staff_overview(%L, ''00000000-0000-4000-8000-000000000004'')', a),
      format('select public.staff_invites(%L)', a),
      format('select public.cancel_invite(%L, gen_random_uuid())', a),
      format('select public.create_invite(%L, ''cashier'')', a),
      format('select public.set_staff_role(%L, ''00000000-0000-4000-8000-000000000004'', ''kitchen'')', a),
      format('select public.remove_staff(%L, ''00000000-0000-4000-8000-000000000004'')', a),
      format('select public.set_business_config(%L, ''{coffee}'', ''{}'')', a),
      format('select public.set_business_profile(%L, ''TEST'', ''TEST'', '''', '''', '''')', a),
      'select public.create_business(''TEST another'', ''TEST'')'
    ] loop
      perform pg_temp.refused(call, 'row-level security|cannot|not your business|only the owner|suspended|has to approve',
        'user ' || who || ' while suspended: ' || call);
    end loop;
    perform pg_temp.as_admin();
  end loop;

  -- Another business carries on.
  perform pg_temp.act_as(8);
  perform pg_temp.ok((select count(*) from public.businesses) = 1, 'business B is unaffected');
  perform pg_temp.as_admin();
end $$;

-- Reactivated --------------------------------------------------------------

select pg_temp.act_as(1);
select public.superadmin_set_suspended('aaaaaaaa-0000-4000-8000-000000000001', false);
select pg_temp.as_admin();

do $$
declare
  a constant uuid := 'aaaaaaaa-0000-4000-8000-000000000001';
  who int;
begin
  perform pg_temp.ok(current_setting('test.before') = concat_ws(',',
    (select count(*) from public.memberships where business_id = a),
    (select count(*) from public.products where business_id = a),
    (select count(*) from public.orders where business_id = a),
    (select count(*) from public.stock_items where business_id = a)), 'suspending deleted nothing');

  for who in 2..6 loop
    perform pg_temp.act_as(who);
    perform pg_temp.ok((select count(*) from public.businesses) = 1 and (select count(*) from public.products) = 1,
      'user ' || who || ' is back');
    perform pg_temp.ok(not (public.business_plan(a) ->> 'suspended')::boolean, 'user ' || who || ' is no longer suspended');
    -- Only the owner (2) and the manager (3) read what the superadmin did.
    perform pg_temp.ok(((select count(*) from public.platform_actions) > 0) = (who in (2, 3)), 'who reads platform_actions: user ' || who);
    perform pg_temp.refused(format('insert into public.platform_actions (business_id, user_id, action) values (%L, gen_random_uuid(), ''TEST'')', a),
      'permission denied', 'user ' || who || ' writing the log');
    perform pg_temp.refused('update public.businesses set suspended_at = null', 'permission denied', 'user ' || who || ' lifting a suspension');
    perform pg_temp.as_admin();
  end loop;

  perform pg_temp.act_as(8);
  perform pg_temp.ok((select count(*) from public.platform_actions) = 0, 'another business reads none of the log');
  perform pg_temp.as_admin();

  perform pg_temp.act_as(null);
  perform pg_temp.refused('select * from public.platform_actions', 'permission denied', 'anon reading the log');
  perform public.guest_menu('testplatformcode');
  perform public.guest_call('testplatformcode', 'waiter');
  perform pg_temp.as_admin();

  perform pg_temp.act_as(9);
  perform public.invite_info(current_setting('test.token'));
  perform public.accept_invite(current_setting('test.token'), 'TEST new', repeat('a', 32) || ':' || repeat('b', 64));
  perform pg_temp.ok((select count(*) from public.products) = 1, 'the invited person joined');
  perform pg_temp.as_admin();
end $$;

rollback;
