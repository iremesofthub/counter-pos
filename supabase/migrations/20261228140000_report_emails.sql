-- A cashier's own address for the Close day report, set on their Profile page. Everyone writes only their
-- own row; the stock-email function sends to the rows of people who are cashiers.
create table public.report_emails (
  business_id uuid not null,
  user_id uuid not null,
  email text not null check (length(email) <= 254 and email ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'),
  primary key (business_id, user_id),
  foreign key (business_id, user_id) references public.memberships on delete cascade
);
alter table public.report_emails enable row level security;
revoke all on public.report_emails from anon, authenticated, service_role;
grant select, insert, update on public.report_emails to authenticated;
grant select on public.report_emails to service_role;
create policy "own report email" on public.report_emails for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
