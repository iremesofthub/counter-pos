// Release check for counter-pos. No secrets are printed and no data is written.
// Usage (from web/): node scripts/release-check.mjs [web-url]
// Requires the production server on http://localhost:3100 (or pass another URL).

import { readFileSync } from "node:fs";

const PROJECT_REF = "fozvufrdyloehsqaglkg";
const WEB = process.argv[2] ?? process.env.RELEASE_WEB_URL ?? "http://localhost:3100";
const results = [];
const check = (name, pass, detail = "") => {
  results.push({ name, pass });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
};

const envText = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
const env = Object.fromEntries(
  envText.split(/\r?\n/).filter((line) => line && !line.startsWith("#") && line.includes("="))
    .map((line) => { const i = line.indexOf("="); return [line.slice(0, i).trim(), line.slice(i + 1).trim().replace(/^["']|["']$/g, "")]; }),
);
const SUPABASE_URL = env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = env.NEXT_PUBLIC_SUPABASE_KEY;
if (!SUPABASE_URL || !KEY) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_KEY in web/.env.local");
  process.exit(1);
}
const host = new URL(SUPABASE_URL).hostname;
check(`Supabase URL points at ${PROJECT_REF}`, host === `${PROJECT_REF}.supabase.co`, host);

async function request(path, init = {}) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: KEY, ...(init.body ? { "Content-Type": "application/json" } : {}), ...init.headers },
    signal: AbortSignal.timeout(20_000),
  });
  const text = await res.text();
  let body = text;
  try { body = JSON.parse(text); } catch {}
  return { status: res.status, body };
}
const errorText = (body) => typeof body === "string" ? body : `${body?.message ?? ""} ${body?.code ?? ""}`.trim();
const refused = (status, body) => [401, 403].includes(status) && /permission denied/i.test(errorText(body));

// 1. Signed-out visitors must not read any business table over PostgREST.
const tables = [
  "businesses", "branches", "memberships", "products", "stock_items", "stock_movements", "orders",
  "plans", "subscription_payments", "suppliers", "purchase_orders", "goods_receipts", "dining_tables",
  "menu_settings", "guest_orders", "table_calls", "table_messages", "business_changes",
];
const tableChecks = await Promise.all(tables.map(async (table) => {
  try {
    const { status, body } = await request(`${table}?select=*&limit=1`);
    return { table, pass: refused(status, body), detail: `HTTP ${status} ${errorText(body).slice(0, 80)}` };
  } catch (error) { return { table, pass: false, detail: String(error.message ?? error) }; }
}));
for (const t of tableChecks) check(`anon cannot read ${t.table}`, t.pass, t.detail);

// 2. Signed-out visitors must not call privileged database functions.
const NO_ID = "00000000-0000-0000-0000-000000000000";
const privileged = [
  ["superadmin_businesses", {}],
  ["set_full_access", { target: NO_ID, allow: true }],
  ["set_business_config", { target: NO_ID, new_types: ["restaurant"], new_features: [] }],
  ["create_business", { business_name: "release-check", branch_name: "Main" }],
  ["staff_list", { target: NO_ID }],
  ["set_business_profile", { target: NO_ID, business_name: "release-check", branch_name: "Main", new_phone: "", new_address: "", new_logo: "" }],
  ["save_plan", { target: NO_ID, plan_name: "release-check", price: 1, plan_features: [], many_types: false }],
  ["record_payment", { target: NO_ID, plan: NO_ID, until: "2099-01-01", amount: 1 }],
  ["decide_guest_order", { target: NO_ID, accept: false, reason: "release-check" }],
  ["take_payment", { target: NO_ID, sale: "release-check", pay_method: "cash" }],
  ["renew_table_code", { target: NO_ID }],
];
const rpcChecks = await Promise.all(privileged.map(async ([fn, args]) => {
  try {
    const { status, body } = await request(`rpc/${fn}`, { method: "POST", body: JSON.stringify(args) });
    return { fn, pass: refused(status, body), detail: `HTTP ${status} ${errorText(body).slice(0, 80)}` };
  } catch (error) { return { fn, pass: false, detail: String(error.message ?? error) }; }
}));
for (const r of rpcChecks) check(`anon cannot call ${r.fn}`, r.pass, r.detail);

// 3. The customer menu endpoint is reachable, but an invalid table code is refused.
try {
  const { status, body } = await request("rpc/guest_menu", {
    method: "POST", body: JSON.stringify({ table_code: "release-check-invalid-code" }),
  });
  const pass = status >= 400 && status < 500 && /no longer valid/i.test(errorText(body));
  check("guest_menu refuses an invalid table code", pass, `HTTP ${status} ${errorText(body).slice(0, 80)}`);
} catch (error) { check("guest_menu refuses an invalid table code", false, String(error.message ?? error)); }

// 4. Every production route builds and serves HTML.
const routes = [
  "/", "/account", "/kitchen", "/m", "/menu", "/pos", "/reception", "/reports", "/settings",
  "/settings/features", "/settings/printer", "/settings/staff", "/settings/tables", "/stock",
  "/stock/purchase-orders", "/stock/receiving", "/stock/suppliers", "/superadmin", "/waiter",
];
const routeChecks = await Promise.all(routes.map(async (route) => {
  try {
    const res = await fetch(`${WEB}${route}`, { redirect: "follow", signal: AbortSignal.timeout(20_000) });
    const html = await res.text();
    return { route, pass: res.status === 200 && /<!doctype html|<html/i.test(html), detail: `HTTP ${res.status}` };
  } catch (error) { return { route, pass: false, detail: String(error.message ?? error) }; }
}));
for (const r of routeChecks) check(`production route ${r.route} loads`, r.pass, r.detail);

const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} release checks passed`);
if (failed.length) {
  console.error(`Failed: ${failed.map((r) => r.name).join("; ")}`);
  process.exitCode = 1;
}
