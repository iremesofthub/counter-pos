import { Banknote, Receipt, ShoppingBag, UtensilsCrossed } from "lucide-react";
import { Change, StatCard, StatRow } from "@/components/ui";
import { money } from "@/lib/calc";
import type { Order } from "@/lib/types";

export function figures(orders: Order[]) {
  const paid = orders.filter((o) => o.status === "paid");
  const sales = paid.reduce((sum, o) => sum + o.total, 0);
  return {
    sales,
    orders: paid.length,
    items: paid.reduce((sum, o) => sum + o.lines.reduce((n, l) => n + l.qty, 0), 0),
    average: paid.length ? Math.round(sales / paid.length) : 0,
  };
}

export function Stats({ today, yesterday }: { today: Order[]; yesterday: Order[] }) {
  const a = figures(today);
  const b = figures(yesterday);
  return (
    <StatRow>
      <StatCard label="Today’s Sales" value={money(a.sales)} icon={ShoppingBag}><Change now={a.sales} before={b.sales} percent /></StatCard>
      <StatCard label="Total Orders" value={String(a.orders)} icon={Receipt}><Change now={a.orders} before={b.orders} /></StatCard>
      <StatCard label="Items Sold" value={String(a.items)} icon={UtensilsCrossed}><Change now={a.items} before={b.items} /></StatCard>
      <StatCard label="Average Order" value={money(a.average)} icon={Banknote} tone="ok"><Change now={a.average} before={b.average} percent /></StatCard>
    </StatRow>
  );
}
