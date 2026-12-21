-- Stock intelligence (owner task, 21 Dec 2026):
--   stock_items     cost per unit + expiry date
--   stock_movements cost at the movement, a wastage tag, and who made the change
--   business_email  per-business EmailJS report settings (private key is write-only:
--                   the Edge Function is the only writer; authenticated can select
--                   every column except private_key)
--   email_log       what the function sent, for support
-- Per-item expiry is part of the always-on stock core, not the planned expiry/batches features.

alter table public.stock_items
  add column cost numeric check (cost is null or cost >= 0),
  add column expiry_date date;

alter table public.stock_movements
  add column cost numeric check (cost is null or cost >= 0),
  add column tag text check (tag is null or tag in ('expired', 'damaged', 'spilled', 'other')),
  add column "by" text;

create table public.business_email (
  business_id uuid primary key references public.businesses on delete cascade,
  recipient text,
  service_id text,
  template_id text,
  public_key text,
  private_key text,
  send_daily boolean not null default false,
  send_weekly boolean not null default false,
  send_monthly boolean not null default false,
  send_low_stock boolean not null default false,
  last_test_at timestamptz,
  last_test_ok boolean,
  last_sent_at timestamptz,
  updated_at timestamptz not null default now()
);

create table public.email_log (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses on delete cascade,
  kind text not null check (kind in ('test', 'daily', 'weekly', 'monthly', 'low_stock')),
  recipient text,
  status text not null,
  error text,
  at timestamptz not null default now()
);

alter table public.business_email enable row level security;
alter table public.email_log enable row level security;

revoke all on public.business_email, public.email_log from anon, authenticated, service_role;
-- The Edge Function (service role) is the only writer.
grant all on public.business_email, public.email_log to service_role;
-- Owners read their settings except the private key, and their own log.
grant select (business_id, recipient, service_id, template_id, public_key,
              send_daily, send_weekly, send_monthly, send_low_stock,
              last_test_at, last_test_ok, last_sent_at, updated_at)
  on public.business_email to authenticated;
grant select on public.email_log to authenticated;

create policy "owner reads email settings" on public.business_email for select to authenticated
  using (private.has_role(business_id, '{owner}'));
create policy "owner reads email log" on public.email_log for select to authenticated
  using (private.has_role(business_id, '{owner}'));