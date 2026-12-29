-- Who may save and read a Close day sheet that carries the menu (data.menu).
-- Run as the database owner (SQL editor, or psql -v ON_ERROR_STOP=1 -f). Everything is inside one
-- transaction that rolls back, so it leaves nothing behind and no email is sent (the fixture
-- businesses have no report address). The first failed check stops it with "FAIL: ...".

begin;

-- Sign in as one of the test users; null is a signed-out visitor.
create function pg_temp.act_as(n int) returns void language plpgsql as $$
declare
  who text := case when n is null then '' else '00000000-0000-4000-8000-0000000001' || lpad(n::text, 2, '0') end;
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
  perform set_config('test.passed', (coalesce(nullif(current_setting('test.passed', true), ''), '0')::int + 1)::text, true);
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
  perform pg_temp.ok(true, label);
end $$;

create function pg_temp.menu_data() returns jsonb language sql as $$
  select '{"date":"2026-12-28","by":"TEST","rows":[],
    "menu":{"rows":[{"productId":"TEST-p1","name":"TEST Chapati","qty":3,"price":500,"amount":1500,"loan":1,"owed":500,"remarks":"Loan"}],
            "money":{"cash":1000,"momo":0,"card":0,"loan":500}}}'::jsonb;
$$;

-- An insert of a menu sheet into business A ('a...') or B ('b...'), as SQL text.
create function pg_temp.save(business char, id text) returns text language sql as $$
  select format('insert into public.close_sheets (business_id, id, closed_at, data) values (%L, %L, now(), pg_temp.menu_data())',
    repeat(business, 8) || '-0000-4000-8000-000000000101', id);
$$;

-- Fixtures: 1 superadmin, 2 owner of A, 3 manager, 4 cashier, 5 kitchen, 6 waiter,
--           7 owner of B, 8 cashier of B, 9 signed in but works nowhere.
insert into auth.users (instance_id, id, aud, role, email)
select '00000000-0000-0000-0000-000000000000', ('00000000-0000-4000-8000-0000000001' || lpad(n::text, 2, '0'))::uuid,
  'authenticated', 'authenticated', 'test-closemenu-' || n || '@example.test'
from generate_series(1, 9) n;

insert into private.superadmins (user_id) values ('00000000-0000-4000-8000-000000000101');

insert into public.businesses (id, name, types, features, full_access) values
  ('aaaaaaaa-0000-4000-8000-000000000101', 'TEST Menu A', '{coffee}', '{tables}', true),
  ('bbbbbbbb-0000-4000-8000-000000000101', 'TEST Menu B', '{coffee}', '{tables}', true);

insert into public.memberships (business_id, user_id, role, display_name)
select (repeat(b, 8) || '-0000-4000-8000-000000000101')::uuid, ('00000000-0000-4000-8000-0000000001' || lpad(n::text, 2, '0'))::uuid,
  r::public.member_role, 'TEST ' || r || ' ' || n
from (values ('a', 2, 'owner'), ('a', 3, 'manager'), ('a', 4, 'cashier'), ('a', 5, 'kitchen'), ('a', 6, 'waiter'),
  ('b', 7, 'owner'), ('b', 8, 'cashier')) v(b, n, r);

-- Saving -------------------------------------------------------------------
do $$
declare
  n int;
  denied constant text := 'row-level security|permission denied';
begin
  perform pg_temp.act_as(4);
  execute pg_temp.save('a', 'TEST-menu');
  perform pg_temp.ok((select data = pg_temp.menu_data() from public.close_sheets where id = 'TEST-menu'), 'cashier saves and reads back data.menu unchanged');
  perform pg_temp.refused(pg_temp.save('b', 'TEST-cross'), denied, 'cashier of A saving into B');

  foreach n in array array[1, 2, 3, 5, 6, 7, 8, 9] loop
    perform pg_temp.act_as(n);
    perform pg_temp.refused(pg_temp.save('a', 'TEST-no' || n), denied, 'user ' || n || ' saving into A');
  end loop;
  perform pg_temp.act_as(null);
  perform pg_temp.refused(pg_temp.save('a', 'TEST-anon'), denied, 'signed-out save');

  perform pg_temp.act_as(8);
  execute pg_temp.save('b', 'TEST-menu-b');
  perform pg_temp.ok((select count(*) = 1 from public.close_sheets where id like 'TEST-menu%'), 'cashier of B saves in B and sees only B');
end $$;

-- Reading ------------------------------------------------------------------
do $$
declare
  n int;
  a constant text := 'select count(*) from public.close_sheets where business_id = ''aaaaaaaa-0000-4000-8000-000000000101''';
  seen bigint;
begin
  foreach n in array array[2, 3, 4] loop
    perform pg_temp.act_as(n);
    execute a into seen;
    perform pg_temp.ok(seen = 1, 'user ' || n || ' reads the sheet of A');
  end loop;
  foreach n in array array[1, 5, 6, 7, 8, 9] loop
    perform pg_temp.act_as(n);
    execute a into seen;
    perform pg_temp.ok(seen = 0, 'user ' || n || ' sees nothing of A in the table');
  end loop;
  perform pg_temp.act_as(null);
  perform pg_temp.refused(a, 'permission denied', 'signed-out read');
end $$;

-- A saved sheet cannot be changed ------------------------------------------
do $$
declare
  n int;
begin
  foreach n in array array[1, 2, 3, 4, 5, 6] loop
    perform pg_temp.act_as(n);
    perform pg_temp.refused('update public.close_sheets set data = data - ''menu'' where id = ''TEST-menu''', 'permission denied', 'user ' || n || ' update');
    perform pg_temp.refused('delete from public.close_sheets where id = ''TEST-menu''', 'permission denied', 'user ' || n || ' delete');
  end loop;
  perform pg_temp.act_as(4);
  perform pg_temp.refused(pg_temp.save('a', 'TEST-menu') || ' on conflict (business_id, id) do update set data = excluded.data',
    'permission denied', 'cashier overwriting by upsert');
  perform pg_temp.refused('insert into public.close_sheets values (''aaaaaaaa-0000-4000-8000-000000000101'', ''TEST-list'', now(), ''[]'')',
    'check constraint', 'data that is not an object');
end $$;

-- Superadmin and suspension ------------------------------------------------
do $$
declare
  n int;
  call constant text := 'select public.superadmin_close_sheets(''aaaaaaaa-0000-4000-8000-000000000101'')';
begin
  perform pg_temp.act_as(1);
  perform pg_temp.ok(public.superadmin_close_sheets('aaaaaaaa-0000-4000-8000-000000000101') -> 'sheets' -> 0 -> 'data' = pg_temp.menu_data(),
    'superadmin reads data.menu');
  foreach n in array array[2, 3, 4, 5, 6, 7, 9] loop
    perform pg_temp.act_as(n);
    perform pg_temp.refused(call, 'superadmin', 'user ' || n || ' calling superadmin_close_sheets');
  end loop;
  perform pg_temp.act_as(null);
  perform pg_temp.refused(call, 'permission denied', 'signed-out superadmin_close_sheets');

  perform pg_temp.as_admin();
  update public.businesses set suspended_at = now() where id = 'aaaaaaaa-0000-4000-8000-000000000101';
  perform pg_temp.act_as(4);
  perform pg_temp.refused(pg_temp.save('a', 'TEST-suspended'), 'row-level security', 'cashier of a suspended business saving');
end $$;

select pg_temp.as_admin();
select current_setting('test.passed') as checks_passed;

rollback;
