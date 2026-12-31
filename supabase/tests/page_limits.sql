-- Role tests for 20261231120000_superadmin_page_limits.sql. Run it after the migration, as the
-- database owner. Everything is inside one transaction that rolls back, so it leaves nothing
-- behind. The first failed check stops it with "FAIL: ..."; no error means every check passed.

begin;

create function pg_temp.act_as(n int) returns void language plpgsql as $$
declare
  who text := case when n is null then '' else '00000000-0000-4000-8000-00000000000' || n end;
begin
  perform set_config('request.jwt.claim.sub', who, true);
  perform set_config('request.jwt.claims', case when n is null then '' else json_build_object('sub', who, 'role', 'authenticated')::text end, true);
  perform set_config('role', case when n is null then 'anon' else 'authenticated' end, true);
end $$;

create function pg_temp.as_admin() returns void language sql as $$ select set_config('role', 'none', true); $$;

create function pg_temp.ok(passed boolean, label text) returns void language plpgsql as $$
begin
  if passed is not true then raise exception 'FAIL: %', label; end if;
end $$;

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

-- Users: 1 superadmin, 2 owner of A, 3 manager, 4 cashier, 5 kitchen, 6 waiter, 7 second cashier, 8 owner of B.
insert into auth.users (instance_id, id, aud, role, email)
select '00000000-0000-0000-0000-000000000000', ('00000000-0000-4000-8000-00000000000' || n)::uuid,
  'authenticated', 'authenticated', 'test-pages-' || n || '@example.test'
from generate_series(1, 8) n;
insert into private.superadmins (user_id) values ('00000000-0000-4000-8000-000000000001');
insert into public.businesses (id, name, types, features, full_access) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'TEST Cafe A', '{coffee}', '{tables,digital_menu}', true),
  ('bbbbbbbb-0000-4000-8000-000000000001', 'TEST Cafe B', '{coffee}', '{tables}', true);
insert into public.branches (business_id, name) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'TEST Main'), ('bbbbbbbb-0000-4000-8000-000000000001', 'TEST Main');
insert into public.memberships (business_id, user_id, role, display_name)
select 'aaaaaaaa-0000-4000-8000-000000000001', ('00000000-0000-4000-8000-00000000000' || n)::uuid, r::public.member_role, 'TEST ' || r || ' ' || n
from (values (2, 'owner'), (3, 'manager'), (4, 'cashier'), (5, 'kitchen'), (6, 'waiter'), (7, 'cashier')) v(n, r);
insert into public.memberships (business_id, user_id, role, display_name) values
  ('bbbbbbbb-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000008', 'owner', 'TEST owner B');

do $$
declare
  a constant uuid := 'aaaaaaaa-0000-4000-8000-000000000001';
  manager constant uuid := '00000000-0000-4000-8000-000000000003';
  cashier constant uuid := '00000000-0000-4000-8000-000000000004';
  second constant uuid := '00000000-0000-4000-8000-000000000007';
  product text;
  who int;
  call text;
  add_product constant text := 'insert into public.products (business_id, id, name, category, price) values (''aaaaaaaa-0000-4000-8000-000000000001'', ''TEST-m'', ''TEST m'', ''x'', 1)';
  add_sheet constant text := 'insert into public.close_sheets (business_id, id, closed_at, data) values (''aaaaaaaa-0000-4000-8000-000000000001'', %L, now(), ''{}'')';
begin
  -- Only the superadmin may use the new functions.
  foreach who in array array[2, 3, 4, 5, 6, 8, null]::int[] loop
    perform pg_temp.act_as(who);
    foreach call in array array[
      format('select public.superadmin_page_limits(%L)', a),
      format('select public.superadmin_set_pages(%L, ''cashier'', null, ''{/close}'')', a),
      format('select public.superadmin_add_product(%L, ''TEST x'', ''x'', 1, true)', a)] loop
      perform pg_temp.refused(call, 'Only the superadmin|permission denied', coalesce('user ' || who, 'anon') || ': ' || call);
    end loop;
    if who is not null then
      perform pg_temp.refused('select * from public.page_limits', 'permission denied', 'user ' || who || ' reads limits');
      perform pg_temp.refused('delete from public.page_limits', 'permission denied', 'user ' || who || ' removes limits');
    end if;
    perform pg_temp.as_admin();
  end loop;

  -- Before any limit, everything the role allows still works.
  perform pg_temp.act_as(4);
  execute format(add_sheet, 'TEST-c0');
  perform pg_temp.as_admin();

  perform pg_temp.act_as(1);
  product := public.superadmin_add_product(a, ' TEST Latte ', 'Drinks', 1500, true);
  perform pg_temp.refused(format('select public.superadmin_add_product(%L, ''test latte'', ''x'', 1, true)', a), 'already has a product', 'duplicate name');
  perform pg_temp.refused(format('select public.superadmin_add_product(%L, ''TEST y'', ''x'', -1, true)', a), 'price of 0', 'negative price');
  perform public.superadmin_set_pages(a, 'cashier', null, '{/close,/new-product,/settings/tables}');
  perform public.superadmin_set_pages(a, 'manager', null, '{/menu,/stock,/settings}');
  perform pg_temp.refused(format('select public.superadmin_set_pages(%L, ''cashier'', null, ''{/superadmin}'')', a), 'check constraint', 'unknown page');
  perform pg_temp.refused(format('select public.superadmin_set_pages(%L, null, null, ''{}'')', a), 'role or a person', 'neither');
  perform pg_temp.refused(format('select public.superadmin_set_pages(%L, null, %L, ''{}'')', a, '00000000-0000-4000-8000-000000000008'), 'not in this business', 'outsider');
  perform pg_temp.ok((public.superadmin_page_limits(a) -> 'roles' -> 'cashier') ? '/close', 'role limit is listed');
  perform pg_temp.as_admin();
  perform pg_temp.ok((select name = 'TEST Latte' and price = 1500 from public.products where business_id = a and id = product), 'product added and trimmed');

  -- The role's limit holds on the server.
  perform pg_temp.act_as(4);
  perform pg_temp.refused(format(add_sheet, 'TEST-c1'), 'row-level security', 'cashier closes a day');
  perform pg_temp.refused('insert into public.products (business_id, id, name, category, price, review) values (''aaaaaaaa-0000-4000-8000-000000000001'', ''TEST-r'', ''TEST r'', ''x'', 1, ''pending'')', 'row-level security', 'cashier quick add');
  perform pg_temp.refused('insert into public.dining_tables (business_id, name) values (''aaaaaaaa-0000-4000-8000-000000000001'', ''TEST 9'')', 'row-level security', 'cashier adds a table');
  perform pg_temp.ok((select bool_and(s.hidden @> '{/close}') from public.staff_list(a) s where s.role = 'cashier'), 'staff list carries the limit');
  -- A sale still uploads even with every page gone.
  insert into public.orders (business_id, id, receipt_no, order_no, type, lines, total, method, tendered, cashier, status, prep_status, created_at)
  values (a, 'TEST-o1', 'TEST-1', 1, 'counter', '[]', 0, 'cash', 0, 'TEST', 'paid', 'served', now());
  perform pg_temp.as_admin();

  perform pg_temp.act_as(3);
  perform pg_temp.refused(add_product, 'row-level security', 'manager adds a product');
  perform pg_temp.refused(format('update public.products set price = 2 where business_id = %L', a), 'row-level security', 'manager edits a product');
  perform pg_temp.refused('insert into public.stock_items (business_id, id, name, unit) values (''aaaaaaaa-0000-4000-8000-000000000001'', ''TEST-s'', ''TEST s'', ''kg'')', 'row-level security', 'manager adds stock');
  perform pg_temp.refused(format('select public.create_invite(%L, ''cashier'')', a), 'switched off', 'manager invites');
  perform pg_temp.refused(format('select public.set_staff_role(%L, %L, ''waiter'')', a, second), 'switched off', 'manager changes a role');
  perform pg_temp.refused(format('select public.remove_staff(%L, %L)', a, second), 'switched off', 'manager removes staff');
  perform pg_temp.as_admin();

  -- The owner has no limit.
  perform pg_temp.act_as(2);
  execute add_product;
  perform public.create_invite(a, 'cashier');
  perform pg_temp.as_admin();

  -- A person's own setting replaces the role's.
  perform pg_temp.act_as(1);
  perform public.superadmin_set_pages(a, null, cashier, '{}');
  perform pg_temp.as_admin();
  perform pg_temp.act_as(4);
  execute format(add_sheet, 'TEST-c2');
  perform pg_temp.as_admin();
  perform pg_temp.act_as(7);
  perform pg_temp.refused(format(add_sheet, 'TEST-c3'), 'row-level security', 'the other cashier is still limited');
  perform pg_temp.as_admin();

  -- Removing the settings puts everything back.
  perform pg_temp.act_as(1);
  perform public.superadmin_set_pages(a, null, cashier, null);
  perform public.superadmin_set_pages(a, 'cashier', null, '{}');
  perform public.superadmin_set_pages(a, 'manager', null, null);
  perform pg_temp.as_admin();
  perform pg_temp.ok(not exists (select 1 from public.page_limits where business_id = a), 'limits removed');
  perform pg_temp.act_as(4);
  execute format(add_sheet, 'TEST-c4');
  perform pg_temp.as_admin();
  perform pg_temp.act_as(3);
  execute format('update public.products set price = 3 where business_id = %L', a);
  perform pg_temp.as_admin();
end $$;

rollback;
