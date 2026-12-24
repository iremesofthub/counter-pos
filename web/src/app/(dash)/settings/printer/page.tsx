"use client";

import { ChefHat, Printer } from "lucide-react";
import { useEffect, useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { db } from "@/lib/db";
import { cleanAddress, ERROR_KEY, KIND_LABEL, loadPrinter, preselectPrinterName, savePrinter, type PrinterConfig, type PrinterKind, type Slot, defaultPrinter, isDesktopApp } from "@/lib/printing/config";
import { listDesktopPrinters } from "@/lib/printing/desktop";
import { pair, printTest } from "@/lib/printing";
import { RECEIPT_TEMPLATES, type ReceiptTemplate } from "@/lib/receipt-templates";
import { supports } from "@/lib/printing/transports";
import { loadSettings } from "@/lib/settings";

const DIRECT = ["usb", "serial", "bluetooth"] as const;

const COPY = {
  receipt: { title: "Receipt printer", Icon: Printer, off: KIND_LABEL.browser, saved: "Saved. Receipts on this device now use this printer." },
  kitchen: { title: "Kitchen printer", Icon: ChefHat, off: "No kitchen printer", saved: "Saved. Kitchen tickets on this device now use this printer." },
};

function PrinterForm({ slot }: { slot: Slot }) {
  const copy = COPY[slot];
  const [form, setForm] = useState<PrinterConfig>(() => defaultPrinter(slot, false));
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
      setDesktop(inDesktop);
      if (inDesktop && slot === "receipt") {
        try {
          const names = await listDesktopPrinters();
          if (!alive) return;
          setWindowsPrinters(names);
          if (next.kind === "windows") {
            next = { ...next, columns: 42, printerName: preselectPrinterName(names, next.printerName) };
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

  const network = form.kind === "epson" || form.kind === "star" || form.kind === "network";
  const direct = (DIRECT as readonly string[]).includes(form.kind);
  const unsupported = direct && !supports[form.kind as (typeof DIRECT)[number]]();
  const noAddress = "Type the printer's network address, like 192.168.1.50.";

  async function refreshPrinters() {
    setPrintersError("");
    try {
      const names = await listDesktopPrinters();
      setWindowsPrinters(names);
      setForm((f) => (f.kind === "windows" && !f.printerName.trim()
        ? { ...f, columns: 42, printerName: preselectPrinterName(names, "") }
        : f));
    } catch (e) {
      setPrintersError(`Could not list installed printers: ${(e as Error).message || e}`);
    }
  }

  async function save(next = form) {
    if (network && !cleanAddress(next.address)) {
      setMessage({ ok: false, text: noAddress });
      return false;
    }
    if (next.kind === "windows" && !next.printerName.trim()) {
      setMessage({ ok: false, text: "Choose an installed Windows printer." });
      return false;
    }
    await savePrinter({
      ...next,
      printerName: next.printerName.trim(),
      columns: next.kind === "windows" ? 42 : next.columns,
      address: network ? cleanAddress(next.address)! : next.address,
    }, slot);
    return true;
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
    <form className="card space-y-4 p-4" onSubmit={async (e) => { e.preventDefault(); if (await save()) setMessage({ ok: true, text: copy.saved }); }}>
      <h2 className="flex items-center gap-2 text-[15px] font-semibold">
        <span className="grid size-8 place-items-center rounded-lg bg-accent/10 text-link"><copy.Icon size={16} /></span>{copy.title}
      </h2>

      <label className="block space-y-1">
        <span className="font-medium">Connection</span>
        <select
          className="field"
          value={form.kind}
          disabled={!ready}
          onChange={(e) => {
            const kind = e.target.value as PrinterKind;
            setForm((f) => ({
              ...f,
              kind,
              ...(kind === "windows" ? { columns: 42 as const, printerName: preselectPrinterName(windowsPrinters, f.printerName) } : {}),
            }));
            setMessage(undefined);
          }}
        >
          {kinds.map((k) => <option key={k} value={k}>{k === "browser" ? copy.off : KIND_LABEL[k]}</option>)}
        </select>
      </label>

      {form.kind === "windows" && (
        <div className="block space-y-1">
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
          <span className="block text-sm text-muted">Sends raw ESC/POS straight to this installed Windows queue without a print dialog. Uses 80 mm paper (42 columns).</span>
        </div>
      )}

      {slot === "receipt" && (
        <label className="block space-y-1">
          <span className="font-medium">Receipt template</span>
          <select className="field" value={form.template} disabled={!ready} onChange={(e) => set("template", e.target.value as ReceiptTemplate)}>
            {RECEIPT_TEMPLATES.map((template) => <option key={template.id} value={template.id}>{template.label}</option>)}
          </select>
          <span className="block text-sm text-muted">{RECEIPT_TEMPLATES.find((template) => template.id === form.template)?.description}</span>
        </label>
      )}

      {network && (
        <label className="block space-y-1">
          <span className="font-medium">Printer address</span>
          <input className="field" inputMode="url" placeholder="192.168.1.50" value={form.address} onChange={(e) => set("address", e.target.value)} />
          <span className="block text-sm text-muted">Print the printer&apos;s network status page (hold the feed button while switching it on) to see its address.</span>
        </label>
      )}

      {direct && (
        unsupported
          ? <p role="alert" className="text-bad">This browser cannot do that. Use Chrome or Edge.</p>
          : (
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" className="btn" disabled={busy} onClick={() => run(async () => {
                const found = await pair(form.kind as (typeof DIRECT)[number]);
                const next = { ...form, device: found.name, deviceId: found.id };
                setForm(next);
                await save(next);
                return `Connected: ${found.name}.`;
              })}>Connect a printer</button>
              <span className="text-muted">{form.device ? `Paired: ${form.device}` : "No printer paired on this device."}</span>
            </div>
          )
      )}

      {form.kind !== "browser" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1">
            <span className="font-medium">Paper</span>
            <select className="field" value={form.columns} disabled={form.kind === "windows"} onChange={(e) => set("columns", Number(e.target.value) as 42 | 32)}>
              <option value={42}>80 mm (42 columns)</option>
              <option value={32}>58 mm (32 columns)</option>
            </select>
          </label>
          <div className="space-y-2 pt-6">
            <label className="flex items-center gap-2"><input type="checkbox" checked={form.cut} onChange={(e) => set("cut", e.target.checked)} />Cut the paper after each {slot === "kitchen" ? "ticket" : "receipt"}</label>
            {slot === "receipt"
              ? <label className="flex items-center gap-2"><input type="checkbox" checked={form.drawer} onChange={(e) => set("drawer", e.target.checked)} />Open the cash drawer on cash sales</label>
              : <label className="flex items-center gap-2"><input type="checkbox" checked={form.auto} onChange={(e) => set("auto", e.target.checked)} />Print each new order by itself</label>}
          </div>
        </div>
      )}

      {message && <p role={message.ok ? "status" : "alert"} className={message.ok ? "text-ok" : "text-bad"}>{message.text}</p>}
      {lastError && <p className="text-sm text-muted">Last problem on this device: {lastError}</p>}

      <div className="flex flex-wrap gap-2">
        <button className="btn btn-primary" disabled={!ready || busy}>Save</button>
        {form.kind !== "browser" && (
          <button type="button" className="btn" disabled={busy || unsupported} onClick={() => run(async () => {
            if (!(await save())) throw new Error(noAddress);
            await printTest({ ...form, printerName: form.printerName.trim(), columns: form.kind === "windows" ? 42 : form.columns, address: cleanAddress(form.address) ?? form.address }, (await loadSettings()).name);
            await db.meta.delete(ERROR_KEY[slot]);
            setLastError("");
            return "Sent. A test page should be coming out of the printer.";
          })}>Print a test page</button>
        )}
      </div>
    </form>
  );
}

export default function PrinterPage() {
  return (
    <>
      <PageHeader title="Printers" description="How this device prints. Each counter or tablet has its own settings." />
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-4">
          <PrinterForm slot="receipt" />
          <PrinterForm slot="kitchen" />
        </div>
        <aside className="card space-y-2 p-4 text-sm">
          <h2 className="text-[15px] font-semibold">Good to know</h2>
          <p><strong>Desktop receipts:</strong> choose <strong>Windows printer</strong> and the installed queue (for example POS-80-Series). Receipts print silently on this device. If the printer cannot be reached, the cashier sees a <strong>Retry</strong> message and the sale stays saved.</p>
          <p><strong>Browser print</strong> is for the web version or when you explicitly want the browser print dialog. A4 table QR pages always use the browser print dialog.</p>
          <p><strong>Epson ePOS and Star WebPRNT</strong> printers need to be on the same network as this device, with their network service switched on in the printer&apos;s own settings page.</p>
          <p><strong>USB:</strong> on Windows the printer&apos;s own driver blocks direct USB. If Connect fails to print, choose the COM port option.</p>
          <p><strong>Bluetooth:</strong> pair again here if the printer stops answering after the page is reloaded.</p>
          <p><strong>Kitchen printer:</strong> off by default. Only the client&apos;s receipt prints unless a kitchen printer is explicitly set up on the device by the kitchen printer. Every new order it sees, from a till sale or a table order the waiter accepted, prints by itself: items large, no prices. Any ticket can be printed again from the Kitchen screen.</p>
        </aside>
      </div>
    </>
  );
}
