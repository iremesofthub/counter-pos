-- Who may add stock. Runs on the TEST business and always ends in an exception, so nothing is kept.
-- The message is the result: every line should say ok.
do $test$
declare
  biz constant uuid := '3c55e261-b870-4f72-a532-6b23c7e01150';
  other uuid := (select id from public.businesses where name = 'Retreat Cafe');
  cashier constant uuid := '699cfbba-3a6c-48ed-89f5-97f930a0c26c';
  cashier2 constant uuid := 'd3c8f0a5-0180-41e0-aa68-cd7792eb9ac4';
  manager constant uuid := 'e6b9d4d9-4776-4e7c-9a8a-90e2c302d2f4';
  kitchen constant uuid := '5564991d-8376-4d4b-9ab0-fcee15b63d3f';
  waiter constant uuid := '22e4bab1-7fc4-4ff9-959b-62b2f8f4dc97';
  old_item text := (select id from public.stock_items where business_id = '3c55e261-b870-4f72-a532-6b23c7e01150' limit 1);
  report text := '';
  step record;
  worked boolean;
begin
  for step in
    select * from (values
      (1, cashier, false, 'cashier without access adds stock', format($q$insert into public.stock_items (business_id,id,name,unit,reorder_level,added_by) values (%L,'T-a','TEST a','pc',0,'x')$q$, biz)),
      (2, cashier, false, 'cashier gives herself access', format($q$select public.set_stock_access(%L,%L,true)$q$, biz, cashier)),
      (3, cashier, false, 'cashier edits memberships', format($q$do $$begin update public.memberships set stock_access = true where user_id = %L; if not found then raise 'none'; end if; end$$$q$, cashier)),
      (4, kitchen, false, 'kitchen gives access', format($q$select public.set_stock_access(%L,%L,true)$q$, biz, cashier)),
      (5, manager, false, 'manager gives a waiter access', format($q$select public.set_stock_access(%L,%L,true)$q$, biz, waiter)),
      (6, manager, false, 'manager gives access in another business', format($q$select public.set_stock_access(%L,%L,true)$q$, other, cashier)),
      (7, manager, true, 'manager gives cashier access', format($q$select public.set_stock_access(%L,%L,true)$q$, biz, cashier)),
      (8, cashier, false, 'item without her name', format($q$insert into public.stock_items (business_id,id,name,unit,reorder_level) values (%L,'T-b','TEST b','pc',0)$q$, biz)),
      (9, cashier, true, 'adds an item', format($q$insert into public.stock_items (business_id,id,name,unit,reorder_level,added_by) values (%L,'T-c','TEST c','pc',0,'x') on conflict do nothing$q$, biz)),
      (10, cashier, true, 'adds its level', format($q$insert into public.stock_levels (business_id,stock_id,location,reorder_level) values (%L,'T-c','shop',0) on conflict do nothing$q$, biz)),
      (11, cashier, false, 'negative starting quantity', format($q$insert into public.stock_movements (business_id,id,stock_id,qty,reason,ref,at,location) values (%L,'T-m0','T-c',-1,'opening','',now(),'shop')$q$, biz)),
      (12, cashier, true, 'starting quantity', format($q$insert into public.stock_movements (business_id,id,stock_id,qty,reason,ref,at,location) values (%L,'T-m1','T-c',5,'opening','',now(),'shop') on conflict do nothing$q$, biz)),
      (13, cashier, false, 'second starting quantity', format($q$insert into public.stock_movements (business_id,id,stock_id,qty,reason,ref,at,location) values (%L,'T-m2','T-c',5,'opening','',now(),'shop')$q$, biz)),
      (14, cashier, false, 'opening on old stock', format($q$insert into public.stock_movements (business_id,id,stock_id,qty,reason,ref,at,location) values (%L,'T-m3',%L,5,'opening','',now(),'shop')$q$, biz, old_item)),
      (15, cashier, false, 'correction', format($q$insert into public.stock_movements (business_id,id,stock_id,qty,reason,ref,at,location) values (%L,'T-m4','T-c',-5,'correction','',now(),'shop')$q$, biz)),
      (16, cashier, false, 'edits the item', $q$do $$begin update public.stock_items set name = 'TEST z' where id = 'T-c'; if not found then raise 'none'; end if; end$$$q$),
      (17, cashier, true, 'menu item with photo and stock link', format($q$insert into public.products (business_id,id,name,category,price,options,recipe,available,prepared,review,added_by,image) values (%L,'T-p','TEST p','Drinks',500,'[]','[{"stockId":"T-c","qty":1}]',true,false,'pending','x','data:image/webp;base64,AA==')$q$, biz)),
      (18, cashier2, true, 'no access: menu item with photo', format($q$insert into public.products (business_id,id,name,category,price,options,recipe,available,prepared,review,added_by,image) values (%L,'T-q','TEST q','Drinks',500,'[]','[]',true,false,'pending','x','data:image/webp;base64,AA==')$q$, biz)),
      (19, cashier2, false, 'no access: stock link', format($q$insert into public.products (business_id,id,name,category,price,options,recipe,available,prepared,review,added_by) values (%L,'T-r','TEST r','Drinks',500,'[]','[{"stockId":"T-c","qty":1}]',true,false,'pending','x')$q$, biz)),
      (20, cashier2, false, 'no access: adds stock', format($q$insert into public.stock_items (business_id,id,name,unit,reorder_level,added_by) values (%L,'T-d','TEST d','pc',0,'x')$q$, biz)),
      (21, waiter, false, 'waiter adds stock', format($q$insert into public.stock_items (business_id,id,name,unit,reorder_level,added_by) values (%L,'T-e','TEST e','pc',0,'x')$q$, biz)),
      (22, cashier, false, 'another business', format($q$insert into public.stock_items (business_id,id,name,unit,reorder_level,added_by) values (%L,'T-f','TEST f','pc',0,'x')$q$, other)),
      (23, manager, true, 'manager takes access away', format($q$select public.set_stock_access(%L,%L,false)$q$, biz, cashier)),
      (24, cashier, false, 'after it is taken away', format($q$insert into public.stock_items (business_id,id,name,unit,reorder_level,added_by) values (%L,'T-g','TEST g','pc',0,'x')$q$, biz))
    ) as t(n, who, allowed, what, sql)
    order by n
  loop
    perform set_config('request.jwt.claims', json_build_object('sub', step.who, 'role', 'authenticated')::text, true);
    set local role authenticated;
    begin
      execute step.sql;
      worked := true;
    exception when others then
      worked := false;
      if step.allowed then report := report || format('  (%s: %s)', step.n, sqlerrm); end if;
    end;
    reset role;
    report := report || format(E'\n%s %s %s: %s', case when worked = step.allowed then 'ok  ' else 'FAIL' end,
      step.n, step.what, case when worked then 'allowed' else 'refused' end);
  end loop;
  raise exception 'RESULT %', report;
end;
$test$;
