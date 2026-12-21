-- Subscriptions. The superadmin defines the plans and records payments by hand.
-- A business with no running paid plan is on the one free plan, which never ends.

create table public.plans (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(trim(name)) > 0),
  monthly_price integer check (monthly_price >= 0),
  features text[] not null default '{}' check (features <@ array['recipes', 'kitchen', 'reception', 'tables']),
  multi_type boolean not null default false,
  is_free boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index one_free_plan on public.plans (is_free) where is_free;
alter table public.plans enable row level security;
revoke all on public.plans from anon, authenticated;
grant select on public.plans to authenticated;
create policy "signed in read" on public.plans for select to authenticated using (true);

insert into public.plans (name, monthly_price, features, multi_type, is_free) values
  ('Free forever', 0, '{}', false, true),
  ('Paid', null, '{recipes,kitchen,reception,tables}', true, false);

alter table public.businesses
  add column plan_id uuid references public.plans,
  add column paid_until date;

-- Money records: written and read only through the functions below.
create table public.subscription_payments (
  id bigint generated always as identity primary key,
  business_id uuid not null references public.businesses on delete cascade,
  plan_id uuid not null references public.plans,
  amount integer not null check (amount >= 0),
  paid_until date not null,
  recorded_by uuid not null,
  at timestamptz not null default now()
);
create index on public.subscription_payments (business_id, at);
alter table public.subscription_payments enable row level security;
revoke all on public.subscription_payments from anon, authenticated;

create function public.save_plan(target uuid, plan_name text, price integer, plan_features text[], many_types boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_superadmin() then
    raise exception 'Only the superadmin can change plans';
  end if;
  if 'reception' = any (plan_features) and not 'kitchen' = any (plan_features) then
    raise exception 'The reception display needs food and drink preparation';
  end if;
  if target is null then
    insert into public.plans (name, monthly_price, features, multi_type) values (trim(plan_name), price, plan_features, many_types);
  else
    update public.plans set name = trim(plan_name), monthly_price = case when is_free then 0 else price end,
      features = plan_features, multi_type = many_types where id = target;
  end if;
end;
$$;

create function public.record_payment(target uuid, plan uuid, until date, amount integer)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_superadmin() then
    raise exception 'Only the superadmin can record a payment';
  end if;
  if until < current_date then
    raise exception 'The paid-until date is already past';
  end if;
  if exists (select 1 from public.plans p where p.id = plan and p.is_free) then
    raise exception 'The free plan needs no payment';
  end if;
  insert into public.subscription_payments (business_id, plan_id, amount, paid_until, recorded_by)
  values (target, plan, amount, until, (select auth.uid()));
  update public.businesses set plan_id = plan, paid_until = until where id = target;
end;
$$;

-- What a business's members need to know, also to decide offline when it runs out.
create function public.business_plan(target uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  b public.businesses;
  paid public.plans;
  free public.plans;
begin
  if not private.is_member(target) then
    raise exception 'Not your business';
  end if;
  select * into b from public.businesses where id = target;
  select * into paid from public.plans where id = b.plan_id;
  select * into free from public.plans where is_free;
  return jsonb_build_object(
    'fullAccess', b.full_access, 'until', b.paid_until,
    'paid', case when paid.id is null then null else
      jsonb_build_object('name', paid.name, 'features', paid.features, 'multiType', paid.multi_type) end,
    'free', jsonb_build_object('name', free.name, 'features', free.features, 'multiType', free.multi_type));
end;
$$;

revoke all on function public.save_plan, public.record_payment, public.business_plan from public, anon;
grant execute on function public.save_plan, public.record_payment, public.business_plan to authenticated;

-- As before, plus: adding a second business type needs a plan that allows it.
create or replace function public.set_business_config(target uuid, new_types text[], new_features text[])
returns void language plpgsql security definer set search_path = '' as $$
declare
  old public.businesses;
begin
  if not private.has_role(target, '{owner}') then
    raise exception 'Only the owner can change business types and features';
  end if;
  select * into old from public.businesses where id = target for update;

  if cardinality(new_types) > 1 and cardinality(new_types) > cardinality(old.types) and not old.full_access
    and not coalesce(
      (select p.multi_type from public.plans p where p.id = old.plan_id and old.paid_until >= current_date),
      (select p.multi_type from public.plans p where p.is_free)) then
    raise exception 'Your plan allows one business type';
  end if;

  insert into public.business_changes (business_id, user_id, kind, key, enabled)
  select target, (select auth.uid()), c.kind, c.key, c.enabled from (
    select 'type' as kind, k as key, true as enabled from unnest(new_types) k where k <> all (old.types)
    union select 'type', k, false from unnest(old.types) k where k <> all (new_types)
    union select 'feature', k, true from unnest(new_features) k where k <> all (old.features)
    union select 'feature', k, false from unnest(old.features) k where k <> all (new_features)
  ) c;

  update public.businesses set types = new_types, features = new_features, config_at = now() where id = target;
end;
$$;

drop function public.superadmin_businesses();
create function public.superadmin_businesses()
returns table (
  id uuid, name text, types text[], created_at timestamptz, full_access boolean, owner_email text,
  staff bigint, products bigint, stock_items bigint, orders bigint, sales bigint, last_sale timestamptz,
  plan_id uuid, paid_until date
) language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_superadmin() then
    raise exception 'Only the superadmin can see all businesses';
  end if;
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
    b.plan_id, b.paid_until
  from public.businesses b
  order by b.created_at;
end;
$$;
revoke all on function public.superadmin_businesses from public, anon;
grant execute on function public.superadmin_businesses to authenticated;
