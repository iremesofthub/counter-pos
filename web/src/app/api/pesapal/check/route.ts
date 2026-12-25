import { rpc } from "@/app/m/api";
import { paymentState, pesapalReady } from "@/lib/pesapal";

/**
 * Asks Pesapal whether a payment completed and, if so, marks the order paid. Used as the page
 * the customer returns to (`t`), as Pesapal's notification, and by the customer's phone.
 * Nothing the caller sends is trusted except the id to ask about.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const tracking = url.searchParams.get("OrderTrackingId") ?? "";
  let paid = false;
  if (tracking && pesapalReady()) {
    try {
      const state = await paymentState(tracking);
      if (state.completed) {
        const result = await rpc<string>("pesapal_confirm", {
          secret: process.env.PESAPAL_CONFIRM_SECRET, tracking, paid_amount: state.amount, pay_method: state.method,
        });
        paid = result === "paid";
      }
    } catch (e) {
      console.error("Pesapal check failed:", (e as Error).message);
    }
  }

  const table = url.searchParams.get("t");
  if (table) return Response.redirect(new URL(`/m#t=${encodeURIComponent(table)}`, url.origin), 303);
  return Response.json({
    paid,
    orderNotificationType: url.searchParams.get("OrderNotificationType"),
    orderTrackingId: tracking,
    orderMerchantReference: url.searchParams.get("OrderMerchantReference"),
    status: 200,
  });
}
