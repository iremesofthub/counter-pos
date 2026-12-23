# Email Reports Upgrade — Design

**Date:** 2026-12-23

## Goal

Make Settings → Email reports a polished, admin-only reporting feature: one platform Resend connection configured through server environment variables, one recipient set by the business admin, and any combination of daily, weekly, monthly, and yearly reports delivered with a much stronger email template.

"Admin" means the business owner (`role = owner`). Other signed-in members may see the connection status but cannot change the recipient, schedule, or send a test.

## What exists today

- `stock-email` Supabase Edge Function sends stock/sales digests through Resend.
- Each business stores its own Resend API key in `business_email`; the Settings page has an API key field.
- Daily, weekly, and monthly toggles exist; yearly does not.
- pg_cron calls the function for daily, weekly, and monthly digests.
- The template is a plain heading, four headline numbers, and a few tables.

## Decisions

### Resend connection

- Resend is configured once for the whole platform through server environment variables:
  - `RESEND_API_KEY` (required)
  - `RESEND_FROM` (verified sender, e.g. `Counter Reports <reports@yourdomain.com>`)
- The key is never stored per business, never returned to the browser, and never sent to the client.
- Because sends run inside the Supabase Edge Function, the deployed function reads these values from Supabase Function secrets. For local development they live in the uncommitted local env file (`.env.local` / `supabase/functions/.env`) and are never committed.
- If the platform Resend config is missing, the Settings page shows "Email service not configured" and test/scheduled sends fail with a clear server message. The admin cannot fix it from the UI.
- Remove the Resend API key input from Settings. The migration drops `business_email.api_key` so old per-business keys are not retained.
- The sender is `RESEND_FROM`; no reply-to in this change.

### Admin settings

Settings → Email reports contains:

1. **Status card** — connected / service not configured / not connected, current recipient, last test result, last report sent, and any platform-config error.
2. **Recipient** — one email address, required for sending, validated on the server.
3. **Report schedule** — four selectable cards/rows: Daily, Weekly, Monthly, Yearly. Each shows when it arrives and what period it covers. Quick actions: **Select all** and **Clear**.
4. **Save** and **Send test email**.

Saving with no schedules selected is allowed and means all reports are off. The server saves the recipient and all four booleans; test sends require a saved recipient and platform config. Only the owner can save or test; non-owners get a read-only view and the backend continues to enforce ownership.

### Schedule windows (Kigali, UTC+2, no DST)

Each report covers the last completed period and is sent at 06:00–07:30 local time:

| Report | Covers | Arrives | Cron (UTC) |
|---|---|---|---|
| Daily | previous calendar day | every day 06:00 | `0 4 * * *` |
| Weekly | previous Monday–Sunday | Monday 06:30 | `30 4 * * 1` |
| Monthly | previous calendar month | 1st 07:00 | `0 5 1 * *` |
| Yearly | previous calendar year | Jan 1 07:30 | `30 5 1 1 *` |

Existing daily/weekly/monthly cron jobs stay. A new migration adds the yearly job and updates the `email_log.kind` constraint. The Edge Function accepts `yearly` as a digest kind and selects rows with `send_yearly = true` for that run.

### Report content and template

One shared, email-safe template renders all four report kinds. Everything is table-based with inline styles, around 600–640px wide, no external CSS or JavaScript, and readable when images are blocked. Business name/initials act as the brand mark so no remote logo is required.

Structure, top to bottom:

1. **Hidden preheader** with the headline number for inbox previews.
2. **Branded header** — business name, report kind, period label, and "Prepared for <recipient>" / generated date.
3. **Executive summary** — hero revenue figure plus profit and margin, with a comparison chip against the previous equivalent period (up/down/flat/not comparable). Positive/negative colors are accessible.
4. **KPI grid** — sales, stock cost used, profit before VAT, margin, orders; optionally purchases and wastage for the period. Daily includes wastage and purchases, weekly/monthly/yearly include them as secondary highlights.
5. **Trend** — a compact table-based bar/sparkline of revenue by day (daily is a single bar, weekly 7 days, monthly by week/day buckets, yearly by 12 months) with values and no images.
6. **Sales breakdown** — payment methods (cash, mobile money, card) with share bars, and average order value.
7. **Top products** — top 5 by profit or revenue with units, revenue, cost, profit.
8. **Purchasing and wastage** — spent/received and wastage by cause for the period, with values.
9. **Stock health** — low-stock items and items expiring within 7 days, using current on-hand quantities; if all clear, a positive "Stock looks healthy" note.
10. **Footnote** — profit-before-VAT explanation, missing-cost warning when applicable, and "Sent by Counter" line.

For every kind, the report also builds the immediately preceding period of the same length (previous day, week, month, year) for comparison. Comparison rules against the previous period's paid orders/revenue:

- no paid orders in the prior period → **No prior data**;
- prior revenue is 0 and current revenue is 0 → **No change**;
- prior revenue is 0 and current revenue is above 0 → **New sales**;
- otherwise percentage change = `(current − prior) / prior × 100`; under 1% absolute change → **Flat**, otherwise **Up** or **Down** with the percentage.

**Top products** are ranked by profit (tie-break: revenue, then name), showing the top 5. All dynamic text is HTML-escaped. Numbers are formatted as `RWF` with thousands separators; quantities show units.

The current report logic aggregates from `orders`, `stock_movements`, `stock_items`, `products`, and `businesses`; the upgraded builder keeps that data source and extends it with order timestamps/methods and prior-period metrics. Subject format: `<Kind> report — <Business> (<period>)`, e.g. `Monthly report — Café Kigali (November 2026)`.

### API and data changes

- Migration `20261223000100_email_reports.sql`:
  - `alter table business_email add column send_yearly boolean not null default false;`
  - drop `api_key` from `business_email`;
  - update the `authenticated` column grant (recipient, send_daily, send_weekly, send_monthly, send_yearly, send_low_stock, last_test_at, last_test_ok, last_sent_at, updated_at);
  - update `email_log.kind` check to include `yearly`;
  - add the yearly pg_cron job using the existing `cron_auth` secret and `stock-email` endpoint.
- `stock-email`:
  - reads `RESEND_API_KEY` and `RESEND_FROM` from function env;
  - `status` returns `resendConfigured` plus the existing fields minus `apiKey`/`hasApiKey`;
  - `save` persists `recipient`, `sendDaily`, `sendWeekly`, `sendMonthly`, `sendYearly` (owner only, validates recipient when non-empty);
  - `test` sends the upgraded sample report or a polished test email (owner only) and logs it;
  - `digest` accepts `daily|weekly|monthly|yearly`, builds the report for each row with that toggle on, sends sequentially, logs each result, and updates `last_sent_at` on success.
- `web/src/lib/email.ts` and its tests: remove API key fields, add `sendYearly` and `resendConfigured`, keep blank status defaults safe for older responses.
- `web/src/app/(dash)/settings/email/page.tsx`: updated admin page with schedule cards, Select all/Clear, no API key field, and clear read-only/platform-config states.

## Non-goals

- No per-business sender domains, CC/BCC lists, attachments, PDF export, or SMS.
- No new report types beyond daily/weekly/monthly/yearly.
- No changes to the in-app Reports page or stock report pages.
- No per-user subscriptions; one recipient per business.

## Success checks

- Unit tests cover payload/status mapping, schedule select-all, yearly window, period comparisons, and HTML escaping.
- Migration applies cleanly on the existing schema; RLS still lets only owners read settings, and the key column no longer exists.
- Edge Function returns 401 without auth/secret, rejects non-owner save/test, and accepts yearly digests.
- Settings page works for owner (edit/save/test) and non-owner (read-only) with no console errors.
- A real test send using the platform Resend key arrives with the new template (if a key is available); otherwise the missing-config state is verified.
