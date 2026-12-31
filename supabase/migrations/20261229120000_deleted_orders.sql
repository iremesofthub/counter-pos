-- An order removed from the database must also leave every till. Devices only download rows that
-- exist, so each removal is noted here for them to read.
-- No foreign key to businesses: removing a business removes its orders, which writes here.
create table public.deleted_orders (
  id text not null,
  business_id uuid not null,
  deleted_at timestamptz not null default now(),
  primary key (business_id, id)
);
alter table public.deleted_orders enable row level security;
create policy "members read" on public.deleted_orders for select to authenticated using (private.is_member(business_id));
-- Written only by the trigger: nobody signed in can add to it, which would erase orders from tills.
revoke all on public.deleted_orders from anon, authenticated;
grant select on public.deleted_orders to authenticated;

create function private.note_deleted_order()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.deleted_orders (id, business_id) values (old.id, old.business_id)
  on conflict (business_id, id) do update set deleted_at = now();
  return null;
end;
$$;
revoke all on function private.note_deleted_order from public, anon, authenticated;
create trigger note_deleted after delete on public.orders for each row execute function private.note_deleted_order();

-- An order put back is no longer deleted.
create function private.forget_deleted_order()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.deleted_orders where business_id = new.business_id and id = new.id;
  return null;
end;
$$;
revoke all on function private.forget_deleted_order from public, anon, authenticated;
create trigger forget_deleted after insert on public.orders for each row execute function private.forget_deleted_order();

-- The one order removed before this existed (56CF-000029), so tills that still hold it drop it.
insert into public.deleted_orders (id, business_id)
select 'dfb9d77d-b812-47d8-8dbf-7a3656608296', id from public.businesses where id = '29650b68-92cb-42b4-979e-d93988f22540';
