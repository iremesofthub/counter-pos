import { rpc } from "@/app/m/api";
import { pesapalReady, submitPayment } from "@/lib/pesapal";

/** Starts a phone payment for a table's own unpaid order. The amount comes from the database. */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const code = String(body?.code ?? "");
  const order = String(body?.order ?? "");
  const phone = String(body?.phone ?? "").replace(/[^\d+]/g, "");
  if (!code || !order) return Response.json({ message: "Nothing to pay." }, { status: 400 });
  if (phone.length < 9 || phone.length > 15) return Response.json({ message: "Enter your phone number." }, { status: 400 });
  if (!pesapalReady()) return Response.json({ message: "Paying on the phone is not set up. Please call the waiter." }, { status: 503 });

  try {
    const bill = await rpc<{ total: number; orderNo: number }>("guest_bill", { table_code: code, request: order });
    const origin = new URL(request.url).origin;
    const paid = await submitPayment({
      reference: `${order.slice(0, 36)}-${Date.now().toString(36)}`,
      amount: bill.total,
      description: `Order #${bill.orderNo}`,
      phone,
      callback: `${origin}/api/pesapal/check?t=${encodeURIComponent(code)}`,
      // Pesapal only accepts a public address here; on a local computer set PESAPAL_IPN_URL.
      notify: process.env.PESAPAL_IPN_URL || `${origin}/api/pesapal/check`,
    });
    await rpc("pesapal_started", { secret: process.env.PESAPAL_CONFIRM_SECRET, table_code: code, request: order, tracking: paid.tracking });
    return Response.json({ url: paid.url });
  } catch (e) {
    console.error("Pesapal start failed:", (e as Error).message);
    return Response.json({ message: "The payment could not be started. Please call the waiter." }, { status: 502 });
  }
}
