"use client";

import { Download, Printer, QrCode, RefreshCw, Trash2 } from "lucide-react";
import QRCode from "qrcode";
import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { FloorMap } from "@/components/FloorMap";
import { PageHeader } from "@/components/PageHeader";
import { useAccount, useCurrent } from "@/components/useMe";
import { areas, type FloorTable } from "@/lib/floor";
import { loadSettings } from "@/lib/settings";
import { supabase } from "@/lib/supabase";
import { byName, menuLink, nextNames, onlyThisComputer } from "./logic";

type Table = FloorTable & { code: string };
type Menu = { name: string; enabled: boolean; pay_first: boolean; public_url: string };

/** A printable card: the business, the table and its code. */
function TableCard({ table, business, qr }: { table: Table; business: string; qr: string }) {
  return (
    <div style={{ border: "1px solid #999", borderRadius: 12, padding: 16, textAlign: "center", breakInside: "avoid" }}>
      <div style={{ fontWeight: 700, fontSize: 18 }}>{business}</div>
      <div style={{ fontSize: 28, fontWeight: 800 }}>Table {table.name}</div>
      {/* eslint-disable-next-line @next/next/no-img-element -- a data URL made here, printed as is */}
      <img src={qr} alt="" style={{ width: "100%", maxWidth: 260, margin: "0 auto", display: "block" }} />
      <div style={{ fontSize: 14 }}>Scan to see the menu and order</div>
    </div>
  );
}

export default function Tables() {
  const business = useAccount()?.business;
  const role = useCurrent()?.role;
  // The server lets only the owner and manager change the menu settings.
  const setsMenu = role === "owner" || role === "manager";
  const [tables, setTables] = useState<Table[]>();
  const [menu, setMenu] = useState<Menu>();
  const [codes, setCodes] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [name, setName] = useState("");
  const [many, setMany] = useState("5");
  // Removing a table or its code takes a second click.
  const [confirming, setConfirming] = useState("");
  const [printing, setPrinting] = useState<Table[]>([]);

  const load = useCallback(async () => {
    if (!supabase || !business) return;
    const [list, row, device] = await Promise.all([
      supabase.from("dining_tables").select("id, name, code, area, pos_x, pos_y").eq("business_id", business),
      supabase.from("menu_settings").select("name, enabled, pay_first, public_url").eq("business_id", business).maybeSingle(),
      loadSettings(),
    ]);
    const failed = list.error ?? row.error;
    if (failed) return setError(failed.message);
    setTables((list.data as Table[]).sort(byName));
    setMenu((current) => current ?? row.data ?? { name: device.name, enabled: true, pay_first: false, public_url: location.origin });
  }, [business]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the state is set after the server answers
    load();
  }, [load]);

  const address = menu?.public_url ?? "";
  useEffect(() => {
    if (!tables || !address) return;
    let stale = false;
    Promise.all(tables.map(async (t) => [t.id, await QRCode.toDataURL(menuLink(address, t.code), { width: 800, margin: 2 })] as const))
      .then((made) => { if (!stale) setCodes(Object.fromEntries(made)); });
    return () => { stale = true; };
  }, [tables, address]);

  useEffect(() => {
    if (!printing.length) return;
    const done = () => setPrinting([]);
    window.addEventListener("afterprint", done, { once: true });
    const timer = setTimeout(() => window.print(), 200);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("afterprint", done);
    };
  }, [printing]);

  async function change(request: PromiseLike<{ error: { message: string; code?: string } | null }>) {
    setConfirming("");
    const { error } = await request;
    setError(error ? (error.code === "23505" ? "There is already a table with that name." : error.message) : "");
    await load();
    return !error;
  }

  function move(table: FloorTable, pos_x: number, pos_y: number) {
    // Shown where it was dropped while the server is told.
    setTables((list) => list?.map((t) => (t.id === table.id ? { ...t, pos_x, pos_y } : t)));
    change(supabase!.from("dining_tables").update({ pos_x, pos_y }).eq("id", table.id));
  }

  const add = (names: string[]) => change(supabase!.from("dining_tables").insert(names.map((n) => ({ business_id: business, name: n }))));

  async function saveMenu() {
    // The logo and guest Wi-Fi come from Settings on this device.
    const device = await loadSettings();
    const row = {
      ...menu!,
      public_url: menu!.public_url.trim().replace(/\/+$/, ""),
      logo: device.logo,
      wifi_name: device.wifiOn ? device.wifiName : "",
      wifi_password: device.wifiOn ? device.wifiPassword : "",
      updated_at: new Date().toISOString(),
    };
    const ok = await change(supabase!.from("menu_settings").upsert({ business_id: business, ...row }));
    setSaved(ok);
    if (ok) setMenu((m) => ({ ...m!, public_url: row.public_url }));
  }

  function set<K extends keyof Menu>(key: K, value: Menu[K]) {
    setMenu((m) => ({ ...m!, [key]: value }));
    setSaved(false);
  }

  if (!supabase) return <p className="card p-4">The digital menu needs the online account set up.</p>;

  return (
    <>
      <PageHeader title="Tables and QR menu" description="Each table has its own QR code. Customers scan it to order."
        action={<button type="button" className="btn btn-primary" disabled={!tables?.length} onClick={() => setPrinting(tables!)}><Printer size={14} />Print all QR codes</button>} />
      {error && <p role="alert" className="card mb-3 p-3 text-bad">{error}</p>}
      {!tables || !menu ? <p className="text-muted">{error ? "Check the internet connection, then reload." : "Loading…"}</p> : (
        <div className={`grid items-start gap-4 ${setsMenu ? "lg:grid-cols-[minmax(0,1fr)_340px]" : ""}`}>
          <section className="space-y-3">
            <div className="card flex flex-wrap items-end gap-3 p-3">
              <form className="flex items-end gap-2" onSubmit={async (e) => { e.preventDefault(); if (await add([name.trim()])) setName(""); }}>
                <label className="block space-y-1">
                  <span className="font-medium">Table number or name</span>
                  <input className="field w-44" required maxLength={20} value={name} onChange={(e) => setName(e.target.value)} />
                </label>
                <button className="btn btn-primary" disabled={!name.trim()}>Add table</button>
              </form>
              <form className="ml-auto flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); add(nextNames(tables.map((t) => t.name), Number(many))); }}>
                <label className="block space-y-1">
                  <span className="font-medium">Add several</span>
                  <input className="field w-24" type="number" min={1} max={50} required value={many} onChange={(e) => setMany(e.target.value)} />
                </label>
                <button className="btn">Add numbered tables</button>
              </form>
            </div>
            {!setsMenu && onlyThisComputer(address) && <p className="card p-3 text-warn">Phones cannot open these QR codes yet. Ask the owner or manager to save the app address on this page.</p>}
            {tables.length === 0 && <p className="card p-8 text-center text-muted">No tables yet. Add your first table above.</p>}
            {tables.length > 0 && (
              <div className="space-y-2">
                <h2 className="text-[15px] font-semibold">Floor map</h2>
                <p className="text-muted">Drag each table to where it stands in the room. Give tables an area, such as Terrace, to get a map for each.</p>
                <FloorMap tables={tables} onMove={move} />
                <datalist id="table-areas">{areas(tables).filter(Boolean).map((a) => <option key={a} value={a} />)}</datalist>
              </div>
            )}
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {tables.map((t) => (
                <li key={t.id} className="card space-y-2 p-3">
                  <label className="flex items-center gap-2 font-medium">Table
                    <input key={t.name} className="field" defaultValue={t.name} maxLength={20} aria-label={`Name of table ${t.name}`}
                      onBlur={(e) => {
                        const next = e.target.value.trim();
                        if (!next) e.target.value = t.name;
                        else if (next !== t.name) change(supabase!.from("dining_tables").update({ name: next }).eq("id", t.id)).then((ok) => { if (!ok) e.target.value = t.name; });
                      }}
                      onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
                  </label>
                  <label className="flex items-center gap-2 font-medium">Area
                    <input key={t.area} className="field" defaultValue={t.area} maxLength={30} list="table-areas" placeholder="Main room" aria-label={`Area of table ${t.name}`}
                      onBlur={(e) => {
                        const area = e.target.value.trim();
                        // The place belongs to the old room, so it is chosen again.
                        if (area !== t.area) change(supabase!.from("dining_tables").update({ area, pos_x: null, pos_y: null }).eq("id", t.id));
                      }}
                      onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
                  </label>
                  {codes[t.id]
                    // eslint-disable-next-line @next/next/no-img-element -- a data URL made here
                    ? <img src={codes[t.id]} alt={`QR code of table ${t.name}`} className="mx-auto w-full max-w-52 rounded-lg bg-white" />
                    : <div className="grid aspect-square place-items-center text-muted"><QrCode size={40} /></div>}
                  <a className="block truncate text-xs text-link" href={menuLink(address, t.code)} target="_blank" rel="noreferrer">Open this table’s menu</a>
                  <div className="flex flex-wrap gap-2">
                    <a className="btn" href={codes[t.id]} download={`table-${t.name}-qr.png`}><Download size={14} />Download</a>
                    <button type="button" className="btn" disabled={!codes[t.id]} onClick={() => setPrinting([t])}><Printer size={14} />Print</button>
                    <button type="button" className="btn" title="The old printed code stops working" onBlur={() => setConfirming("")}
                      onClick={() => confirming === `code-${t.id}` ? change(supabase!.rpc("renew_table_code", { target: t.id })) : setConfirming(`code-${t.id}`)}>
                      <RefreshCw size={14} />{confirming === `code-${t.id}` ? "Old code stops working. Confirm" : "New code"}
                    </button>
                    <button type="button" className="btn text-bad" onBlur={() => setConfirming("")}
                      onClick={() => confirming === t.id ? change(supabase!.from("dining_tables").delete().eq("id", t.id)) : setConfirming(t.id)}>
                      <Trash2 size={14} />{confirming === t.id ? "Confirm remove" : "Remove"}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          {setsMenu && <form className="card space-y-3 p-4" onSubmit={(e) => { e.preventDefault(); saveMenu(); }}>
            <h2 className="text-[15px] font-semibold">Menu settings</h2>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={menu.enabled} onChange={(e) => set("enabled", e.target.checked)} />
              Customers can open the menu and order
            </label>
            <label className="block space-y-1">
              <span className="font-medium">Business name on the menu</span>
              <input className="field" required maxLength={60} value={menu.name} onChange={(e) => set("name", e.target.value)} />
            </label>
            <fieldset className="space-y-1">
              <legend className="font-medium">When do customers pay?</legend>
              <label className="flex items-center gap-2"><input type="radio" name="pay" checked={!menu.pay_first} onChange={() => set("pay_first", false)} />After eating, at the counter or to the waiter</label>
              <label className="flex items-center gap-2"><input type="radio" name="pay" checked={menu.pay_first} onChange={() => set("pay_first", true)} />Before the order is prepared</label>
            </fieldset>
            <label className="block space-y-1">
              <span className="font-medium">App address inside the QR codes</span>
              <input className="field" type="url" required value={menu.public_url} onChange={(e) => set("public_url", e.target.value)} />
            </label>
            {onlyThisComputer(menu.public_url) && (
              <p className="text-xs text-warn">A phone cannot open “localhost”. Use this computer’s network address, for example http://192.168.1.5:3100, then save and print the codes again.</p>
            )}
            <p className="text-xs text-muted">The logo and guest Wi-Fi are copied from Settings each time you save here.</p>
            <div className="flex items-center gap-3">
              <button className="btn btn-primary">Save</button>
              {saved && <span role="status" className="text-ok">Saved</span>}
            </div>
          </form>}
        </div>
      )}
      {printing.length > 0 && menu && createPortal(
        <div id="print-root">
          <style>{"@page { size: A4; margin: 10mm } @media print { #print-root { width: auto !important; font-family: system-ui, sans-serif !important } }"}</style>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
            {printing.map((t) => <TableCard key={t.id} table={t} business={menu.name} qr={codes[t.id]} />)}
          </div>
        </div>, document.body)}
    </>
  );
}
