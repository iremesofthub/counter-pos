"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { db } from "@/lib/db";
import { printOrder } from "@/lib/printing";
import { defaultPrinter, isDesktopApp, loadPrinter } from "@/lib/printing/config";
import { FRESH_MS, printNewTickets } from "@/lib/printing/watch";
import { currentActor } from "@/lib/sales";
import { useSettings } from "@/lib/settings";
import type { Order } from "@/lib/types";
import { Receipt } from "./Receipt";

const PrintContext = createContext<(order: Order) => void>(() => {});
export const usePrintReceipt = () => useContext(PrintContext);

const PRINT_DELAY_MS = 50;

type Failure = { order: Order; message: string };

function errorText(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  const text = String(error ?? "").trim();
  return text || "The receipt could not be printed.";
}

async function recordPrinted(orderId: string): Promise<void> {
  // Queue the new print count for upload in the same transaction, so a pull from the
  // server cannot put the old count back before this device has sent the new one.
  await db.transaction("rw", [db.orders, db.outbox], async () => {
    const changed = await db.orders.where("id").equals(orderId).modify((o) => { o.printCount += 1; });
    if (changed) await db.outbox.add({ id: crypto.randomUUID(), table: "orders", recordId: orderId, at: Date.now(), change: "printCount" });
  });
}

/**
 * Browser printing: the receipt is rendered outside the app and the print dialog opened.
 * The browser does not report whether paper came out, so printCount counts print requests.
 *
 * Desktop printing: a configured Windows printer receives ESC/POS directly and never opens
 * the browser dialog. A failed direct print leaves the sale saved, shows a Retry message,
 * and only increases printCount after a successful send.
 */
export function PrintProvider({ children }: { children: React.ReactNode }) {
  const [dialogOrder, setDialogOrder] = useState<Order | null>(null);
  const [job, setJob] = useState<{ order: Order; n: number } | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [retrying, setRetrying] = useState(false);
  const retryingRef = useRef(false);

  const settings = useSettings();
  const desktop = isDesktopApp();
  // The receipt template is a per-device setting, so the browser print dialog needs it too.
  const printer = useLiveQuery(() => loadPrinter("receipt"), []) ?? defaultPrinter("receipt", desktop);
  // Read when the job runs, so a settings change cannot start a second print.
  const latest = useRef(settings);
  useEffect(() => { latest.current = settings; });

  const attempt = useCallback(async (order: Order) => {
    const config = await loadPrinter("receipt");

    // Explicit "Browser print" choice, and the normal web version's default.
    if (config.kind === "browser") {
      window.print();
      await db.meta.delete("printerError").catch(() => {});
      await recordPrinted(order.id).catch((error) => { console.error("Could not record receipt print count", error); });
      setFailure((current) => (current?.order.id === order.id ? null : current));
      setDialogOrder((current) => (current?.id === order.id ? null : current));
      return;
    }

    try {
      await printOrder(config, order, latest.current);
    } catch (error) {
      const message = errorText(error);
      await db.meta.put({ key: "printerError", value: message }).catch(() => {});
      if (isDesktopApp()) {
        // Never fall back to window.print() for desktop receipts. Keep the sale saved and
        // show the cashier what happened, with a Retry button.
        setFailure({ order, message });
        setDialogOrder((current) => (current?.id === order.id ? null : current));
        return;
      }
      // Normal browser version: keep the dialog fallback so the customer still gets a receipt.
      window.print();
      await recordPrinted(order.id).catch((recordError) => { console.error("Could not record receipt print count", recordError); });
      setDialogOrder((current) => (current?.id === order.id ? null : current));
      return;
    }

    // Only a successful send increases printCount and clears the last printer error.
    await db.meta.delete("printerError").catch(() => {});
    await recordPrinted(order.id).catch((error) => { console.error("Could not record receipt print count", error); });
    setFailure((current) => (current?.order.id === order.id ? null : current));
    setDialogOrder((current) => (current?.id === order.id ? null : current));
  }, []);

  // The receipt names whoever is printing it now; the saved sale keeps who sold it.
  async function print(order: Order) {
    const next = { ...order, cashier: await currentActor().catch(() => order.cashier) };
    setDialogOrder(next);
    setJob((current) => ({ order: next, n: (current?.n ?? 0) + 1 }));
  }

  useEffect(() => {
    if (!job) return;
    const timer = setTimeout(() => { void attempt(job.order); }, PRINT_DELAY_MS);
    return () => clearTimeout(timer);
  }, [job, attempt]);

  async function retry() {
    if (!failure || retryingRef.current) return;
    retryingRef.current = true;
    setRetrying(true);
    const order = failure.order;
    setDialogOrder(order);
    try {
      await attempt(order);
    } finally {
      retryingRef.current = false;
      setRetrying(false);
    }
  }

  // Kitchen tickets stay off by default; this only runs when a kitchen printer is explicitly set up.
  const fresh = useLiveQuery(() => db.orders.where("createdAt").above(Date.now() - FRESH_MS).toArray());
  useEffect(() => {
    if (!fresh?.length) return;
    printNewTickets(fresh).catch(() => {});
  }, [fresh]);

  return (
    <PrintContext.Provider value={print}>
      {children}
      {dialogOrder && createPortal(<div id="print-root"><Receipt order={dialogOrder} settings={settings} template={printer.template} /></div>, document.body)}
      {failure && createPortal(
        <div role="alert" className="fixed inset-x-4 bottom-4 z-[9999] mx-auto flex max-w-2xl flex-wrap items-center gap-3 rounded-xl border-2 border-bad bg-surface p-4 text-text shadow-2xl">
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-bad">Receipt did not print</p>
            <p className="text-sm break-words">{failure.message}</p>
            <p className="text-sm text-muted">The sale is saved. Check the printer and try again.</p>
          </div>
          <button type="button" className="btn btn-primary min-h-12" disabled={retrying} onClick={() => { void retry(); }}>
            {retrying ? "Retrying…" : "Retry"}
          </button>
        </div>,
        document.body,
      )}
    </PrintContext.Provider>
  );
}
