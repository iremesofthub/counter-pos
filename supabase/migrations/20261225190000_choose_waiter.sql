-- A customer can ask for a particular waiter. The call still reaches every waiter,
-- so no table is left waiting when that person is busy or gone home.
alter table public.table_calls add column if not exists wanted text;

-- The names a customer can choose from: first names on the staff list, nothing else.
create or replace function public.guest_waiters(table_code text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  t public.dining_tables := private.guest_table(table_code);
begin
  return coalesce((
    select jsonb_agg(m.display_name order by m.display_name)
    from public.memberships m
    where m.business_id = t.business_id and m.role = 'waiter' and coalesce(m.display_name, '') <> ''
  ), '[]'::jsonb);
end;
$$;

-- The same call as guest_call, with its limits, plus who was asked for.
create or replace function public.guest_call_waiter(table_code text, call_kind text, waiter text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  t public.dining_tables := private.guest_table(table_code);
begin
  perform public.guest_call(table_code, call_kind);
  update public.table_calls c set wanted = waiter
  where c.table_id = t.id and c.status = 'new' and c.wanted is null
    and exists (select 1 from public.memberships m
                where m.business_id = t.business_id and m.role = 'waiter' and m.display_name = waiter);
end;
$$;

revoke all on function public.guest_waiters, public.guest_call_waiter from public, anon, authenticated;
grant execute on function public.guest_waiters, public.guest_call_waiter to anon, authenticated;
