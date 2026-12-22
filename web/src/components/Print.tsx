"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { db } from "@/lib/db";
import { printOrder } from "@/lib/printing";
import { DEFAULT_PRINTER, loadPrinter } from "@/lib/printing/config";
import { FRESH_MS, printNewTickets } from "@/lib/printing/watch";
import { useSettings } from "@/lib/settings";
import type { Order } from "@/lib/types";
import { Receipt } from "./Receipt";

const PrintContext = createContext<(order: Order) => void>(() => {});
export const usePrintReceipt = () => useContext(PrintContext);

/**
 * Browser printing: the receipt is rendered outside the app and the print dialog opened.
 * The browser does not report whether paper came out, so printCount counts print requests.
 */
export function PrintProvider({ children }: { children: React.ReactNode }) {
  const [order, setOrder] = useState<Order | null>(null);

  const settings = useSettings();
  // The receipt template is a per-device setting, so the browser print dialog needs it too.
  const printer = useLiveQuery(() => loadPrinter("receipt"), []) ?? DEFAULT_PRINTER;
  // Read when the job runs, so a settings change cannot start a second print.
  const latest = useRef(settings);
  useEffect(() => { latest.current = settings; });

  function print(next: Order) {
    flushSync(() => setOrder(next));
  }

  // Kitchen tickets come out by themselves: the kitchen never has to touch a printer.
  // Does nothing unless this device has a kitchen printer set up.
  const fresh = useLiveQuery(() => db.orders.where("createdAt").above(Date.now() - FRESH_MS).toArray());
  useEffect(() => {
    if (!fresh?.length) return;
    printNewTickets(fresh).catch(() => {});
  }, [fresh]);

  useEffect(() => {
    if (!order) return;
    const timer = setTimeout(async () => {
      // A printer set up for this device gets the receipt directly; if it cannot be reached
      // the browser's print dialog opens instead, so a sale is never left without a receipt.
      const config = await loadPrinter("receipt");
      let sent = false;
      if (config.kind !== "browser") {
        try {
          await printOrder(config, order, latest.current);
          sent = true;
          await db.meta.delete("printerError");
        } catch (e) {
          await db.meta.put({ key: "printerError", value: (e as Error).message });
        }
      }
      if (!sent) window.print();
      // Queue the new print count for upload in the same transaction, so a pull from the
      // server cannot put the old count back before this device has sent the new one.
      await db.transaction("rw", [db.orders, db.outbox], async () => {
        const changed = await db.orders.where("id").equals(order.id).modify((o) => { o.printCount += 1; });
        if (changed) await db.outbox.add({ id: crypto.randomUUID(), table: "orders", recordId: order.id, at: Date.now() });
      });
      setOrder(null);
    }, 50);
    return () => clearTimeout(timer);
  }, [order]);

  return (
    <PrintContext.Provider value={print}>
      {children}
      {order && createPortal(<div id="print-root"><Receipt order={order} settings={settings} template={printer.template} /></div>, document.body)}
    </PrintContext.Provider>
  );
}
