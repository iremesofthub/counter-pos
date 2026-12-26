-- The cashier creates and arranges tables, alongside the owner and manager (owner's decision, 26 Dec 2026).
-- Menu settings stay with the owner and manager.
alter policy "managers add" on public.dining_tables with check (private.has_role(business_id, '{owner,manager,cashier}'));
alter policy "managers edit" on public.dining_tables
  using (private.has_role(business_id, '{owner,manager,cashier}')) with check (private.has_role(business_id, '{owner,manager,cashier}'));
alter policy "managers remove" on public.dining_tables using (private.has_role(business_id, '{owner,manager,cashier}'));

create or replace function public.renew_table_code(target uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  fresh text := replace(gen_random_uuid()::text, '-', '');
begin
  update public.dining_tables t set code = fresh
  where t.id = target and private.has_role(t.business_id, '{owner,manager,cashier}');
  if not found then raise exception 'You cannot change that table'; end if;
  return fresh;
end;
$$;
