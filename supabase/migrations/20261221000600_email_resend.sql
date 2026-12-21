-- Switch email reports from EmailJS to Resend.
-- Per-business email settings now store a Resend API key instead of EmailJS service/template/public/private keys.

alter table public.business_email
  drop column service_id,
  drop column template_id,
  drop column public_key,
  drop column private_key;

alter table public.business_email
  add column api_key text;

-- Update grants: authenticated no longer sees public_key (it was dropped).
alter table public.business_email enable row level security;

grant select (business_id, recipient, api_key,
              send_daily, send_weekly, send_monthly, send_low_stock,
              last_test_at, last_test_ok, last_sent_at, updated_at)
  on public.business_email to authenticated;

-- Recreate the owner-only select policy on the remaining columns.
drop policy if exists "owner reads email settings" on public.business_email;
create policy "owner reads email settings" on public.business_email for select to authenticated
  using (private.has_role(business_id, '{owner}'));
