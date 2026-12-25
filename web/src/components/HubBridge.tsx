"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useEffect } from "react";
import { inStates, place, preparedLines, WINDOW_MS } from "@/app/kitchen/tickets";
import { db } from "@/lib/db";
import { hubBridge, type Ticket } from "@/lib/hub";
import { moveTicket } from "@/lib/kitchen";
import { lineOptionLabels } from "@/lib/options";
import { syncNow } from "@/lib/sync";

const EVERY_MS = 5_000;

/** What the kitchen screen needs to show, and nothing about money. */
async function tickets(): Promise<Ticket[]> {
  const [orders, products] = await Promise.all([db.orders.where("createdAt").above(Date.now() - WINDOW_MS).toArray(), db.products.toArray()]);
  return inStates(orders, ["new", "preparing", "ready"]).map((o) => ({
    id: o.id,
    orderNo: o.orderNo,
    place: place(o),
    status: o.prepStatus,
    createdAt: o.createdAt,
    note: o.note ?? "",
    lines: preparedLines(o, products).map((l) => ({ qty: l.qty, name: l.name, options: lineOptionLabels(l, " · ") })),
  }));
}

/** On the cashier computer: gives the Wi-Fi hub the staff and orders, and saves what the kitchen changes. */
export function HubBridge() {
  const saved = useLiveQuery(async () => {
    const [business, staff] = await Promise.all([db.meta.get("business"), db.meta.get("staff")]);
    return business ? { business: String(business.value), staff: staff ? String(staff.value) : "" } : null;
  });
  const business = saved?.business;
  const staff = saved?.staff;
  const open = useLiveQuery(tickets);

  useEffect(() => {
    if (business && staff) hubBridge()?.setStaff(business, JSON.parse(staff)).catch(() => {});
  }, [business, staff]);

  // Sent on every change, and again every few seconds so the hub knows this app is still here.
  useEffect(() => {
    const hub = hubBridge();
    if (!hub || !business || !open) return;
    const send = () => hub.setOrders(business, open).catch(() => {});
    void send();
    const timer = setInterval(send, EVERY_MS);
    return () => clearInterval(timer);
  }, [business, open]);

  useEffect(() => {
    const hub = hubBridge();
    if (!hub) return;
    let busy = false;
    const take = async () => {
      if (busy) return;
      busy = true;
      try {
        const changes = await hub.changes();
        for (const change of changes) await moveTicket(change.id, change.status);
        if (changes.length) {
          await hub.saved(changes.map((c) => c.seq));
          syncNow().catch(() => {});
        }
      } catch {
        // Not acknowledged, so the hub offers them again.
      } finally {
        busy = false;
      }
    };
    void take();
    const stop = hub.onChanges(take);
    const timer = setInterval(take, EVERY_MS);
    return () => {
      stop();
      clearInterval(timer);
    };
  }, []);
  return null;
}
