/**
 * Pesapal API 3.0, server only. Defaults to the sandbox, so no real money moves unless
 * PESAPAL_BASE_URL says otherwise. One merchant account for now: before going live, each
 * business needs its own keys or customers' money would reach the wrong account.
 */
const base = () => (process.env.PESAPAL_BASE_URL || "https://cybqa.pesapal.com/pesapalv3").replace(/\/+$/, "");

export const pesapalReady = () =>
  !!(process.env.PESAPAL_CONSUMER_KEY && process.env.PESAPAL_CONSUMER_SECRET && process.env.PESAPAL_CONFIRM_SECRET);

async function call<T>(path: string, body?: unknown, token?: string): Promise<T> {
  const response = await fetch(`${base()}${path}`, {
    method: body ? "POST" : "GET",
    headers: { Accept: "application/json", "User-Agent": "CounterPOS/1.0","Content-Type": "application/json", ...(token && { Authorization: `Bearer ${token}` }) },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  const data = await response.json().catch(() => null);
  // Pesapal reports most failures as HTTP 200 with an error object. An unpaid order also
  // carries one, so the callers that need a field check for that field.
  if (!response.ok || !data) throw new Error(data?.error?.message || data?.message || `Pesapal answered HTTP ${response.status}.`);
  return data as T;
}

type Failure = { error?: { message?: string } | null; message?: string };
const why = (d: Failure) => d.error?.message || d.message || "Pesapal refused the request.";

async function token(): Promise<string> {
  const d = await call<Failure & { token?: string }>("/api/Auth/RequestToken", {
    consumer_key: process.env.PESAPAL_CONSUMER_KEY,
    consumer_secret: process.env.PESAPAL_CONSUMER_SECRET,
  });
  if (!d.token) throw new Error(why(d));
  return d.token;
}

export type NewPayment = { reference: string; amount: number; description: string; phone: string; callback: string; notify: string };

/** Returns the page where the customer pays, and the id to ask about later. */
export async function submitPayment(p: NewPayment): Promise<{ tracking: string; url: string }> {
  const auth = await token();
  const ipn = await call<Failure & { ipn_id?: string }>("/api/URLSetup/RegisterIPN", { url: p.notify, ipn_notification_type: "GET" }, auth);
  if (!ipn.ipn_id) throw new Error(why(ipn));
  const d = await call<Failure & { order_tracking_id?: string; redirect_url?: string }>("/api/Transactions/SubmitOrderRequest", {
    id: p.reference,
    currency: "RWF",
    amount: p.amount,
    description: p.description.slice(0, 100),
    callback_url: p.callback,
    notification_id: ipn.ipn_id,
    billing_address: { phone_number: p.phone, country_code: "RW" },
  }, auth);
  if (!d.order_tracking_id || !d.redirect_url) throw new Error(why(d));
  return { tracking: d.order_tracking_id, url: d.redirect_url };
}

export type PaymentState = { completed: boolean; amount: number; method: "card" | "momo" };

/** What Pesapal says about a payment. Only this decides that money arrived. */
export function readStatus(d: { status_code?: number; amount?: number; payment_method?: string; currency?: string }): PaymentState {
  return {
    completed: d.status_code === 1 && d.currency === "RWF",
    amount: Number(d.amount) || 0,
    method: /visa|master|amex|card/i.test(d.payment_method ?? "") ? "card" : "momo",
  };
}

export async function paymentState(tracking: string): Promise<PaymentState> {
  return readStatus(await call(`/api/Transactions/GetTransactionStatus?orderTrackingId=${encodeURIComponent(tracking)}`, undefined, await token()));
}
