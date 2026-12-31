"use client";

import { ChefHat, Printer } from "lucide-react";
import { useEffect, useState } from "react";
import { usePrintReceipt } from "@/components/Print";
import { db } from "@/lib/db";
import { pair, printOrder, printTest, printWidthCheck } from "@/lib/printing";
import { cleanAddress, defaultPrinter, ERROR_KEY, isDesktopApp, KIND_LABEL, loadPrinter, preselectPrinterName, savePrinter, type PrinterConfig, type PrinterKind, type Slot } from "@/lib/printing/config";
import { listDesktopPrinters } from "@/lib/printing/desktop";
import { supports } from "@/lib/printing/transports";
import { RECEIPT_TEMPLATES, type ReceiptTemplate } from "@/lib/receipt-templates";
import { loadSettings } from "@/lib/settings";
import type { Order } from "@/lib/types";
import { ConnectionHelp } from "./ConnectionHelp";

/** A made-up order, so the chosen receipt design can be seen on paper. It is never saved. */
const TEST_ORDER: Omit<Order, "createdAt"> = {
  id: "test-print", receiptNo: "TEST-000000", orderNo: 0, type: "dine-in", table: "1",
  lines: [{ productId: "test", name: "Test item", unitPrice: 1000, qty: 1, choices: [] }],
  total: 1000, method: "cash", tendered: 1000, cashier: "", status: "paid", prepStatus: "served", printCount: 0,
  note: "TEST PRINT, not a sale",
};

const DIRECT = ["usb", "serial", "bluetooth"] as const;
const NO_ADDRESS = "Type the printer's network address, like 192.168.1.50.";

const isNetwork = (kind: PrinterKind) => kind === "epson" || kind === "star" || kind === "network";
const isDirect = (kind: PrinterKind): kind is (typeof DIRECT)[number] => (DIRECT as readonly string[]).includes(kind);

const COPY = {
  receipt: { title: "Receipt printer", about: "The customer's receipt, at this till.", Icon: Printer, off: KIND_LABEL.browser, saved: "Saved. Receipts on this device now use this printer." },
  kitchen: { title: "Kitchen printer", about: "Order tickets for the kitchen: large items, no prices.", Icon: ChefHat, off: "No kitchen printer", saved: "Saved. Kitchen tickets on this device now use this printer." },
};

/** One line saying what this device does now, so it can be read without opening anything. */
function status(config: PrinterConfig, slot: Slot): { text: string; ready: boolean } {
  if (config.kind === "browser") return slot === "kitchen" ? { text: "Off", ready: false } : { text: "Print window", ready: true };
  const target = isNetwork(config.kind) ? config.address : config.kind === "windows" ? config.printerName : config.device;
  return target ? { text: target, ready: true } : { text: "Not finished", ready: false };
}

export function PrinterForm({ slot }: { slot: Slot }) {
  const copy = COPY[slot];
  const print = usePrintReceipt();
  const [form, setForm] = useState<PrinterConfig>(() => defaultPrinter(slot, false));
  const [stored, setStored] = useState<PrinterConfig>();
  const [desktop, setDesktop] = useState(false);
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string }>();
  const [lastError, setLastError] = useState("");
  const [busy, setBusy] = useState(false);
  const [windowsPrinters, setWindowsPrinters] = useState<string[]>([]);
  const [printersError, setPrintersError] = useState("");

  // The Windows queue kind is offered for receipts in the desktop app only.
  // It is detected after mounting so server and client render the same options.
  const kinds = (Object.keys(KIND_LABEL) as PrinterKind[]).filter((kind) => kind !== "windows" || (desktop && slot === "receipt"));

  useEffect(() => {
    let alive = true;
    (async () => {
      const inDesktop = isDesktopApp();
      let next = await loadPrinter(slot);
      if (!alive) return;
      setStored(next);
      setDesktop(inDesktop);
      if (inDesktop && slot === "receipt") {
        try {
          const names = await listDesktopPrinters();
          if (!alive) return;
          setWindowsPrinters(names);
          if (next.kind === "windows") {
            next = { ...next, printerName: preselectPrinterName(names, next.printerName) };
          }
        } catch (e) {
          if (alive) setPrintersError(`Could not list installed printers: ${(e as Error).message || e}`);
        }
      }
      if (!alive) return;
      setForm(next);
      setReady(true);
      const row = await db.meta.get(ERROR_KEY[slot]).catch(() => undefined);
      if (alive) setLastError(row ? String(row.value) : "");
    })().catch((e) => {
      if (!alive) return;
      setMessage({ ok: false, text: (e as Error).message || "Could not load the printer settings." });
      setReady(true);
    });
    return () => { alive = false; };
  }, [slot]);

  const set = <K extends keyof PrinterConfig>(key: K, value: PrinterConfig[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setMessage(undefined);
  };

  const network = isNetwork(form.kind);
  const unsupported = isDirect(form.kind) && !supports[form.kind]();
  const badge = stored && status(stored, slot);
  const unsaved = ready && !!stored && JSON.stringify(stored) !== JSON.stringify(form);

  async function refreshPrinters() {
    setPrintersError("");
    try {
      const names = await listDesktopPrinters();
      setWindowsPrinters(names);
      setForm((f) => (f.kind === "windows" && !f.printerName.trim()
        ? { ...f, printerName: preselectPrinterName(names, "") }
        : f));
    } catch (e) {
      setPrintersError(`Could not list installed printers: ${(e as Error).message || e}`);
    }
  }

  /** Stores the settings and returns them as stored; throws what still has to be filled in. */
  async function save(next = form): Promise<PrinterConfig> {
    if (isNetwork(next.kind) && !cleanAddress(next.address)) throw new Error(NO_ADDRESS);
    if (next.kind === "windows" && !next.printerName.trim()) throw new Error("Choose an installed Windows printer.");
    const clean: PrinterConfig = {
      ...next,
      printerName: next.printerName.trim(),
      address: isNetwork(next.kind) ? cleanAddress(next.address)! : next.address,
    };
    await savePrinter(clean, slot);
    setForm(clean);
    setStored(clean);
    return clean;
  }

  async function run(job: () => Promise<string>) {
    setBusy(true);
    setMessage(undefined);
    try {
      setMessage({ ok: true, text: await job() });
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message || "Nothing was chosen." });
    }
    setBusy(false);
  }

  const selectedPrinter = form.printerName.trim();
  const printerOptions = selectedPrinter && !windowsPrinters.includes(selectedPrinter)
    ? [selectedPrinter, ...windowsPrinters]
    : windowsPrinters;

  return (
    <form className="card space-y-4 p-4" onSubmit={(e) => { e.preventDefault(); void run(async () => { await save(); return copy.saved; }); }}>
      <div className="flex flex-wrap items-center gap-3">
        <span className="grid size-9 place-items-center rounded-lg bg-accent/10 text-link"><copy.Icon size={18} /></span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold">{copy.title}</h2>
          <p className="text-sm text-muted">{copy.about}</p>
        </div>
        {badge && <span className={`text-sm font-medium ${badge.ready ? "text-ok" : "text-muted"}`}>{badge.text}</span>}
      </div>

      <div className="space-y-2">
        <label className="block space-y-1">
          <span className="font-medium">How is the printer connected?</span>
          <select
            className="field"
            value={form.kind}
            disabled={!ready}
            onChange={(e) => {
              const kind = e.target.value as PrinterKind;
              setForm((f) => ({
                ...f,
                kind,
                ...(kind === "windows" ? { printerName: preselectPrinterName(windowsPrinters, f.printerName) } : {}),
              }));
              setMessage(undefined);
            }}
          >
            {kinds.map((k) => <option key={k} value={k}>{k === "browser" ? copy.off : KIND_LABEL[k]}</option>)}
          </select>
        </label>
        <ConnectionHelp kind={form.kind} slot={slot} />
      </div>

      {form.kind === "windows" && (
        <div className="space-y-1">
          <label className="block space-y-1">
            <span className="font-medium">Windows printer</span>
            <div className="flex flex-wrap gap-2">
              <select className="field min-w-0 flex-1" value={form.printerName} disabled={!ready} onChange={(e) => set("printerName", e.target.value)}>
                {!selectedPrinter && <option value="">Choose an installed printer…</option>}
                {printerOptions.map((name) => (
                  <option key={name} value={name}>{name}{windowsPrinters.includes(name) ? "" : " (not installed)"}</option>
                ))}
              </select>
              <button type="button" className="btn" disabled={!ready || busy} onClick={() => { void refreshPrinters(); }}>Refresh</button>
            </div>
          </label>
          {printersError && <span role="alert" className="block text-sm text-bad">{printersError}</span>}
          {!printersError && ready && windowsPrinters.length === 0 && (
            <span role="alert" className="block text-sm text-bad">No Windows printers are installed. Install the printer driver, then press Refresh.</span>
          )}
        </div>
      )}

      {network && (
        <label className="block space-y-1">
          <span className="font-medium">Printer address</span>
          <input className="field" inputMode="url" placeholder="192.168.1.50" value={form.address} onChange={(e) => set("address", e.target.value)} />
          <span className="block text-sm text-muted">To see it, hold the feed button while switching the printer on. It prints a status page.</span>
        </label>
      )}

      {isDirect(form.kind) && (
        unsupported
          ? <p role="alert" className="text-bad">This browser cannot do that. Use Chrome or Edge.</p>
          : (
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" className="btn" disabled={busy} onClick={() => run(async () => {
                const found = await pair(form.kind as (typeof DIRECT)[number]);
                await save({ ...form, device: found.name, deviceId: found.id });
                return `Connected: ${found.name}.`;
              })}>Connect a printer</button>
              <span className="text-muted">{form.device ? `Paired: ${form.device}` : "No printer paired on this device."}</span>
            </div>
          )
      )}

      {slot === "receipt" && (
        <label className="block space-y-1">
          <span className="font-medium">Receipt design</span>
          <select className="field" value={form.template} disabled={!ready} onChange={(e) => set("template", e.target.value as ReceiptTemplate)}>
            {RECEIPT_TEMPLATES.map((template) => <option key={template.id} value={template.id}>{template.label}</option>)}
          </select>
          <span className="block text-sm text-muted">{RECEIPT_TEMPLATES.find((template) => template.id === form.template)?.description}</span>
        </label>
      )}

      {form.kind !== "browser" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1">
            <span className="font-medium">Paper width</span>
            <select className="field" value={form.columns} onChange={(e) => set("columns", Number(e.target.value) as 42 | 32)}>
              <option value={42}>80 mm (wide)</option>
              <option value={32}>58 mm (narrow)</option>
            </select>
            <span className="block text-sm text-muted">If the right side of the receipt is cut off, choose 58 mm.</span>
          </label>
          <div className="space-y-2 sm:pt-6">
            <label className="flex items-center gap-2"><input type="checkbox" checked={form.cut} onChange={(e) => set("cut", e.target.checked)} />Cut the paper after each {slot === "kitchen" ? "ticket" : "receipt"}</label>
            {slot === "receipt"
              ? <label className="flex items-center gap-2"><input type="checkbox" checked={form.drawer} onChange={(e) => set("drawer", e.target.checked)} />Open the cash drawer on cash sales</label>
              : <label className="flex items-center gap-2"><input type="checkbox" checked={form.auto} onChange={(e) => set("auto", e.target.checked)} />Print each new order by itself</label>}
          </div>
        </div>
      )}

      {message && <p role={message.ok ? "status" : "alert"} className={message.ok ? "text-ok" : "text-bad"}>{message.text}</p>}
      {lastError && <p className="text-sm text-bad">Last print problem: {lastError}</p>}

      <div className="flex flex-wrap items-center gap-2">
        <button className="btn btn-primary" disabled={!ready || busy}>Save</button>
        {form.kind !== "browser" && (
          <button type="button" className="btn" disabled={busy || unsupported} onClick={() => run(async () => {
            const config = await save();
            const settings = await loadSettings();
            // The receipt printer prints a made-up sale in the chosen design and width; the kitchen, a short page.
            if (slot === "receipt") await printOrder({ ...config, drawer: false }, { ...TEST_ORDER, createdAt: Date.now() }, settings);
            else await printTest(config, settings.name);
            await db.meta.delete(ERROR_KEY[slot]);
            setLastError("");
            return "Sent. A test page should be coming out of the printer.";
          })}>Print a test page</button>
        )}
        {slot === "receipt" && form.kind !== "browser" && (
          <button type="button" className="btn" disabled={busy || unsupported} onClick={() => run(async () => {
            await printWidthCheck(await save());
            return "Sent. If the 80 mm line shows END on the same line, choose 80 mm. If not, choose 58 mm, then Save.";
          })}>Check paper width</button>
        )}
        {slot === "receipt" && form.kind === "browser" && (
          <button type="button" className="btn" disabled={!ready || busy} onClick={() => run(async () => {
            // Saved first: the print window uses the design stored on this device.
            await save();
            print({ ...TEST_ORDER, createdAt: Date.now() });
            return "A test receipt is opening in the print window.";
          })}>Print a test page</button>
        )}
        {unsaved && <span className="text-sm text-muted">Changes not saved yet.</span>}
      </div>
    </form>
  );
}
