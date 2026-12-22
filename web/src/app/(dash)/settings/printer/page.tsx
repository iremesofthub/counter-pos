"use client";

import { ChefHat, Printer } from "lucide-react";
import { useEffect, useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { db } from "@/lib/db";
import { cleanAddress, DEFAULT_PRINTER, ERROR_KEY, KIND_LABEL, loadPrinter, savePrinter, type PrinterConfig, type PrinterKind, type Slot } from "@/lib/printing/config";
import { pair, printTest } from "@/lib/printing";
import { RECEIPT_TEMPLATES, type ReceiptTemplate } from "@/lib/receipt-templates";
import { supports } from "@/lib/printing/transports";
import { loadSettings } from "@/lib/settings";

const KINDS = Object.keys(KIND_LABEL) as PrinterKind[];
const DIRECT = ["usb", "serial", "bluetooth"] as const;

const COPY = {
  receipt: { title: "Receipt printer", Icon: Printer, off: KIND_LABEL.browser, saved: "Saved. Receipts on this device now use this printer." },
  kitchen: { title: "Kitchen printer", Icon: ChefHat, off: "No kitchen printer", saved: "Saved. Kitchen tickets on this device now use this printer." },
};

function PrinterForm({ slot }: { slot: Slot }) {
  const copy = COPY[slot];
  const [form, setForm] = useState<PrinterConfig>(DEFAULT_PRINTER);
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string }>();
  const [lastError, setLastError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    loadPrinter(slot).then((p) => { setForm(p); setReady(true); });
    db.meta.get(ERROR_KEY[slot]).then((r) => setLastError(r ? String(r.value) : ""));
  }, [slot]);

  const set = <K extends keyof PrinterConfig>(key: K, value: PrinterConfig[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setMessage(undefined);
  };

  const network = form.kind === "epson" || form.kind === "star" || form.kind === "network";
  const direct = (DIRECT as readonly string[]).includes(form.kind);
  const unsupported = direct && !supports[form.kind as (typeof DIRECT)[number]]();
  const noAddress = "Type the printer's network address, like 192.168.1.50.";

  async function save(next = form) {
    if (network && !cleanAddress(next.address)) {
      setMessage({ ok: false, text: noAddress });
      return false;
    }
    await savePrinter({ ...next, address: network ? cleanAddress(next.address)! : next.address }, slot);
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

  return (
    <form className="card space-y-4 p-4" onSubmit={async (e) => { e.preventDefault(); if (await save()) setMessage({ ok: true, text: copy.saved }); }}>
      <h2 className="flex items-center gap-2 text-[15px] font-semibold">
        <span className="grid size-8 place-items-center rounded-lg bg-accent/10 text-link"><copy.Icon size={16} /></span>{copy.title}
      </h2>

      <label className="block space-y-1">
        <span className="font-medium">Connection</span>
        <select className="field" value={form.kind} disabled={!ready} onChange={(e) => set("kind", e.target.value as PrinterKind)}>
          {KINDS.map((k) => <option key={k} value={k}>{k === "browser" ? copy.off : KIND_LABEL[k]}</option>)}
        </select>
      </label>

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
            <select className="field" value={form.columns} onChange={(e) => set("columns", Number(e.target.value) as 42 | 32)}>
              <option value={42}>80 mm</option>
              <option value={32}>58 mm</option>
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
            await printTest({ ...form, address: cleanAddress(form.address) ?? form.address }, (await loadSettings()).name);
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
          <p><strong>Epson ePOS and Star WebPRNT</strong> printers need to be on the same network as this device, with their network service switched on in the printer&apos;s own settings page.</p>
          <p><strong>USB:</strong> on Windows the printer&apos;s own driver blocks direct USB. If Connect fails to print, choose the COM port option.</p>
          <p><strong>Bluetooth:</strong> pair again here if the printer stops answering after the page is reloaded.</p>
          <p><strong>Kitchen printer:</strong> set it up on the device that sits by the kitchen printer (the till or a tablet, kept open on the app). Every new order it sees, from a till sale or a table order the waiter accepted, prints by itself: items large, no prices. Nobody in the kitchen touches anything. Any ticket can be printed again from the Kitchen screen.</p>
          <p>If the receipt printer cannot be reached, the normal browser print window opens instead, so the customer is never left without a receipt.</p>
        </aside>
      </div>
    </>
  );
}
