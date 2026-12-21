"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { db } from "@/lib/db";
import { printOrder, usesDirectPrinter } from "@/lib/printing";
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
      const printer = await usesDirectPrinter();
      let sent = false;
      if (printer) {
        try {
          await printOrder(printer, order, latest.current);
          sent = true;
          await db.meta.delete("printerError");
        } catch (e) {
          await db.meta.put({ key: "printerError", value: (e as Error).message });
        }
      }
      if (!sent) window.print();
      await db.orders.where("id").equals(order.id).modify((o) => { o.printCount += 1; });
      setOrder(null);
    }, 50);
    return () => clearTimeout(timer);
  }, [order]);

  return (
    <PrintContext.Provider value={print}>
      {children}
      {order && createPortal(<div id="print-root"><Receipt order={order} settings={settings} /></div>, document.body)}
    </PrintContext.Provider>
  );
}
