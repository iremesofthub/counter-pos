-- A draft can be a loan (owner, 27 Dec 2026): the goods have left and the money is owed. The app
-- takes the stock as cashier 'sale' movements, so only a cashier makes or removes a loan.
alter table public.drafts add column loan boolean not null default false;

drop policy "till saves" on public.drafts;
create policy "till saves" on public.drafts for insert to authenticated
  with check (private.has_role(business_id, case when loan then '{cashier}'::public.member_role[] else '{cashier,waiter}'::public.member_role[] end));

drop policy "till removes" on public.drafts;
create policy "till removes" on public.drafts for delete to authenticated
  using (private.has_role(business_id, case when loan then '{cashier}'::public.member_role[] else '{cashier,waiter}'::public.member_role[] end));
