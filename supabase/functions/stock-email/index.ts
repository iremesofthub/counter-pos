// Email reports for the stock system. Deployed as `stock-email` on counter-pos.
//
// Actions:
//   status | save | test — called by the Settings page with a user JWT (save/test: owner only).
//   delivery             — the Close day page: did the emailed sheet arrive? (owner, manager, cashier).
//   digest               — called by pg_cron with the shared secret from `cron_auth`.
//   close                — called by the close_sheets database trigger with the same secret.
//   GET ?sig=…           — the Excel download button in the Close day email; the link is signed (link.ts).
//
// The function does its own authentication, so it is deployed with verify_jwt off:
// the cron job has no Supabase JWT, and every other action checks one here.
//
// Email reports use Resend. The platform key lives in server env (`RESEND_API_KEY`),
// never per-business and never returned to the client. Each business only stores its
// recipient address and report schedule.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { closeReport, isCounted } from "./close.ts";
import { reportSheets, xlsx } from "./excel.ts";
import { escapeHtml, money, profitColor, qty, salesHtml, show, stat, statRow, table } from "./html.ts";
import { type CloseSheet, menuOf, sheetXlsx } from "./sheet.ts";
import { excelLink, readExcelLink } from "./link.ts";
import { closeDelivery, type DeliveryRow, reportRecipients, seesClose } from "./delivery.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const RESEND_URL = "https://api.resend.com/emails";
const RESEND_FROM = "Stock reports <reports@carshirewise.com>";
const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY") ?? "";
const KIGALI_OFFSET_MS = 2 * 60 * 60 * 1000; // UTC+2, no DST.
const DAY_MS = 86_400_000;

const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

type Row = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v : "");
const bool = (v: unknown) => v === true;
// The browser calls this from another origin, so every reply needs these, not only the preflight.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

// ---------------------------------------------------------------- Resend

/** `content` is the file in base64. */
type Attachment = { filename: string; content: string };

async function sendEmail(p: {
  to: string; subject: string; bodyHtml: string; file?: Attachment;
}): Promise<{ ok: boolean; detail: string }> {
  if (!RESEND_API_KEY) {
    return { ok: false, detail: "Resend is not configured on the server." };
  }
  const res = await fetch(RESEND_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${RESEND_API_KEY}`,
    },
    body: JSON.stringify({
      from: RESEND_FROM,
      to: [p.to],
      subject: p.subject,
      html: p.bodyHtml,
      ...(p.file && { attachments: [p.file] }),
    }),
  });
  const text = await res.text();
  return res.ok ? { ok: true, detail: text || "OK" } : { ok: false, detail: text || `HTTP ${res.status}` };
}

/** The email still goes out if the file cannot be made. */
function excelFile(filename: string, make: () => Uint8Array): Attachment | undefined {
  try {
    return { filename, content: btoa(Array.from(make(), (b) => String.fromCharCode(b)).join("")) };
  } catch (e) {
    console.error("Could not make the Excel file:", e);
  }
}

// ---------------------------------------------------------------- auth helpers

async function callerUser(req: Request) {
  const header = req.headers.get("Authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) return null;
  const { data, error } = await admin.auth.getUser(token);
  return error || !data.user ? null : data.user;
}

async function roleOf(businessId: string, userId: string): Promise<string | undefined> {
  const { data } = await admin.from("memberships").select("role")
    .eq("business_id", businessId).eq("user_id", userId).maybeSingle();
  return data ? String(data.role) : undefined;
}

// ---------------------------------------------------------------- status / save / test

async function status(businessId: string) {
  const { data } = await admin.from("business_email").select("*").eq("business_id", businessId).maybeSingle();
  const resendConfigured = !!RESEND_API_KEY;
  if (!data) return { ok: true, status: null, resendConfigured };
  const row = data as Row;
  const has = (k: string) => str(row[k]).length > 0;
  return {
    ok: true,
    resendConfigured,
    status: {
      connected: has("recipient") && resendConfigured,
      resendConfigured,
      recipient: str(row.recipient),
      sendDaily: bool(row.send_daily),
      sendWeekly: bool(row.send_weekly),
      sendMonthly: bool(row.send_monthly),
      lastTestAt: row.last_test_at ? Date.parse(String(row.last_test_at)) : null,
      lastTestOk: typeof row.last_test_ok === "boolean" ? (row.last_test_ok as boolean) : null,
      lastSentAt: row.last_sent_at ? Date.parse(String(row.last_sent_at)) : null,
    },
  };
}

async function save(businessId: string, body: Row) {
  const row: Row = {
    business_id: businessId,
    recipient: str(body.recipient) || null,
    send_daily: bool(body.sendDaily),
    send_weekly: bool(body.sendWeekly),
    send_monthly: bool(body.sendMonthly),
    updated_at: new Date().toISOString(),
  };
  const { error } = await admin.from("business_email").upsert(row, { onConflict: "business_id" });
  return error ? { ok: false, message: error.message } : { ok: true, message: "Saved." };
}

async function test(businessId: string) {
  if (!RESEND_API_KEY) return { ok: false, message: "Resend is not configured on the server. Ask your administrator to set RESEND_API_KEY." };
  const { data } = await admin.from("business_email").select("*").eq("business_id", businessId).maybeSingle();
  if (!data) return { ok: false, message: "Save your email address first." };
  const row = data as Row;
  const missing = ["recipient"].filter((k) => !str(row[k]));
  if (missing.length) return { ok: false, message: `Missing: ${missing.join(", ")}.` };
  const { data: biz } = await admin.from("businesses").select("name").eq("id", businessId).single();
  const name = biz ? String(biz.name) : "Your business";
  const result = await sendEmail({
    to: str(row.recipient),
    subject: `Email reports are connected — ${name}`,
    bodyHtml: `<p>This is a test from your stock system. Email reports are connected for <strong>${escapeHtml(name)}</strong>.</p><p>The Close day sheet will arrive here when the cashier counts the closing stock. Daily, weekly and monthly reports will arrive at this address when their switches are on.</p>`,
  });
  await admin.from("email_log").insert({
    business_id: businessId, kind: "test", recipient: str(row.recipient),
    status: result.ok ? "sent" : "failed", error: result.ok ? null : result.detail.slice(0, 500),
  });
  await admin.from("business_email").update({
    last_test_at: new Date().toISOString(), last_test_ok: result.ok, updated_at: new Date().toISOString(),
  }).eq("business_id", businessId);
  return result.ok
    ? { ok: true, message: `Test email sent to ${str(row.recipient)}.` }
    : { ok: false, message: `Resend could not send it: ${result.detail.slice(0, 300)}` };
}

// ---------------------------------------------------------------- digest

/** Every row of one business: the API returns at most 1000 a call. */
async function allRows(table: string, businessId: string): Promise<Row[]> {
  const rows: Row[] = [];
  for (;;) {
    const { data, error } = await admin.from(table).select("*").eq("business_id", businessId)
      .order("id").range(rows.length, rows.length + 999);
    if (error) throw new Error(`Could not read ${table}: ${error.message}`);
    if (!data.length) return rows;
    rows.push(...(data as Row[]));
  }
}

type Kind = "daily" | "weekly" | "monthly";

/** [from, to) in real UTC ms for the period that just ended, plus its Kigali label. */
function windowFor(kind: Kind): { from: number; to: number; label: string } {
  const kigaliNow = Date.now() + KIGALI_OFFSET_MS; // wall-clock space of Kigali, as fake-UTC ms
  const todayStart = Math.floor(kigaliNow / DAY_MS) * DAY_MS; // Kigali midnight of today
  const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  if (kind === "daily") {
    const from = todayStart - DAY_MS;
    return { from: from - KIGALI_OFFSET_MS, to: todayStart - KIGALI_OFFSET_MS, label: `Day of ${day(from)}` };
  }
  if (kind === "weekly") {
    const dow = (new Date(kigaliNow).getUTCDay() + 6) % 7; // 0 = Monday
    const thisMonday = todayStart - dow * DAY_MS;
    const from = thisMonday - 7 * DAY_MS;
    return { from: from - KIGALI_OFFSET_MS, to: thisMonday - KIGALI_OFFSET_MS, label: `Week of ${day(from)} to ${day(thisMonday - DAY_MS)}` };
  }
  const now = new Date(kigaliNow);
  const thisMonthStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
  const lastMonthStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1);
  const label = new Date(lastMonthStart).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
  return { from: lastMonthStart - KIGALI_OFFSET_MS, to: thisMonthStart - KIGALI_OFFSET_MS, label: `Month of ${label}` };
}

type Movement = { stockId: string; qty: number; reason: string; tag: string | null; cost: number | null; at: number };
type Item = { id: string; name: string; unit: string; reorderLevel: number; cost: number | null; expiryDate: string | null };

async function buildReport(kind: Kind, businessId: string): Promise<{ subject: string; html: string; file?: Attachment }> {
  const { from, to, label } = windowFor(kind);
  const inPeriod = (at: number) => at >= from && at < to;

  const [movRows, orderRows, stockRows, productRows, bizRes] = await Promise.all([
    allRows("stock_movements", businessId),
    allRows("orders", businessId),
    allRows("stock_items", businessId),
    allRows("products", businessId),
    admin.from("businesses").select("name").eq("id", businessId).single(),
  ]);
  const name = bizRes.data ? String(bizRes.data.name) : "Your business";

  const items = new Map<string, Item>();
  for (const s of stockRows) {
    items.set(String(s.id), {
      id: String(s.id), name: str(s.name), unit: str(s.unit), reorderLevel: Number(s.reorder_level),
      cost: s.cost == null ? null : Number(s.cost),
      expiryDate: s.expiry_date == null ? null : String(s.expiry_date).slice(0, 10),
    });
  }
  const movements: Movement[] = movRows.map((m) => ({
    stockId: String(m.stock_id), qty: Number(m.qty), reason: String(m.reason),
    tag: m.tag == null ? null : String(m.tag), cost: m.cost == null ? null : Number(m.cost),
    at: Date.parse(String(m.at)),
  }));
  const costOf = (stockId: string, m?: Movement) => m?.cost ?? items.get(stockId)?.cost ?? null;

  // Ledger aggregates for the period.
  const perItem = new Map<string, { in: number; out: number; waste: number; adjust: number }>();
  let spend = 0;
  const wasteByTag = new Map<string, { qty: number; value: number }>();
  for (const m of movements) {
    if (m.reason === "opening" || !inPeriod(m.at)) continue;
    const row = perItem.get(m.stockId) ?? { in: 0, out: 0, waste: 0, adjust: 0 };
    if (m.reason === "purchase") {
      row.in += m.qty;
      spend += m.qty * (costOf(m.stockId, m) ?? 0);
    } else if (m.reason === "sale") row.out += -m.qty;
    else if (m.reason === "wastage") {
      row.waste += -m.qty;
      const cause = wasteByTag.get(m.tag ?? "other") ?? { qty: 0, value: 0 };
      cause.qty += -m.qty;
      cause.value += -m.qty * (costOf(m.stockId, m) ?? 0);
      wasteByTag.set(m.tag ?? "other", cause);
    } else row.adjust += m.qty;
    perItem.set(m.stockId, row);
  }
  // On-hand for the whole ledger (low stock and value), not just the period.
  const onHand = new Map<string, number>();
  for (const m of movements) onHand.set(m.stockId, (onHand.get(m.stockId) ?? 0) + m.qty);
  const lowStock = [...items.values()].filter((i) => (onHand.get(i.id) ?? 0) <= i.reorderLevel);

  // Expiring within the next 7 days of the Kigali today.
  const kigaliToday = new Date(Date.now() + KIGALI_OFFSET_MS).toISOString().slice(0, 10);
  const expiringSoon = [...items.values()].filter((i) => {
    if (!i.expiryDate) return false;
    const days = (Date.parse(`${i.expiryDate}T00:00:00Z`) - Date.parse(`${kigaliToday}T00:00:00Z`)) / DAY_MS;
    return days >= 0 && days <= 7;
  });

  // The same three tables as the attached file, so the message and the file never disagree.
  const sheets = reportSheets(orderRows, productRows, stockRows, from, to);
  const conclusion = sheets[2];
  const [stockSales, menuMoney, profit] = conclusion.rows.map((r) => r[1]);
  const headline = statRow([
    stat("Total sales", show(conclusion.total![1], 1, [1])), stat("Stock products", show(stockSales, 1, [1])),
    stat("Menu only", show(menuMoney, 1, [1])), stat("Profit from stock", show(profit, 1, [1]), profitColor(profit)),
  ]);

  let sections = headline;
  if (kind === "daily") {
    const spendRows = [...perItem.entries()].filter(([, r]) => r.in > 0)
      .map(([id, r]) => {
        const value = movements
          .filter((m) => m.reason === "purchase" && m.stockId === id && inPeriod(m.at))
          .reduce((sum, m) => sum + m.qty * (costOf(m.stockId, m) ?? 0), 0);
        return [escapeHtml(items.get(id)?.name ?? id), qty(r.in) + " " + (items.get(id)?.unit ?? ""), money(value)];
      });
    sections += `<h3 style="font-size:14px;margin:16px 0 4px;">Purchasing</h3>` +
      (spendRows.length ? table(["Item", "Received", "Cost"], spendRows) : `<p style="font-size:13px;color:#666;">No purchases in this period.</p>`);
    const wasteRows = [...wasteByTag.entries()].map(([tag, r]) => [escapeHtml(tag), qty(r.qty), money(r.value)]);
    sections += `<h3 style="font-size:14px;margin:16px 0 4px;">Wastage</h3>` +
      (wasteRows.length ? table(["Cause", "Quantity", "Value"], wasteRows) : `<p style="font-size:13px;color:#666;">Nothing was wasted in this period.</p>`);
    sections += `<h3 style="font-size:14px;margin:16px 0 4px;">Low stock</h3>` +
      (lowStock.length ? table(["Item", "On hand", "Reorder at"], lowStock.map((i) =>
        [escapeHtml(i.name), qty(onHand.get(i.id) ?? 0) + " " + i.unit, qty(i.reorderLevel) + " " + i.unit]))
        : `<p style="font-size:13px;color:#666;">Everything is above its reorder level.</p>`);
    if (expiringSoon.length) {
      sections += `<h3 style="font-size:14px;margin:16px 0 4px;">Expiring within 7 days</h3>` +
        table(["Item", "Expires"], expiringSoon.map((i) => [escapeHtml(i.name), i.expiryDate ?? ""]));
    }
  }
  sections += salesHtml(sheets);

  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#1d1d1d;max-width:640px;">
    <h2 style="font-size:18px;margin:0 0 4px;">${escapeHtml(name)}</h2>
    <p style="font-size:13px;color:#666;margin:0 0 12px;">${kind === "daily" ? "Daily summary" : kind === "weekly" ? "Weekly report" : "Monthly report"} · ${escapeHtml(label)}</p>
    ${sections}
    <p style="font-size:11px;color:#999;margin-top:16px;">The attached Excel file holds these tables. Profit counts only stock products with a cost price. Sent by your stock system.</p>
  </div>`;

  const file = excelFile(`stock-report-${kind}-${new Date(from + KIGALI_OFFSET_MS).toISOString().slice(0, 10)}.xlsx`, () => xlsx(sheets));

  const subjectKind = kind === "daily" ? "Daily summary" : kind === "weekly" ? "Weekly report" : "Monthly report";
  return { subject: `${subjectKind} — ${name} (${label})`, html, file };
}

async function runDigest(kind: Kind) {
  const { data } = await admin.from("business_email").select("*");
  const targets = ((data ?? []) as Row[]).filter((r) =>
    r[`send_${kind}`] === true && str(r.recipient));
  const results: { business: string; ok: boolean; detail: string }[] = [];
  for (const row of targets) {
    const report = await buildReport(kind, String(row.business_id));
    const result = await sendEmail({
      to: str(row.recipient), subject: report.subject, bodyHtml: report.html, file: report.file,
    });
    await admin.from("email_log").insert({
      business_id: row.business_id, kind, recipient: str(row.recipient),
      status: result.ok ? "sent" : "failed", error: result.ok ? null : result.detail.slice(0, 500),
    });
    if (result.ok) {
      await admin.from("business_email").update({
        last_sent_at: new Date().toISOString(), updated_at: new Date().toISOString(),
      }).eq("business_id", row.business_id);
    }
    results.push({ business: String(row.business_id), ok: result.ok, detail: result.detail.slice(0, 200) });
    await new Promise((resolve) => setTimeout(resolve, 100)); // Resend allows bursts; small pause between sends.
  }
  return { ok: true, sent: results.filter((r) => r.ok).length, results };
}

// ---------------------------------------------------------------- close day

/** The admin's address (Settings) and the addresses the cashiers set on their Profile page. */
async function closeRecipients(businessId: string): Promise<{ admin: string; all: string[] }> {
  const [{ data: settings }, { data: emails }, { data: cashiers }] = await Promise.all([
    admin.from("business_email").select("recipient").eq("business_id", businessId).maybeSingle(),
    admin.from("report_emails").select("user_id, email").eq("business_id", businessId),
    admin.from("memberships").select("user_id").eq("business_id", businessId).eq("role", "cashier"),
  ]);
  const main = str(settings?.recipient).trim().toLowerCase();
  return { admin: main, all: reportRecipients(main, emails ?? [], (cashiers ?? []).map((c) => String(c.user_id))) };
}

async function sendClose(businessId: string, sheetId: string) {
  const recipients = (await closeRecipients(businessId)).all;
  if (!recipients.length) return { ok: true, skipped: "No email address set." };
  const { data: sheet } = await admin.from("close_sheets").select("closed_at, data")
    .eq("business_id", businessId).eq("id", sheetId).maybeSingle();
  if (!sheet || !isCounted(sheet.data as Row)) return { ok: true, skipped: "Nothing counted." };
  // Saves made offline arrive together: only the newest of the day is sent.
  const { data: newer } = await admin.from("close_sheets").select("data")
    .eq("business_id", businessId).eq("data->>date", str((sheet.data as Row).date)).gt("closed_at", sheet.closed_at);
  if ((newer ?? []).some((n) => isCounted(n.data as Row))) return { ok: true, skipped: "A newer save exists." };

  const { data: biz } = await admin.from("businesses").select("name").eq("id", businessId).single();
  const [orders, products, stock] = await Promise.all(["orders", "products", "stock_items"].map((t) => allRows(t, businessId)));
  // The sheet's day in Kigali.
  const from = Date.parse(`${str((sheet.data as Row).date)}T00:00:00Z`) - KIGALI_OFFSET_MS;
  const business = biz ? String(biz.name) : "Your business";
  const report = closeReport(business, sheet.data as Row,
    // A sheet with a Menu part splits stock from menu the way the sheet itself does.
    reportSheets(orders, products, stock, from, from + DAY_MS, Boolean(menuOf(sheet.data as CloseSheet["data"]))),
    await excelLink(`${SUPABASE_URL}/functions/v1/stock-email`, SERVICE_KEY, businessId, sheetId));
  const file = excelFile(`close-day-${report.date}.xlsx`, () =>
    sheetXlsx({ at: Date.parse(String(sheet.closed_at)), data: sheet.data as CloseSheet["data"] }, business));
  const results: { ok: boolean; detail: string }[] = [];
  // One message each, so nobody sees the others' addresses.
  for (const to of recipients) {
    if (results.length) await new Promise((resolve) => setTimeout(resolve, 600)); // Resend limits the rate.
    const result = await sendEmail({ to, subject: report.subject, bodyHtml: report.html, file });
    await logClose(businessId, to, str((sheet.data as Row).date), result);
    results.push(result);
  }
  if (results.some((r) => r.ok)) {
    await admin.from("business_email").update({ last_sent_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq("business_id", businessId);
  }
  return { ok: results.every((r) => r.ok), sent: results.filter((r) => r.ok).length, detail: results.map((r) => r.detail.slice(0, 200)).join(" ") };
}

async function logClose(businessId: string, to: string, day: string, result: { ok: boolean; detail: string }) {
  let providerId: string | null = null;
  try { providerId = str(JSON.parse(result.detail).id) || null; } catch { /* a failure answers with text */ }
  await admin.from("email_log").insert({
    business_id: businessId, kind: "close", recipient: to,
    sheet_date: /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null, provider_id: providerId,
    status: result.ok ? "sent" : "failed", error: result.ok ? null : result.detail.slice(0, 500),
  });
}

// ---------------------------------------------------------------- delivery

async function delivery(businessId: string) {
  const main = (await closeRecipients(businessId)).admin;
  const { data, error } = await admin.from("email_log").select("id, sheet_date, recipient, status, provider_id, delivery, at")
    .eq("business_id", businessId).eq("kind", "close").not("sheet_date", "is", null)
    .order("at", { ascending: false }).limit(30);
  if (error) return { ok: false, message: error.message };
  // The page reports the admin's copy.
  const rows = ((data ?? []) as DeliveryRow[]).filter((r) => r.recipient.toLowerCase() === main);
  const days = await closeDelivery(rows, async (id) => {
    const res = await fetch(`${RESEND_URL}/${encodeURIComponent(id)}`, { headers: { "Authorization": `Bearer ${RESEND_API_KEY}` } });
    return res.ok ? str((await res.json()).last_event) : null;
  }, async (id, state) => await admin.from("email_log").update({ delivery: state }).eq("id", id));
  return { ok: true, days };
}

// ---------------------------------------------------------------- download

async function download(url: URL) {
  const link = await readExcelLink(url, SERVICE_KEY);
  const refused = () => new Response("This download link is not valid or has expired.", { status: 403, headers: { "Content-Type": "text/plain" } });
  if (!link) return refused();
  const [{ data: sheet }, { data: biz }] = await Promise.all([
    admin.from("close_sheets").select("closed_at, data").eq("business_id", link.business).eq("id", link.sheet).maybeSingle(),
    admin.from("businesses").select("name").eq("id", link.business).maybeSingle(),
  ]);
  if (!sheet) return refused();
  const data = sheet.data as CloseSheet["data"];
  const file = sheetXlsx({ at: Date.parse(String(sheet.closed_at)), data }, biz ? String(biz.name) : "Your business");
  const date = /^\d{4}-\d{2}-\d{2}$/.test(data.date) ? data.date : "sheet";
  return new Response(file, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="close-day-${date}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}

// ---------------------------------------------------------------- entrypoint

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS });
  }
  if (req.method === "GET") return download(new URL(req.url));

  let body: Row = {};
  try { body = await req.json(); } catch { /* no body */ }
  const action = str(body.action);

  if (action === "digest" || action === "close") {
    // The secret lives in the database so the cron job and this function share it
    // without env plumbing; it is generated there and never shown to anyone.
    const { data: authRow } = await admin.from("cron_auth").select("secret").eq("id", true).maybeSingle();
    const secret = authRow ? String(authRow.secret) : "";
    const header = req.headers.get("x-cron-secret") ?? "";
    if (!secret || header !== secret) return json({ ok: false, message: "Unauthorized." }, 401);
    if (action === "close") return json(await sendClose(str(body.businessId), str(body.sheetId)));
    const kind = str(body.kind);
    if (kind !== "daily" && kind !== "weekly" && kind !== "monthly") return json({ ok: false, message: "Unknown kind." }, 400);
    return json(await runDigest(kind));
  }

  const user = await callerUser(req);
  if (!user) return json({ ok: false, message: "Sign in on the Account page to set up email reports." }, 401);
  const businessId = str(body.businessId);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(businessId)) {
    return json({ ok: false, message: "This device is not linked to a business." }, 400);
  }
  const role = await roleOf(businessId, user.id);
  if (!role) return json({ ok: false, message: "You are not a member of this business." }, 403);

  if (action === "delivery") {
    if (!seesClose(role)) return json({ ok: false, message: "You cannot see Close day." }, 403);
    return json(await delivery(businessId));
  }
  if (action === "status") return json(await status(businessId));
  if (action === "save" || action === "test") {
    if (role !== "owner") return json({ ok: false, message: "Only the owner can change email settings." }, 403);
    return json(action === "save" ? await save(businessId, body) : await test(businessId));
  }
  return json({ ok: false, message: "Unknown action." }, 400);
});
