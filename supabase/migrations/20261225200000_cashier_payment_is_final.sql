-- A cashier's payment counts at once. Only money a waiter took waits for approval,
-- by a cashier, manager or owner.

create or replace function public.take_payment(target uuid, sale text, pay_method text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  mine public.member_role := private.my_role(target);
  claim public.payment_claims;
  me text;
begin
  if mine is null or mine not in ('owner', 'manager', 'cashier', 'waiter') then
    raise exception 'You cannot take payments';
  end if;
  if pay_method is null or pay_method not in ('cash', 'momo', 'card') then raise exception 'Choose how it was paid'; end if;
  perform 1 from public.orders o where o.business_id = target and o.id = sale and o.status = 'open' for update;
  if not found then raise exception 'That order is already paid or cancelled'; end if;
  select * into claim from public.payment_claims c where c.business_id = target and c.sale_id = sale;
  me := private.staff_name(target);

  if mine <> 'waiter' then
    insert into public.payment_claims as c (business_id, sale_id, method, claimed_by, claimed_name, claimed_role, approved_by, approved_name, approved_at)
    values (target, sale, pay_method, (select auth.uid()), me, mine, (select auth.uid()), me, now())
    on conflict (business_id, sale_id) do update
      set method = excluded.method, approved_by = excluded.approved_by, approved_name = excluded.approved_name, approved_at = now();
    perform private.settle(target, sale, pay_method, coalesce(claim.claimed_name, me));
    return 'paid';
  end if;

  if claim.sale_id is not null then raise exception 'This payment is already waiting to be approved'; end if;
  insert into public.payment_claims (business_id, sale_id, method, claimed_by, claimed_name, claimed_role)
  values (target, sale, pay_method, (select auth.uid()), me, mine);
  return 'waiting';
end;
$$;

create or replace function public.approve_payment(target uuid, sale text, ok boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  mine public.member_role := private.my_role(target);
  claim public.payment_claims;
begin
  if mine is null or mine not in ('owner', 'manager', 'cashier') then
    raise exception 'A cashier has to approve this';
  end if;
  select * into claim from public.payment_claims c
  where c.business_id = target and c.sale_id = sale and c.approved_at is null for update;
  if claim.sale_id is null then raise exception 'There is no payment waiting for that order'; end if;
  if not ok then
    delete from public.payment_claims c where c.business_id = target and c.sale_id = sale;
    return;
  end if;
  update public.payment_claims c set approved_by = (select auth.uid()), approved_name = private.staff_name(target), approved_at = now()
  where c.business_id = target and c.sale_id = sale;
  perform private.settle(target, sale, claim.method, claim.claimed_name);
end;
$$;
