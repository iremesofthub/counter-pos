-- The superadmin's Platform area: see everything about one business, give support, and suspend.
-- Everything goes through functions that check the superadmin; no table policy lets the
-- superadmin in, so a till signed in as them never receives another business's rows.

alter table public.businesses
  add column suspended_at timestamptz,
  add column suspended_reason text not null default '' check (length(suspended_reason) <= 200);

create function private.is_suspended(target uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.businesses b where b.id = target and b.suspended_at is not null);
$$;
revoke all on function private.is_suspended from public, anon, authenticated;

-- A suspended business keeps all its data, but none of its accounts has a role until it is back.
create or replace function private.has_role(target uuid, allowed public.member_role[])
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships m
    join public.businesses b on b.id = m.business_id
    where m.business_id = target and m.user_id = (select auth.uid()) and m.role = any (allowed)
      and b.suspended_at is null
  );
$$;

create or replace function private.my_role(target uuid)
returns public.member_role language sql stable security definer set search_path = '' as $$
  select m.role from public.memberships m
  join public.businesses b on b.id = m.business_id
  where m.business_id = target and m.user_id = (select auth.uid()) and b.suspended_at is null;
$$;

-- Customers of a suspended business cannot order either.
create or replace function private.guest_table(table_code text)
returns public.dining_tables language plpgsql stable security definer set search_path = '' as $$
declare
  t public.dining_tables;
begin
  select * into t from public.dining_tables d where d.code = table_code;
  if t.id is null then raise exception 'This QR code is no longer valid. Ask a waiter for help.'; end if;
  if not private.menu_open(t.business_id) or private.is_suspended(t.business_id) then
    raise exception 'The digital menu is not available right now. Please order with a waiter.';
  end if;
  return t;
end;
$$;

-- The functions below check no role, so suspension is checked in each. ----

-- Nobody joins a suspended business, and its invite links say why.
create function private.guard_suspended_join()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if private.is_suspended(new.business_id) then
    raise exception 'This business is suspended.';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_suspended_join from public, anon, authenticated;
create trigger guard_suspended_join before insert on public.memberships
  for each row execute function private.guard_suspended_join();

create or replace function public.invite_info(token text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  invite public.invitations;
begin
  select * into invite from public.invitations i
  where i.token_hash = private.token_hash(token) and i.used_at is null and i.expires_at > now();
  if invite.id is null then
    raise exception 'This invite link has been used or has expired';
  end if;
  if private.is_suspended(invite.business_id) then
    raise exception 'This business is suspended.';
  end if;
  return (select jsonb_build_object('business', b.name, 'role', invite.role) from public.businesses b where b.id = invite.business_id);
end;
$$;

create or replace function public.set_pin(target uuid, person_name text, pin text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if length(trim(person_name)) = 0 or pin !~ '^[0-9a-f]{32}:[0-9a-f]{64}$' then
    raise exception 'Enter your name and a PIN';
  end if;
  if private.is_suspended(target) then
    raise exception 'This business is suspended.';
  end if;
  update public.memberships set display_name = trim(person_name), pin_hash = pin
  where business_id = target and user_id = (select auth.uid());
  if not found then
    raise exception 'Not your business';
  end if;
end;
$$;

-- Otherwise a suspended account could simply open a new business and carry on.
create or replace function public.create_business(business_name text, branch_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  new_id uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'Sign in first';
  end if;
  if exists (select 1 from public.memberships m where m.user_id = (select auth.uid()) and private.is_suspended(m.business_id)) then
    raise exception 'This business is suspended.';
  end if;
  insert into public.businesses (name) values (business_name) returning id into new_id;
  insert into public.branches (business_id, name) values (new_id, branch_name);
  insert into public.memberships (business_id, user_id, role) values (new_id, (select auth.uid()), 'owner');
  return new_id;
end;
$$;

-- A member of a suspended business must still learn that it is suspended.
create or replace function public.business_plan(target uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  b public.businesses;
  paid public.plans;
  free public.plans;
begin
  if not exists (select 1 from public.memberships m where m.business_id = target and m.user_id = (select auth.uid())) then
    raise exception 'Not your business';
  end if;
  select * into b from public.businesses where id = target;
  select * into paid from public.plans where id = b.plan_id;
  select * into free from public.plans where is_free;
  return jsonb_build_object(
    'fullAccess', b.full_access, 'until', b.paid_until, 'suspended', b.suspended_at is not null,
    'suspendedReason', b.suspended_reason,
    'paid', case when paid.id is null then null else
      jsonb_build_object('name', paid.name, 'features', paid.features, 'multiType', paid.multi_type) end,
    'free', jsonb_build_object('name', free.name, 'features', free.features, 'multiType', free.multi_type));
end;
$$;

-- What the superadmin changed, which the business's owner and managers can read. ----

create table public.platform_actions (
  id bigint generated always as identity primary key,
  business_id uuid not null references public.businesses on delete cascade,
  user_id uuid not null,
  action text not null,
  detail text not null default '',
  at timestamptz not null default now()
);
create index on public.platform_actions (business_id, at);
alter table public.platform_actions enable row level security;
revoke all on public.platform_actions from anon, authenticated;
grant select on public.platform_actions to authenticated;
create policy "managers read" on public.platform_actions for select to authenticated
  using (private.has_role(business_id, '{owner,manager}'));

create function private.require_superadmin()
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_superadmin() then
    raise exception 'Only the superadmin can do this' using errcode = '42501';
  end if;
end;
$$;

create function private.log_action(target uuid, action text, detail text)
returns void language sql security definer set search_path = '' as $$
  insert into public.platform_actions (business_id, user_id, action, detail)
  values (target, (select auth.uid()), action, detail);
$$;

revoke all on function private.require_superadmin, private.log_action from public, anon, authenticated;

-- The two earlier superadmin changes are now written down too. ----

create or replace function public.set_full_access(target uuid, allow boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_superadmin();
  update public.businesses set full_access = allow where id = target;
  if not found then raise exception 'That business does not exist'; end if;
  perform private.log_action(target, case when allow then 'Gave full access' else 'Removed full access' end, '');
end;
$$;

create or replace function public.record_payment(target uuid, plan uuid, until date, amount integer)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_superadmin();
  if until < current_date then
    raise exception 'The paid-until date is already past';
  end if;
  if exists (select 1 from public.plans p where p.id = plan and p.is_free) then
    raise exception 'The free plan needs no payment';
  end if;
  insert into public.subscription_payments (business_id, plan_id, amount, paid_until, recorded_by)
  values (target, plan, amount, until, (select auth.uid()));
  update public.businesses set plan_id = plan, paid_until = until where id = target;
  perform private.log_action(target, 'Recorded a payment', amount || ' RWF, paid to ' || until);
end;
$$;

-- All businesses ----

drop function public.superadmin_businesses();
create function public.superadmin_businesses()
returns table (
  id uuid, name text, types text[], created_at timestamptz, full_access boolean, owner_email text,
  staff bigint, products bigint, stock_items bigint, orders bigint, sales bigint, last_sale timestamptz,
  plan_id uuid, paid_until date, sales_30d bigint, suspended_at timestamptz
) language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_superadmin();
  return query
  select b.id, b.name, b.types, b.created_at, b.full_access,
    (select u.email::text from public.memberships m join auth.users u on u.id = m.user_id
      where m.business_id = b.id and m.role = 'owner' order by u.created_at limit 1),
    (select count(*) from public.memberships m where m.business_id = b.id),
    (select count(*) from public.products p where p.business_id = b.id),
    (select count(*) from public.stock_items s where s.business_id = b.id),
    (select count(*) from public.orders o where o.business_id = b.id and o.status = 'paid'),
    (select coalesce(sum(o.total), 0)::bigint from public.orders o where o.business_id = b.id and o.status = 'paid'),
    (select max(o.created_at) from public.orders o where o.business_id = b.id and o.status = 'paid'),
    b.plan_id, b.paid_until,
    (select coalesce(sum(o.total), 0)::bigint from public.orders o
      where o.business_id = b.id and o.status = 'paid' and o.created_at >= now() - interval '30 days'),
    b.suspended_at
  from public.businesses b
  order by b.created_at;
end;
$$;
revoke all on function public.superadmin_businesses from public, anon;
grant execute on function public.superadmin_businesses to authenticated;

-- One business. PIN hashes, table codes and keys are never included. ----

create function public.superadmin_business(target uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  b public.businesses;
begin
  perform private.require_superadmin();
  select * into b from public.businesses where id = target;
  if b.id is null then raise exception 'That business does not exist'; end if;
  return jsonb_build_object(
    'business', jsonb_build_object(
      'id', b.id, 'name', b.name, 'phone', b.phone, 'address', b.address, 'types', b.types, 'features', b.features,
      'fullAccess', b.full_access, 'planId', b.plan_id, 'paidUntil', b.paid_until, 'createdAt', b.created_at,
      'suspendedAt', b.suspended_at, 'suspendedReason', b.suspended_reason,
      'branch', coalesce((select r.name from public.branches r where r.business_id = target order by r.id limit 1), '')),
    'staff', coalesce((select jsonb_agg(jsonb_build_object(
        'userId', m.user_id, 'name', coalesce(m.display_name, split_part(u.email, '@', 1), u.phone),
        'role', m.role, 'email', u.email, 'phone', u.phone, 'joined', m.created_at, 'lastSignIn', u.last_sign_in_at
      ) order by m.role, m.created_at)
      from public.memberships m join auth.users u on u.id = m.user_id where m.business_id = target), '[]'),
    'invites', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'role', i.role, 'expiresAt', i.expires_at) order by i.expires_at desc)
      from public.invitations i where i.business_id = target and i.used_at is null and i.expires_at > now()), '[]'),
    'tables', coalesce((select jsonb_agg(t.name order by t.name) from public.dining_tables t where t.business_id = target), '[]'),
    'products', coalesce((select jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', p.name, 'category', p.category, 'price', p.price, 'discount', p.discount,
        'available', p.available, 'review', p.review) order by p.category, p.name)
      from public.products p where p.business_id = target), '[]'),
    'stock', coalesce((select jsonb_agg(jsonb_build_object(
        'id', s.id, 'name', s.name, 'unit', s.unit, 'reorderLevel', s.reorder_level,
        'onHand', coalesce((select sum(v.qty) from public.stock_movements v where v.business_id = target and v.stock_id = s.id), 0)
      ) order by s.name)
      from public.stock_items s where s.business_id = target), '[]'),
    'movements', coalesce((select jsonb_agg(row_to_json(x)) from (
        select v.id, v.stock_id as "stockId", v.qty, v.reason, v.location, v.at
        from public.stock_movements v where v.business_id = target order by v.at desc limit 100) x), '[]'),
    'payments', coalesce((select jsonb_agg(jsonb_build_object(
        'id', y.id, 'plan', l.name, 'amount', y.amount, 'paidUntil', y.paid_until, 'at', y.at) order by y.at desc)
      from public.subscription_payments y join public.plans l on l.id = y.plan_id where y.business_id = target), '[]'),
    'activity', coalesce((select jsonb_agg(row_to_json(x)) from (
        select a.at, a.action, a.detail, u.email as by from public.platform_actions a
          left join auth.users u on u.id = a.user_id where a.business_id = target
        union all
        select c.at, (case when c.enabled then 'Switched on ' else 'Switched off ' end) || c.kind, c.key, u.email
          from public.business_changes c left join auth.users u on u.id = c.user_id where c.business_id = target
        order by 1 desc limit 100) x), '[]'));
end;
$$;

-- Sales between two days, counted in Rwanda's time.
create function public.superadmin_sales(target uuid, from_day date, to_day date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  result jsonb;
begin
  perform private.require_superadmin();
  with range as (
    select o.* from public.orders o
    where o.business_id = target
      and (o.created_at at time zone 'Africa/Kigali')::date between from_day and to_day
  ), paid as (
    select * from range where status = 'paid'
  )
  select jsonb_build_object(
    'total', (select coalesce(sum(total), 0) from paid),
    'count', (select count(*) from paid),
    'voided', (select count(*) from range where status = 'void'),
    'methods', coalesce((select jsonb_agg(row_to_json(x)) from (
      select method as name, count(*) as count, sum(total) as total from paid group by method order by 3 desc) x), '[]'),
    'days', coalesce((select jsonb_agg(row_to_json(x)) from (
      select (created_at at time zone 'Africa/Kigali')::date as name, count(*) as count, sum(total) as total
      from paid group by 1 order by 1 desc) x), '[]'),
    'items', coalesce((select jsonb_agg(row_to_json(x)) from (
      select l ->> 'name' as name, sum((l ->> 'qty')::numeric) as count,
        sum((l ->> 'qty')::numeric * ((l ->> 'unitPrice')::numeric - coalesce((l ->> 'discount')::numeric, 0))) as total
      from paid, jsonb_array_elements(paid.lines) l group by 1 order by 3 desc limit 10) x), '[]'),
    'orders', coalesce((select jsonb_agg(row_to_json(x)) from (
      select id, receipt_no as "receiptNo", total, method, status, cashier, created_at as "createdAt", lines
      from range order by created_at desc limit 200) x), '[]')
  ) into result;
  return result;
end;
$$;

-- Support changes ----

create function public.superadmin_set_suspended(target uuid, suspend boolean, reason text default '')
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_superadmin();
  if suspend is null then raise exception 'Say whether to suspend or reactivate'; end if;
  reason := case when suspend then trim(coalesce(reason, '')) else '' end;
  if length(reason) > 200 then raise exception 'Keep the reason under 200 characters'; end if;
  update public.businesses set suspended_at = case when suspend then now() end, suspended_reason = reason
    where id = target;
  if not found then raise exception 'That business does not exist'; end if;
  perform private.log_action(target, case when suspend then 'Suspended the business' else 'Reactivated the business' end, reason);
end;
$$;

-- Owners are left alone, and nobody is made an owner here.
create function public.superadmin_set_role(target uuid, member uuid, new_role public.member_role)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_superadmin();
  if new_role = 'owner' then raise exception 'Nobody can be made an owner here'; end if;
  update public.memberships set role = new_role where business_id = target and user_id = member and role <> 'owner';
  if not found then raise exception 'You cannot change that person'; end if;
  perform private.log_action(target, 'Changed a role',
    (select coalesce(m.display_name, 'A person') from public.memberships m where m.business_id = target and m.user_id = member)
      || ' is now ' || new_role);
end;
$$;

create function public.superadmin_remove_staff(target uuid, member uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  gone public.memberships;
begin
  perform private.require_superadmin();
  delete from public.memberships where business_id = target and user_id = member and role <> 'owner' returning * into gone;
  if gone.user_id is null then raise exception 'You cannot remove that person'; end if;
  perform private.log_action(target, 'Removed a person', coalesce(gone.display_name, 'A person') || ', ' || gone.role);
end;
$$;

create function public.superadmin_cancel_invite(target uuid, invite uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_superadmin();
  update public.invitations i set expires_at = now()
    where i.id = invite and i.business_id = target and i.used_at is null and i.expires_at > now();
  if not found then raise exception 'You cannot cancel that invite'; end if;
  perform private.log_action(target, 'Cancelled an invite', '');
end;
$$;

-- The plan's limit on business types does not apply: this is the person who sells the plans.
create function public.superadmin_set_config(target uuid, new_types text[], new_features text[])
returns void language plpgsql security definer set search_path = '' as $$
declare
  old public.businesses;
  changed integer;
begin
  perform private.require_superadmin();
  select * into old from public.businesses where id = target for update;
  if old.id is null then raise exception 'That business does not exist'; end if;

  insert into public.business_changes (business_id, user_id, kind, key, enabled)
  select target, (select auth.uid()), c.kind, c.key, c.enabled from (
    select 'type' as kind, k as key, true as enabled from unnest(new_types) k where k <> all (old.types)
    union select 'type', k, false from unnest(old.types) k where k <> all (new_types)
    union select 'feature', k, true from unnest(new_features) k where k <> all (old.features)
    union select 'feature', k, false from unnest(old.features) k where k <> all (new_features)
  ) c;
  get diagnostics changed = row_count;

  update public.businesses set types = new_types, features = new_features, config_at = now() where id = target;
  if changed > 0 then
    perform private.log_action(target, 'Changed types and features',
      array_to_string(new_types, ', ') || ' / ' || array_to_string(new_features, ', '));
  end if;
end;
$$;

create function public.superadmin_set_profile(target uuid, business_name text, branch_name text, new_phone text, new_address text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_superadmin();
  if trim(business_name) = '' or trim(branch_name) = '' then
    raise exception 'The business and the branch need a name.';
  end if;
  update public.businesses
    set name = trim(business_name), phone = trim(new_phone), address = trim(new_address), profile_at = now()
    where id = target;
  if not found then raise exception 'That business does not exist'; end if;
  update public.branches set name = trim(branch_name)
    where id = (select id from public.branches where business_id = target order by id limit 1);
  perform private.log_action(target, 'Edited the business profile', trim(business_name));
end;
$$;

create function public.superadmin_save_product(target uuid, product text, new_name text, new_price integer, is_available boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  old public.products;
begin
  perform private.require_superadmin();
  select * into old from public.products where business_id = target and id = product for update;
  if old.id is null then raise exception 'That product does not exist'; end if;
  if trim(new_name) = '' then raise exception 'The product needs a name'; end if;
  update public.products set name = trim(new_name), price = new_price, available = is_available, updated_at = now()
    where business_id = target and id = product;
  perform private.log_action(target, 'Edited a product',
    old.name || ' (' || old.price || ' RWF) is now ' || trim(new_name) || ' (' || new_price || ' RWF)'
      || case when is_available then '' else ', sold out' end);
end;
$$;

create function public.superadmin_save_stock(target uuid, item text, new_name text, new_reorder numeric)
returns void language plpgsql security definer set search_path = '' as $$
declare
  old public.stock_items;
begin
  perform private.require_superadmin();
  select * into old from public.stock_items where business_id = target and id = item for update;
  if old.id is null then raise exception 'That stock item does not exist'; end if;
  if trim(new_name) = '' or new_reorder < 0 then raise exception 'Enter a name and a reorder level of 0 or more'; end if;
  update public.stock_items set name = trim(new_name), reorder_level = new_reorder, updated_at = now()
    where business_id = target and id = item;
  insert into public.stock_levels (business_id, stock_id, location, reorder_level)
  values (target, item, 'shop', new_reorder)
  on conflict (business_id, stock_id, location) do update set reorder_level = excluded.reorder_level, updated_at = now();
  perform private.log_action(target, 'Edited a stock item', old.name || ' is now ' || trim(new_name) || ', reorder at ' || new_reorder);
end;
$$;

revoke all on function public.superadmin_business, public.superadmin_sales, public.superadmin_set_suspended,
  public.superadmin_set_role, public.superadmin_remove_staff, public.superadmin_cancel_invite,
  public.superadmin_set_config, public.superadmin_set_profile, public.superadmin_save_product,
  public.superadmin_save_stock from public, anon;
grant execute on function public.superadmin_business, public.superadmin_sales, public.superadmin_set_suspended,
  public.superadmin_set_role, public.superadmin_remove_staff, public.superadmin_cancel_invite,
  public.superadmin_set_config, public.superadmin_set_profile, public.superadmin_save_product,
  public.superadmin_save_stock to authenticated;
