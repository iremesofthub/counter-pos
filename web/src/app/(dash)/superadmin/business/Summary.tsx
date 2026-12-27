"use client";

import { AlertTriangle, BookOpen, ShoppingCart, TrendingUp, Users } from "lucide-react";
import { useCallback } from "react";
import { StatCard, StatRow } from "@/components/ui";
import { feature, TYPE_LABEL } from "@/lib/features";
import { addDays, call, day, Failed, kigaliToday, num, rwf, Section, useLoad } from "../shared";
import type { Sales, TabProps } from "./types";

export function Summary({ details }: TabProps) {
  const { business: b, staff, products, stock, tables } = details;
  const load = useCallback(() => {
    const to = kigaliToday();
    return call<Sales>("superadmin_sales", { target: b.id, from_day: addDays(to, -29), to_day: to });
  }, [b.id]);
  const { data: sales, error, reload } = useLoad(load);
  const low = stock.filter((s) => s.onHand <= s.reorderLevel).length;
  const todays = sales?.days.find((d) => d.name === kigaliToday());
  const facts: [string, string][] = [
    ["Branch", b.branch || "None"],
    ["Phone", b.phone || "Not set"],
    ["Address", b.address || "Not set"],
    ["Joined", day(b.createdAt)],
    ["Business types", b.types.map((t) => TYPE_LABEL[t]).join(", ") || "None"],
    ["Features on", b.features.map((f) => feature(f)?.label ?? f).join(", ") || "Only the basics"],
    ["Last day with a sale", !sales ? "…" : sales.days[0] ? day(sales.days[0].name) : "None in 30 days"],
  ];

  return (
    <div className="space-y-4">
      {error && <Failed message={error} retry={reload} />}
      <StatRow>
        <StatCard label="Sales today" value={sales ? rwf(todays?.total ?? 0) : "…"} icon={ShoppingCart} tone="ok">{sales ? `${num(todays?.count ?? 0)} orders` : "Loading"}</StatCard>
        <StatCard label="Sales, 30 days" value={sales ? rwf(sales.total) : "…"} icon={TrendingUp}>{sales ? `${num(sales.count)} orders` : "Loading"}</StatCard>
        <StatCard label="People" value={num(staff.length)} icon={Users}>{num(tables.length)} tables</StatCard>
        <StatCard label="Low stock" value={num(low)} icon={AlertTriangle} tone={low ? "warn" : "brand"}>of {num(stock.length)} items</StatCard>
      </StatRow>
      <Section title="About this business">
        <dl className="grid gap-x-6 gap-y-3 p-4 sm:grid-cols-2">
          {facts.map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="text-xs text-muted">{label}</dt>
              <dd className="break-words font-medium">{value}</dd>
            </div>
          ))}
          <div>
            <dt className="text-xs text-muted">Menu</dt>
            <dd className="flex items-center gap-2 font-medium"><BookOpen size={14} />{num(products.length)} products, {num(products.filter((p) => !p.available).length)} sold out</dd>
          </div>
        </dl>
      </Section>
    </div>
  );
}
