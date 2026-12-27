-- Orders set aside before payment, shared between a business's devices. A draft is not a sale:
-- it takes no order number and moves no stock, and it is deleted once opened again or thrown away.
create table public.drafts (
  business_id uuid not null references public.businesses on delete cascade,
  id text not null,
  lines jsonb not null check (jsonb_typeof(lines) = 'array'),
  type text not null check (type in ('dine-in', 'takeaway', 'counter')),
  table_no text not null default '',
  note text not null default '',
  discount integer not null default 0 check (discount >= 0),
  saved_by text not null default '',
  saved_at timestamptz not null,
  primary key (business_id, id)
);
alter table public.drafts enable row level security;
revoke all on public.drafts from anon, authenticated;
grant select, insert, delete on public.drafts to authenticated;

create policy "serving staff read" on public.drafts for select to authenticated
  using (private.has_role(business_id, '{owner,manager,cashier,waiter}'));
-- Only the people who work the till make and remove drafts; owners and managers look.
create policy "till saves" on public.drafts for insert to authenticated
  with check (private.has_role(business_id, '{cashier,waiter}'));
create policy "till removes" on public.drafts for delete to authenticated
  using (private.has_role(business_id, '{cashier,waiter}'));
