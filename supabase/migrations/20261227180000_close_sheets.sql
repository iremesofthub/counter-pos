-- The cashier's close-of-day stock sheet (owner, 27 Dec 2026). A submitted sheet is a record:
-- there is no update or delete, and it moves no stock.
create table public.close_sheets (
  business_id uuid not null references public.businesses on delete cascade,
  id text not null,
  closed_at timestamptz not null,
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  primary key (business_id, id)
);
alter table public.close_sheets enable row level security;
revoke all on public.close_sheets from anon, authenticated;
grant select, insert on public.close_sheets to authenticated;

create policy "till and admins read" on public.close_sheets for select to authenticated
  using (private.has_role(business_id, '{owner,manager,cashier}'));
-- Only the cashier counts and submits; owners and managers look.
create policy "cashier submits" on public.close_sheets for insert to authenticated
  with check (private.has_role(business_id, '{cashier}'));
