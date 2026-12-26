-- Close Day: the count, cash and expenses that end a trading day (owner, 26 Dec 2026).
-- A close is written once and never edited: there is no update or delete policy.
create table public.day_closes (
  business_id uuid not null references public.businesses (id) on delete cascade,
  id text not null,
  closed_at timestamptz not null,
  data jsonb not null,
  synced_at timestamptz not null default now(),
  primary key (business_id, id)
);
alter table public.day_closes enable row level security;
revoke all on public.day_closes from anon, authenticated;
grant select, insert on public.day_closes to authenticated;
create policy "till staff read" on public.day_closes for select to authenticated
  using (private.has_role(business_id, '{owner,manager,cashier}'));
create policy "till staff close" on public.day_closes for insert to authenticated
  with check (private.has_role(business_id, '{owner,manager,cashier}'));

-- Drinks given free are their own cause of loss.
alter table public.stock_movements drop constraint stock_movements_tag_check;
alter table public.stock_movements add constraint stock_movements_tag_check
  check (tag is null or tag in ('expired', 'damaged', 'spilled', 'complimentary', 'other'));

-- A cashier closing the day records what was broken or given free, and the count's difference.
drop policy "staff add" on public.stock_movements;
create policy "staff add" on public.stock_movements for insert to authenticated with check (
  private.has_role(business_id, '{owner,manager}')
  or (private.has_role(business_id, '{cashier}')
      and (reason = 'sale' or (reason in ('correction', 'wastage') and ref like 'close:%')))
);
