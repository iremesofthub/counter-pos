alter table public.orders add column synced_at timestamptz not null default now();
alter table public.stock_movements add column synced_at timestamptz not null default now();
create index on public.orders (business_id, synced_at);
create index on public.stock_movements (business_id, synced_at);

-- synced_at is when the server last saw the row, so devices can fetch only what is new.
create or replace function private.guard_order_update()
returns trigger language plpgsql set search_path = '' as $$
begin
  if (to_jsonb(new) - array['status', 'prep_status', 'print_count', 'synced_at'])
     is distinct from (to_jsonb(old) - array['status', 'prep_status', 'print_count', 'synced_at']) then
    raise exception 'A recorded sale cannot be edited';
  end if;
  if new.status is distinct from old.status then
    if old.status = 'void' then raise exception 'A void cannot be undone'; end if;
    if not private.has_role(old.business_id, array['owner', 'manager']::public.member_role[]) then
      raise exception 'Only an owner or manager can void a sale';
    end if;
  end if;
  new.synced_at := now();
  return new;
end;
$$;
