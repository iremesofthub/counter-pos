# Stock Intelligence — Design

**Date:** 21 Dec 2026 · **Status:** draft v3 — carrier decided (EmailJS); ready for owner approval · **Author:** opencode session
**Builds on:** `Hybrid POS, Stock and Digital Menu System Documentation Plan.md`, `DESIGN.md`, `COORDINATION.md`

## Intent and why

Stock today records and reports. The owner wants it to *run the business*: know every ingredient at all times, spot waste and expiry before money is lost, see what purchasing costs, compare sales against what stock actually consumed, know which products earn, keep supplier history, get daily/weekly/monthly movement reports, answer "who adjusted this and why", and receive it all by email — set up by the admin on the Settings page with an unmistakable connected state. Every stock item also becomes one click away from its full story on a detail page.

Why now: the 21 Dec coffee-shop install (COORDINATION.md) — a real shop needs waste, spend and theft answers on day one, and the owner asked for this directly.

## Goals

1. **Track stock** — every item's level, value, cost and expiry visible at a glance. (Mostly built; extended.)
2. **Reduce wastage** — expiry badges and filters; wastage tagged expired / damaged / spilled / other; a waste report by cause and value.
3. **Monitor expenses** — purchasing spend per period, per item and per supplier, from the ledger.
4. **Control sales** — revenue vs stock consumed vs paid to suppliers, side by side.
5. **Monitor profitability** — gross profit per product (price − recipe cost), ranked.
6. **Manage suppliers** — existing pages kept; purchases and receipts link to item detail and reports.
7. **Generate reports** — daily / weekly / monthly stock movement, spend and profit reports, CSV export.
8. **Prevent theft and misuse** — every manual stock change records who made it; one Activity log answers the question.
9. **Email the admin** — daily, weekly and monthly reports through EmailJS (the admin's own connected email account), configured on a Settings page that shows Connected / Not connected plainly.
10. **Detail page** — click any stock item → full page: level, value, expiry, cost, ledger, purchases, products that use it, profit per sale.
11. **Design** — the new screens are among the best-designed in the app, inside the existing token system.

## Non-goals

- Batch/lot expiry tracking (the planned `expiry` + `batches` features stay planned; per-item expiry covers single-lot shops).
- Non-purchase expenses (rent, salaries). Profit here is **gross** profit; emails and screens say so when costs are missing.
- Multi-branch aggregation, forecasting, AI suggestions, WhatsApp delivery.
- Any sidebar restyle (owner rule): one new link added to the Stock group, look untouched.
- Changing existing sales/POS/kitchen screens.

## Anti-goals

- No second stock list or parallel ledger (hybrid rule: one stock, one ledger).
- No new hex colors, gradients, or a second accent (DESIGN.md bans them; the owner chose Cloudflare orange).
- No new npm dependencies.
- No EmailJS private key stored on the device or returned by the server.
- No growing `stock/page.tsx` with new features (coordination rule): new features get their own folders.

## Constraints

- **Offline-first:** IndexedDB (Dexie) is the device's source of truth; movements are append-only; every change also writes an outbox row. Email settings are server-only (they need the network anyway).
- **Schema changes travel together:** new columns need the migration **and** `lib/rows.ts` **and** sync pull/push in the same step, or sync silently drops them (documented hazard in COORDINATION.md).
- **The Next.js in this repo is not the Next.js in training data** — read `web/node_modules/next/dist/docs/` before writing code (web/AGENTS.md).
- **Design tokens only:** `.card`, `.btn`, `.field`, `.table`, theme colors (`accent`, `ok`, `warn`, `bad`, `line`, `muted`, `tint`), dark mode via `.dark` overrides (COORDINATION.md: "never your own hex values").
- **Roles:** owner and manager already reach everything under `/stock` (`canOpen` in `lib/roles.ts`); no role changes are needed for the new stock routes. Cashier/kitchen/waiter cannot see stock at all — unchanged.
- **Coordination:** announce in `COORDINATION.md` before editing files and when done; sign "opencode"; migrations apply to **counter-pos** (`fozvufrdyloehsqaglkg`) only after confirming the tools point there; test like a real user in the owner's Chrome with TEST data marked and a cleanup file; `npm run lint`, `npm test` and a production build must pass.
- **Database access (verified 21 Dec):** this session's Supabase tools point at counter-pos and can apply migrations, deploy Edge Functions and set function secrets. `20261220001200_stock_pack_image.sql` and `20261220001300_menu_auto_accept.sql` are written but **not applied**: `stock_items` lacks the `image/pack_name/pack_size` columns that `lib/rows.ts` already sends, so stock upserts currently fail on the live project — applying 001200 is a prerequisite here and fixes that outage. 001300 belongs to the auto-accept task; leave it to its owner, mention it in the announcement. `pg_cron` and `pg_net` are available.
- **Email carrier: EmailJS (owner's choice, 21 Dec).** No domain needed: the admin connects their own email service (e.g. Gmail) in the EmailJS dashboard and the function sends through it, to any recipient, appearing to come from the connected account. Free tier: 200 requests/month, 2 templates, an "Email sent via EmailJS.com" footer (gone on the paid $9 plan); over-quota requests are dropped, so the quota must be respected (see the low-stock call below). Server-side sending needs, per EmailJS docs: **service_id**, **template_id**, the account **public key** and **private key** (accessToken, required in strict mode), plus the dashboard setting "Allow EmailJS API for non-browser applications" switched on (Account → Security). Rate limit 1 request/second — digests send sequentially, which is fine.

## Approaches

### 1. Where email sending and scheduling live

- **Supabase Edge Function + pg_cron (chosen).** counter-pos is already the backend; a scheduled job there runs whether or not the web app is deployed, and on which machine; the app only calls the function. The EmailJS private key never leaves the server.
- Next.js API route + hosting cron — rejected: hosting is not settled and the till may run offline at the shop; a route on the shop machine cannot send while the shop is closed.
- In-app simulated email (log only) — rejected: the owner wants real delivery.

### 2. Expiry model

- **Per-item expiry date (chosen).** One nullable date per stock item; "expiring soon" = within 7 days; badges, filter, report section, email. Covers the owner's cases ("identify expired products") without the planned batch machinery.
- Full batch tracking — rejected for now: a planned feature needing lots, per-lot quantities and receiving changes; too heavy for this ask.

### 3. Cost model

- **Cost on movements + cost on the item (chosen).** `stock_items.cost` = current cost per unit (set by hand or from a receipt); `stock_movements.cost` = cost per unit at that movement, set on purchases and receipts. Spend = Σ purchase qty × cost; COGS = Σ sale/wastage qty × cost (fallback: the item's cost); item value = on hand × item cost. Historical spend stays right even when costs change.
- Weighted average stored only on the item — rejected: cannot produce past-period spend.
- Derive everything from purchase-order lines only — rejected: the direct "Purchase" dialog on the Stock page would stay costless.

### 4. Who did it

- **`by` on movements (chosen).** Every manual change (device-recorded purchase, wastage, count) stores the acting person's name from the same identity the receipt uses (`servedBy`: PIN-active user, else signed-in account, else "This device"). Sale movements carry the cashier; a void carries the voider and keeps the original cost so COGS nets out.
- A separate audit-log entity — heavier; the ledger already *is* the audit trail once it carries `by`.

### 5. Email carrier

- **EmailJS (owner's choice, 21 Dec).** The admin connects their own email service (Gmail etc.) in the EmailJS dashboard — no domain required — and the function sends through it to any recipient. The owner has no domain and wants reports to reach shop addresses; that rules out the domain-free Resend path (Resend without a verified domain can only mail its own account address).
- Resend — rejected by the owner on domain grounds; it would also have been fine if every recipient were the account owner's own email.
- Trade-offs accepted: 200 requests/month on the free tier (plenty for ~36 digest mails a month, not for per-item instant alerts), the EmailJS footer until a paid plan, and setup is four values from the EmailJS dashboard instead of one API key.

### 6. Where reports live

- **`/stock/reports`, one page with tabs (chosen).** Coordination rule: stock features get their own folders; `/reports` stays the sales report. Tabs: Movements · Spend & profit · Wastage · Activity, each with a Daily / Weekly / Monthly period switcher and CSV export.
- Extend `/reports` — rejected: mixes sales and stock, and the file is another session's finished work.
- One page per report — rejected: four near-identical pages and four sidebar links.

## Data model

One migration, `supabase/migrations/20261221000100_stock_intelligence.sql` (number bumps if taken):

**`stock_items`** — add `cost numeric` (per unit, nullable), `expiry_date date` (nullable).

**`stock_movements`** — add `cost numeric` (per unit at movement time, nullable), `tag text` (null | `expired` | `damaged` | `spilled` | `other`, set on wastage), `by text` (nullable actor name).

**`business_email`** (new):

- `business_id uuid pk → businesses`, `recipient text`, `service_id text`, `template_id text`, `public_key text`, `private_key text` (the accessToken; write-only), `send_daily boolean`, `send_weekly boolean`, `send_monthly boolean`, `send_low_stock boolean` (kept for a future paid plan; see the low-stock call below), `last_test_at timestamptz`, `last_test_ok boolean`, `last_sent_at timestamptz`, `updated_at timestamptz`.
- RLS: owners only. **Column-level grant:** `authenticated` may select every column *except* `private_key` — it is write-only; the page shows status, never the key. All writes go through the security-definer RPC `save_email_settings(target, …)` (checks the owner role) or through the Edge Function with the service key.

**`email_log`** (new): `id, business_id, kind (test|daily|weekly|monthly|low_stock), recipient, status, error, at` — the spec's support log. Owner-read via RLS, written by the function.

**Edge Function `supabase/functions/stock-email/`** (Deno, no SDK — plain `fetch` to `https://api.emailjs.com/api/v1.0/email/send`):

- `status` — user JWT: settings without the key + whether one is stored.
- `save` — user JWT, owner only: upsert settings (key accepted, never returned).
- `test` — user JWT, owner only: send one test mail through EmailJS, write `email_log`, return ok/error message.
- `digest` — cron secret header: for every business with the matching toggle on, build and send the report (aggregates queried in SQL; simple clean HTML; business name; gross-profit caveat when costs are missing). Every send is logged.
- One generic EmailJS template carries every report: the function renders the report HTML and passes it with the subject and recipient as template parameters (`{{body}}`, `{{subject}}`, `{{to_email}}`), which fits the free plan's 2-template limit. The test send verifies the HTML parameter renders unescaped; if EmailJS escapes it, the fallback is a layout template with section variables.
- Deploy: `supabase functions deploy stock-email` (CLI or dashboard paste) plus `CRON_SECRET` as a function secret. No provider keys in function env — the EmailJS values are per business, in the table.

**pg_cron** (in the migration; `pg_cron` and `pg_net` are available on counter-pos, verified 21 Dec):

- daily: the **previous full calendar day** (Kigali calendar, UTC+2), sent 04:00 UTC (06:00 Kigali) → `digest {kind:"daily"}`
- weekly: the **previous Monday–Sunday week**, sent Monday 04:30 UTC (06:30 Kigali) → `digest {kind:"weekly"}`
- monthly: the **previous calendar month**, sent on the 1st 05:00 UTC (07:00 Kigali) → `digest {kind:"monthly"}`
- delivered via `pg_net.http_post` to the function URL with the cron secret. Every digest covers a period that has fully ended, so shop close time and cut-off ambiguity never matter. On-screen reports keep device-local dates (the existing `/reports` pattern); emails use the Kigali calendar. Both are labelled on their screens.

## Client changes

**Types & storage** — `StockItem` + `cost?`, `expiryDate?`; `StockMovement` + `cost?`, `tag?`, `by?`. Dexie version 5 (no new indexes; the version bump makes old tabs reload, per the existing pattern). `rows.ts` maps both ways in the same step.

**Item form** (`ItemDialog`) — add *Cost per unit* (number, RWF, optional, helper: "used for stock value, spend and profit") and *Expiry date* (date, optional). `saveItem` persists both.

**Change dialogs** — Wastage gains a tag selector (Expired / Damaged / Spilled / Other). Purchase pre-fills cost from the item (editable) and records it on the movement. Every manual change stores `by` via the `servedBy` identity. `reverseMovements` keeps the original cost; the void movement's `by` is the person who voided.

**Receiving** — goods receipts already carry line cost; the movements they create must record it (check `stock/receiving/actions.ts` when building).

**Stock list** — item name becomes a link to `/stock/[id]` (row click too, except on the checkbox and row menu); expiry badge next to the name (`Expired` red, `Expires in 3 d` amber); new filter chips *Expiring* and *Expired*. Stat cards gain stock value (Σ on hand × cost); keep the row to four cards (builder picks which four, value must be one). Columns stay as they are; cost and value live on the detail page and reports.

**Detail page `/stock/[id]`** — the showcase screen:

- Header: photo, name, status + expiry badges, actions (Purchase / Wastage / Count / Edit / Add to menu — reusing the existing dialogs).
- Hero stat row: **On hand** (the single focal point) + stock value, cost per unit, used 30 days, reorder level.
- Expiry banner when expiring or expired.
- Tabs or stacked sections: *Movements* (full ledger for the item: when, qty, reason, tag, cost, by, note), *Purchases* (receipts/orders + direct purchases with cost and supplier), *Used in* (products with this ingredient: qty per sale, ingredient cost, **profit per sale** = price − Σ ingredient costs, margin %), *Supplier* (most recent supplier from receipts, link to Suppliers).
- Empty states with direction ("No purchases yet — record one").

**Reports `/stock/reports`** — tabs **Movements · Spend & profit · Wastage · Activity**; period switcher Daily (date) / Weekly (Mon-start week) / Monthly; all aggregation client-side from synced data in a tested `logic.ts`:

- *Movements:* per item, in (purchases), out (sale consumption), wastage, adjustments; totals; CSV.
- *Spend & profit:* spend per period/item/supplier; three headline numbers — revenue, COGS, gross profit — and margin; per-product table (sold, revenue, ingredient cost, profit, margin) ranked by profit; comparison with the previous period; CSV.
- *Wastage:* by tag and by item, qty and value, period compare; CSV.
- *Activity:* manual changes newest first — when, who (`by`), item, qty, reason, tag, note; filter by person; CSV. This is the theft/misuse answer.
- Gross profit is labelled gross, with the caveat when items lack costs (the spec's email rule, same on screen).

**Settings → Email reports `/settings/email`** (new subpage; link from the Settings header next to Staff/Printer; owner-only edits):

- Top: connection card — big **Connected** (green check, last test + last sent times) / **Not connected** (amber, "Connect EmailJS to start") / **Error** (red, message). This is the state the owner asked to see clearly.
- EmailJS setup fields: Service ID, Template ID, Public key, Private key (password field, write-only), each with a one-line helper. A collapsed "How to connect" guide: sign up at emailjs.com → connect your email service (Gmail etc.) → create one template (subject `{{subject}}`, to `{{to_email}}`, body `{{body}}`) → Account → Security: enable "Allow EmailJS API for non-browser applications" and "Use Private Key" → paste the four values here. A note that free-tier emails carry an EmailJS footer.
- Recipient (admin email).
- Toggles: Daily summary · Weekly report · Monthly report. Low-stock items are listed inside the daily digest; separate low-stock emails stay a paid-plan option, so they get no toggle on the free tier (the column exists, off).
- **Send test email** button → inline result.
- Signed-out / no-account state: "Sign in on the Account page to set up email reports."

**Email contents** — daily: sales count + total, COGS, gross profit, spend, wastage (qty/value by tag), top 5 products, low-stock list, expiring ≤ 7 days. weekly: this week vs last week, top/slow products, best profit items. monthly: the same over the month. test: "Email reports are connected — <business>." All carry the gross-profit caveat when costs are missing.

**Sidebar** — one new link, *Stock reports*, in the Stock group (a lucide icon; look unchanged). `/stock/[id]` is reached by click, not listed.

**Seed** — demo stock items get costs (beans 12 RWF/g, milk 1.5 RWF/ml, cup 100, tea 20, water 300, croissant 800, bread 1500) and expiry dates (croissants 2 days out, milk 5, bread 3) so a fresh demo shows profit and expiry working. Seed only fills brand-new devices.

## Design (frontend-design + ui-taste grounding)

Direction (extends `DESIGN.md`, "Calm operator console"): **a dense operator's instrument panel — hairline cards, one orange accent, semantic color only for status; the stock screens earn their personality through table craft and one big honest number per view.**

- Palette: existing tokens only. `ok` green = in stock / profit / connected; `warn` amber = low / expiring soon / not connected; `bad` red = out / expired / error. Accent orange stays for the single primary action per screen.
- Type: Inter, existing scale. Numeric columns right-aligned with `tabular-nums` (utility classes, no globals edits). Money via `money()`.
- Tables: keep `.table`; add row hover (`hover:bg-tint`), right-aligned numerics, sticky headers on the long tables, 12px muted column heads (existing), status pills as today. Density stays high — this is an ops tool.
- One focal point per screen: stock list = the table; detail page = the On-hand number; reports = the three headline numbers; settings email = the connection card.
- States: every button/input keeps hover/focus-visible/disabled/loading; empty states give direction; the test-email button shows a spinner then a clear result.
- Motion: existing 140–180 ms ease-out, `motion-reduce` honored; no entrance animations.
- Bans: new hex, gradients, glass, second accent, icon-only decoration, sidebar restyle, card-kit sameness (vary section treatment: stat row → table → banner rhythm).
- **Perception loop (required):** after each screen is built, screenshot it (light + dark, desktop + narrow), run the twelve critiques from ui-taste, fix the worst findings, re-render; note accepted failures in the final report.

## Testing and verification

- Unit tests (vitest, existing suite must pass): period math (day/week/month boundaries), movement summary, spend, COGS, per-product profit, wastage by tag, expiry level (expired / ≤7 d / ok), cost fallback rules, `by` capture.
- `npm run lint`, `tsc --noEmit`, production build.
- Migration + RLS verified on counter-pos: owner saves email settings; non-owner refused; `private_key` not readable through the API; anon refused. Edge Function test-send verified once the owner connects EmailJS; until then the page ships in the Not-connected state and the failure path is verified (wrong or missing credentials → clear inline error, logged). The test send also verifies that report HTML passed as a template parameter renders unescaped.
- Browser pass in the owner's Chrome (coordination rule 7): record a tagged wastage, see it on the detail page and reports; click an item into the detail page; walk the email settings UI through its status states; TEST data marked + a cleanup file.
- Design critique screenshots attached to the final report.

## Rollout order

1. Announce in COORDINATION.md (files owned), stating explicitly that per-item expiry is **not** the planned `expiry` feature and `lib/features.ts` stays untouched, so no later session builds on top of it.
2. Apply `20261220001200_stock_pack_image.sql` to counter-pos (prerequisite; fixes the live stock-sync failure). Confirm the tools still point at `fozvufrdyloehsqaglkg` first; never edit an applied migration.
3. Migration + types + rows + sync + seed (one step; db version 5).
4. Item/change dialogs (cost, expiry, tag, by) + receiving cost.
5. Stock list updates (link, badges, filters).
6. Detail page.
7. Reports page (+ logic + tests).
8. Settings email page + Edge Function (deploy, set `CRON_SECRET`) + cron migration.
9. Design critique pass over every new screen; fix worst findings.
10. Full verification; report in COORDINATION.md with what was and was not checked.

## Owner decisions (21 Dec) and builder calls

- **Owner:** email carrier is **EmailJS** — no domain required; the admin connects their own email service and reports go to any address, appearing to come from it. (A domain-free Resend account could only mail its own address, so EmailJS fits the owner's setup.)
- **Owner:** reports reach the admin first; a shop or manager address works too, no domain needed.
- **Builder call (from EmailJS's 200-requests/month free quota):** low stock is **listed in the daily digest**, not emailed per item within 15 minutes. Daily + weekly + monthly digests use ~36 mails a month with headroom to spare; per-item instant alerts could use 30+/day and get dropped once the quota runs out — worse than no alert at all. The in-app bell still alerts instantly on the device. If the owner wants instant email alerts later: EmailJS paid ($9/mo, also removes the footer) or a per-business Resend key. The `send_low_stock` toggle and column exist but stay off.
- **Key timing:** nothing in the build waits on the EmailJS connection. The Settings page ships in the Not-connected state; the admin follows the four-step guide, pastes the values, presses Send test, and the card flips to Connected.

## What's left to the builder

- Exact stat-card set on the stock list after value is added (keep it to four).
- Icon choice for the sidebar link and section icons (lucide only).
- Weekly picker presentation (week-of vs range).
- Whether the detail page uses tabs or stacked sections (design pass decides; one focal point either way).

Verified already: the change dialogs (purchase/wastage/count) are inline in `stock/page.tsx` (`CHANGES` map + `Dialog`), `stock/Dialog.tsx` is the generic shell, and `canOpen` needs no change for the new routes.

## File ownership (announce in COORDINATION.md)

New: `web/src/app/(dash)/stock/[id]/`, `web/src/app/(dash)/stock/reports/`, `web/src/app/(dash)/settings/email/`, `web/src/lib/email.ts` (+test), `supabase/migrations/20261221000100_stock_intelligence.sql`, `supabase/functions/stock-email/`.

Edit (shared, announce first): `web/src/lib/{types,db,rows,sync,seed,sales}.ts`, `web/src/components/Shell.tsx` (one link), `web/src/app/(dash)/stock/{page.tsx,ItemDialog.tsx,actions.ts,logic.ts}`, `web/src/app/(dash)/stock/receiving/actions.ts`, `web/src/app/(dash)/settings/page.tsx` (one link).

`globals.css` / `DESIGN.md`: at most a short appended "Stock screens" section if the design pass needs a token note — announced first; no behavior changes to shared files beyond what is listed.