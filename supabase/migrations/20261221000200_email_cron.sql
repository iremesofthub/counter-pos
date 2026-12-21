-- Email report scheduling for the stock-email function.
-- The cron secret is generated here and never leaves the database: the scheduled jobs
-- read it for the request header, and the function reads it to authenticate them.
-- Apply AFTER deploying the stock-email function so the first fire finds it.

create table public.cron_auth (
  id boolean primary key default true check (id),
  secret text not null
);

insert into public.cron_auth (id, secret)
values (true, encode(gen_random_bytes(32), 'hex'));

alter table public.cron_auth enable row level security;
-- No policies: only the table owner and the service role (the function) can use it.
revoke all on public.cron_auth from anon, authenticated, service_role;
grant select on public.cron_auth to service_role;

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Kigali is UTC+2 year-round: 04:00/04:30/05:00 UTC is 06:00/06:30/07:00 local.
select cron.schedule('stock-email-daily', '0 4 * * *', $$
  select net.http_post(
    url := 'https://fozvufrdyloehsqaglkg.supabase.co/functions/v1/stock-email',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select secret from public.cron_auth where id = true)
    ),
    body := '{"action":"digest","kind":"daily"}'::jsonb
  );
$$);

select cron.schedule('stock-email-weekly', '30 4 * * 1', $$
  select net.http_post(
    url := 'https://fozvufrdyloehsqaglkg.supabase.co/functions/v1/stock-email',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select secret from public.cron_auth where id = true)
    ),
    body := '{"action":"digest","kind":"weekly"}'::jsonb
  );
$$);

select cron.schedule('stock-email-monthly', '0 5 1 * *', $$
  select net.http_post(
    url := 'https://fozvufrdyloehsqaglkg.supabase.co/functions/v1/stock-email',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select secret from public.cron_auth where id = true)
    ),
    body := '{"action":"digest","kind":"monthly"}'::jsonb
  );
$$);