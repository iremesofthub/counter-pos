"use client";

import QRCode from "qrcode";
import { useCallback, useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { useConfig } from "@/lib/config";
import { hubBridge, type HubKind, type HubStatus } from "@/lib/hub";
import { usePoll } from "@/lib/usePoll";

type Code = { kind: HubKind; code: string; expires: number; qr: string; devices: number };

const KIND_LABEL: Record<HubKind, string> = { kitchen: "Kitchen screen", waiter: "Waiter phone" };

export default function DevicesPage() {
  // Undefined until asked, null outside the desktop app.
  const [status, setStatus] = useState<HubStatus | null>();
  const [code, setCode] = useState<Code>();
  const [error, setError] = useState("");
  const features = useConfig()?.features;
  const kinds = ([["kitchen", "kitchen"], ["waiter", "tables"]] as const).filter(([, key]) => features?.includes(key)).map(([kind]) => kind);

  const load = useCallback(() => {
    const hub = hubBridge();
    if (!hub) return setStatus(null);
    hub.status().then((next) => {
      setStatus(next);
      // A code is finished once a device used it or its time ran out.
      setCode((c) => (c && (next.devices.length > c.devices || Date.now() > c.expires) ? undefined : c));
    }).catch(() => {});
  }, []);
  usePoll(load, 2000);

  async function act(task: () => Promise<unknown>) {
    setError("");
    try {
      await task();
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function pair(kind: HubKind) {
    const made = await hubBridge()!.pairCode(kind);
    const qr = status?.addresses[0] ? await QRCode.toDataURL(`${status.addresses[0]}/#code=${made.code}`, { width: 220, margin: 1 }) : "";
    setCode({ kind, ...made, qr, devices: status?.devices.length ?? 0 });
  }

  return (
    <>
      <PageHeader title="Kitchen and waiter devices" description="Connect phones and tablets to this computer over the shop Wi-Fi." />
      {status === null && <div className="card p-4">Open this page in the Counter Cashier app on the cashier computer.</div>}
      {status && (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <section className="card space-y-3 p-4">
            <h2 className="font-semibold">Wi-Fi hub</h2>
            <p className="text-muted">Kitchen screens get orders over the shop Wi-Fi, even without internet. Waiter phones can sign in but cannot take orders yet.</p>
            <p>{status.running ? <span className="text-ok">On</span> : <span className="text-muted">Off</span>}</p>
            <button type="button" className={status.enabled ? "btn" : "btn btn-primary"} onClick={() => act(() => hubBridge()!.setEnabled(!status.enabled))}>
              {status.enabled ? "Switch off" : "Switch on"}
            </button>
            {(status.error || error) && <p role="alert" className="text-bad">{status.error || error}</p>}
            {status.running && (status.addresses.length
              ? <p>Devices open: {status.addresses.map((a) => <span key={a} className="block font-medium">{a}</span>)}</p>
              : <p className="text-warn">This computer is not on a network. Connect it to the shop Wi-Fi.</p>)}
            {status.running && <p className="text-muted">Use a password-protected Wi-Fi that customers are not on. If Windows asks about network access, choose Allow.</p>}
          </section>

          {status.running && (
            <section className="card space-y-3 p-4">
              <h2 className="font-semibold">Pair a device</h2>
              <div className="flex flex-wrap gap-2">
                {kinds.map((kind) => <button key={kind} type="button" className="btn" onClick={() => act(() => pair(kind))}>Add a {KIND_LABEL[kind].toLowerCase()}</button>)}
              </div>
              {features && !kinds.length && <p className="text-muted">Switch on food preparation or table service first.</p>}
              {code && (
                <div className="space-y-2">
                  <p>Code for one {KIND_LABEL[code.kind].toLowerCase()}, good for 5 minutes:</p>
                  <p className="text-3xl font-semibold tracking-widest">{code.code}</p>
                  {/* eslint-disable-next-line @next/next/no-img-element -- a data URL made here */}
                  {code.qr && <img src={code.qr} alt="QR code that opens the pairing page" width={220} height={220} className="rounded-lg" />}
                </div>
              )}
            </section>
          )}

          <section className="card p-4">
            <h2 className="mb-2 font-semibold">Paired devices</h2>
            {status.devices.length === 0 && <p className="text-muted">None yet.</p>}
            {status.devices.map((d) => (
              <div key={d.id} className="flex items-center justify-between gap-3 border-t border-line py-2">
                <div>
                  <p className="font-medium">{d.name}</p>
                  <p className="text-muted">{KIND_LABEL[d.kind]}{d.person && `, ${d.person} signed in`}</p>
                </div>
                <button type="button" className="btn text-bad" onClick={() => act(() => hubBridge()!.remove(d.id))}>Remove</button>
              </div>
            ))}
          </section>

          {kinds.includes("waiter") && (
            <section className="card p-4">
              <h2 className="mb-2 font-semibold">Who can sign in on a waiter phone</h2>
              <p className="mb-2 text-muted">Each person signs in with their own PIN.</p>
              {status.waiters.map((w, i) => (
                <div key={i} className="flex justify-between gap-3 border-t border-line py-2">
                  <span>{w.name}</span>
                  <span className={w.ready ? "text-ok" : "text-warn"}>{w.ready ? "Ready" : "No PIN here yet"}</span>
                </div>
              ))}
            </section>
          )}
        </div>
      )}
    </>
  );
}
