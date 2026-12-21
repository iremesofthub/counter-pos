"use client";

import { Building2, Check, ChevronDown, CircleAlert, CloudUpload, LoaderCircle, MapPin, MapPinned, Phone, RefreshCw, Store, Trash2, Wifi } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { DragEvent, ReactNode } from "react";
import { PageHeader } from "@/components/PageHeader";
import { Receipt } from "@/components/Receipt";
import { toPhoto } from "../menu/photo";
import { composePhone, findPhoneCountry, formatNationalDigits, isPhoneComplete, parsePhone, PHONE_COUNTRIES, typedNational } from "./phone";
import { useCurrent } from "@/components/useMe";
import { useCanConfigure, useConfig } from "@/lib/config";
import { DEFAULT_SETTINGS, loadSettings, missingSetup, type Settings } from "@/lib/settings";
import { saveProfile } from "@/lib/profile";
import { syncNow } from "@/lib/sync";
import type { Order } from "@/lib/types";

const SAMPLE: Omit<Order, "createdAt"> = {
  id: "preview", receiptNo: "A1B2-000001", orderNo: 1, type: "dine-in", table: "05",
  lines: [{ productId: "hot-coffee", name: "Hot Coffee", unitPrice: 1500, qty: 2, choices: [] }],
  total: 3000, tax: 458, method: "cash", tendered: 5000, cashier: "Cashier", status: "paid", prepStatus: "served", printCount: 0,
};

const MAX_LOGO_BYTES = 10 * 1024 * 1024;

function hasDraggedFiles(event: DragEvent<HTMLElement>) {
  return !!event.dataTransfer && Array.from(event.dataTransfer.types).includes("Files");
}

function LogoDropzone({ logo, disabled, changed, error, onChange, onError }: {
  logo: string;
  disabled: boolean;
  changed: boolean;
  error: string;
  onChange: (logo: string) => void;
  onError: (message: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const locked = disabled || busy;

  async function takeFile(file: File | undefined) {
    if (!file) return;
    onError("");
    if (!file.type.startsWith("image/")) {
      onError("That file is not an image. Choose a PNG, JPG or WebP file.");
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      onError("That image is over 10 MB. Choose a smaller file.");
      return;
    }
    setBusy(true);
    try {
      onChange(await toPhoto(file));
    } catch {
      onError("That picture could not be read. Try a PNG, JPG or WebP under 10 MB.");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  function browse() {
    if (!locked) inputRef.current?.click();
  }

  function handleDragEnter(event: DragEvent<HTMLDivElement>) {
    if (!hasDraggedFiles(event)) return;
    event.preventDefault();
    if (!locked) setDragging(true);
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    if (!hasDraggedFiles(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = locked ? "none" : "copy";
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    if (!dragging) return;
    // Moving over a child fires dragleave on the shell; only clear the state once the pointer is truly outside it.
    const rect = event.currentTarget.getBoundingClientRect();
    const { clientX: x, clientY: y } = event;
    if (x <= rect.left || x >= rect.right || y <= rect.top || y >= rect.bottom) setDragging(false);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    if (!hasDraggedFiles(event)) return;
    event.preventDefault();
    setDragging(false);
    if (locked) return;
    void takeFile(event.dataTransfer.files?.[0]);
  }

  const shellState = dragging
    ? "border-accent bg-accent/10 ring-4 ring-accent/10"
    : "border-line bg-tint/60";
  const wellState = dragging
    ? "cursor-copy border-accent bg-accent/5"
    : busy
      ? "cursor-wait border-accent/60 bg-surface/85"
      : `border-line bg-surface/85${disabled ? "" : " hover:border-accent/60 hover:bg-accent/5 active:bg-accent/10"}`;
  const iconState = dragging
    ? "bg-accent text-accent-contrast"
    : `bg-accent/10 text-link${disabled || busy ? "" : " group-hover:bg-accent group-hover:text-accent-contrast"}`;

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-3">
        <span id="logo-field-label" className="font-medium">Logo</span>
        <span id="logo-field-hint" className="text-xs text-muted">Square images work best</span>
      </div>
      <input ref={inputRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="sr-only" tabIndex={-1}
        disabled={disabled} aria-labelledby="logo-field-label" aria-describedby="logo-field-hint"
        onChange={(event) => void takeFile(event.target.files?.[0])} />
      <div onDragEnter={handleDragEnter} onDragOver={handleDragOver} onDragLeave={handleDragLeave} onDrop={handleDrop}
        aria-disabled={disabled || undefined}
        className={`rounded-xl border p-1.5 transition-[border-color,background-color,box-shadow] duration-150 ease-out motion-reduce:transition-none ${shellState}`}>
        {logo ? (
          <div className={`flex flex-col gap-4 rounded-[10px] border border-dashed p-4 transition-colors duration-150 ease-out motion-reduce:transition-none sm:flex-row sm:items-center ${dragging ? "border-accent bg-accent/5" : "border-line bg-surface/85"}`}>
            <div className="relative grid size-24 shrink-0 place-items-center overflow-hidden rounded-2xl border border-line bg-white p-2">
              {/* eslint-disable-next-line @next/next/no-img-element -- a data URL from this device */}
              <img src={logo} alt="Business logo preview" className="max-h-full max-w-full object-contain" />
              {busy && (
                <span className="absolute inset-0 grid place-items-center bg-white/85 text-link">
                  <LoaderCircle size={24} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
                </span>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold leading-5">Logo added</span>
                {changed ? (
                  <span className="inline-flex items-center rounded-full bg-warn/10 px-2 py-0.5 text-[11px] font-medium leading-4 text-warn">Unsaved</span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-ok/10 px-2 py-0.5 text-[11px] font-medium leading-4 text-ok">
                    <Check size={11} strokeWidth={2.5} aria-hidden="true" />Ready
                  </span>
                )}
              </div>
              <p className="mt-1 max-w-[52ch] text-xs leading-5 text-muted">
                {busy
                  ? "Preparing your new logo…"
                  : dragging
                    ? "Release to replace your current logo."
                    : changed
                      ? "Preview updated. Press Save to apply it on all your devices."
                      : "Looks good in the sidebar, reception screen and receipts. Drop a new image to replace it."}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button type="button" onClick={browse} disabled={locked}
                  className="btn min-h-9 px-3 text-[13px] transition-colors duration-150 ease-out hover:bg-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link motion-reduce:transition-none">
                  <RefreshCw size={14} aria-hidden="true" />Change logo
                </button>
                <button type="button" onClick={() => { onError(""); onChange(""); }} disabled={locked}
                  className="btn min-h-9 border-transparent px-3 text-[13px] text-muted transition-colors duration-150 ease-out hover:bg-bad/10 hover:text-bad focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link motion-reduce:transition-none">
                  <Trash2 size={14} aria-hidden="true" />Remove logo
                </button>
              </div>
            </div>
          </div>
        ) : (
          <button type="button" onClick={browse} disabled={disabled} aria-busy={busy} aria-disabled={busy || undefined}
            className={`group flex min-h-[184px] w-full flex-col items-center justify-center rounded-[10px] border border-dashed px-5 py-6 text-center transition-[border-color,background-color] duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link motion-reduce:transition-none ${wellState}`}>
            <span className={`grid size-11 place-items-center rounded-full transition-colors duration-150 ease-out motion-reduce:transition-none ${iconState}`}>
              {busy
                ? <LoaderCircle size={22} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
                : <CloudUpload size={22} strokeWidth={1.75} aria-hidden="true" />}
            </span>
            <span className="mt-3 text-[15px] font-semibold leading-6 tracking-[-0.01em] text-text">
              {busy ? "Preparing your logo…" : dragging
                ? "Drop your logo here"
                : <>Drag &amp; drop your logo, or <span className="text-link underline decoration-link/50 decoration-2 underline-offset-4 group-hover:decoration-link">browse</span></>}
            </span>
            <span className="mt-1 text-xs leading-5 text-muted">
              {dragging
                ? "Release to upload it to your business profile"
                : busy
                  ? "Optimising the image for your devices"
                  : "PNG, JPG or WebP · up to 10 MB"}
            </span>
            {!busy && !dragging && (
              <span className="mt-5 flex w-full max-w-[300px] items-center gap-3 text-[11px] leading-4 text-muted">
                <span className="h-px flex-1 bg-line" aria-hidden="true" />
                <span>Upload to: <span className="font-medium text-text">Business profile</span></span>
                <span className="h-px flex-1 bg-line" aria-hidden="true" />
              </span>
            )}
          </button>
        )}
        {error && (
          <p role="alert" className="mx-2 mb-1 mt-2 flex items-start gap-1.5 text-xs font-medium leading-5 text-bad">
            <CircleAlert size={14} className="mt-0.5 shrink-0" aria-hidden="true" />{error}
          </p>
        )}
      </div>
    </div>
  );
}

function FieldFrame({ icon: Icon, disabled, invalid = false, children }: {
  icon: LucideIcon;
  disabled: boolean;
  invalid?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={`group relative flex min-h-11 items-center rounded-lg border transition-[border-color,box-shadow,background-color] duration-150 ease-out motion-reduce:transition-none ${
      invalid
        ? "border-bad bg-surface focus-within:border-bad focus-within:ring-4 focus-within:ring-bad/15"
        : `border-line bg-surface focus-within:border-link focus-within:ring-4 focus-within:ring-link/15 ${disabled ? "bg-tint/50" : "hover:border-muted/40"}`
    }`}>
      <Icon size={16} strokeWidth={1.75} aria-hidden="true"
        className={`pointer-events-none absolute left-3 transition-colors duration-150 ease-out motion-reduce:transition-none ${invalid ? "text-bad" : "text-muted group-focus-within:text-link"}`} />
      {children}
    </div>
  );
}

function PhoneField({ value, disabled, touched, onChange, onBlur }: {
  value: string;
  disabled: boolean;
  touched: boolean;
  onChange: (value: string) => void;
  onBlur: () => void;
}) {
  const parsed = parsePhone(value);
  const country = findPhoneCountry(parsed.country);
  const invalid = touched && parsed.digits !== "" && !isPhoneComplete(value);
  const hint = invalid
    ? country.code === "RW"
      ? "Enter 9 digits without the leading 0, for example 788 123 456."
      : `Enter ${country.nationalLength} digits after +${country.dial}.`
    : country.code === "RW"
      ? "Rwanda numbers use 9 digits after +250. The leading 0 is not needed."
      : `Use ${country.nationalLength} digits after +${country.dial}.`;

  return (
    <div className="space-y-2">
      <label htmlFor="business-phone" className="block text-sm font-medium">
        Phone <span className="ml-0.5 text-xs font-normal text-muted">Optional</span>
      </label>
      <FieldFrame icon={Phone} disabled={disabled} invalid={invalid}>
        <div className="relative flex self-stretch">
          <select aria-label="Country calling code" title={country.name} value={country.code} disabled={disabled}
            onChange={(event) => {
              const next = findPhoneCountry(event.target.value);
              onChange(composePhone(next.code, parsed.digits.slice(0, next.nationalLength)));
            }}
            className="h-full appearance-none rounded-l-lg bg-transparent py-2.5 pl-3 pr-7 text-sm font-semibold text-text outline-none disabled:cursor-not-allowed">
            {PHONE_COUNTRIES.map((option) => (
              <option key={option.code} value={option.code}>{option.code} +{option.dial}</option>
            ))}
          </select>
          <ChevronDown size={14} strokeWidth={2} aria-hidden="true" className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted" />
        </div>
        <span className="h-5 w-px shrink-0 bg-line" aria-hidden="true" />
        <input id="business-phone" type="tel" inputMode="tel" autoComplete="tel" enterKeyHint="next"
          value={formatNationalDigits(parsed.digits)} disabled={disabled}
          placeholder={country.code === "RW" ? "788 123 456" : "Mobile number"}
          aria-invalid={invalid || undefined} aria-describedby="business-phone-help"
          onChange={(event) => {
            const next = typedNational(event.target.value, country.code);
            onChange(composePhone(next.country, next.digits));
          }}
          onBlur={onBlur}
          className="min-w-0 flex-1 bg-transparent py-2.5 pl-3 pr-3 text-base tabular-nums tracking-wide text-text outline-none placeholder:tracking-normal placeholder:text-muted/65 disabled:cursor-not-allowed" />
      </FieldFrame>
      <p id="business-phone-help" role={invalid ? "alert" : undefined}
        className={`flex items-start gap-1.5 text-xs leading-5 ${invalid ? "font-medium text-bad" : "text-muted"}`}>
        {invalid && <CircleAlert size={14} className="mt-0.5 shrink-0" aria-hidden="true" />}
        <span>{hint}</span>
      </p>
    </div>
  );
}

export default function SettingsPage() {
  const [form, setForm] = useState<Settings>(DEFAULT_SETTINGS);
  // Set once the saved settings are in; also dates the sample receipt, which is only known in the browser.
  const [loadedAt, setLoadedAt] = useState(0);
  const [saved, setSaved] = useState(false);
  const [logoError, setLogoError] = useState("");
  const [logoChanged, setLogoChanged] = useState(false);
  const [phoneTouched, setPhoneTouched] = useState(false);
  const role = useCurrent()?.role;
  // The business profile is shared by every device, and only the owner changes it.
  const ownsProfile = useCanConfigure() && (!role || role === "owner");
  const digitalMenu = useConfig()?.features.includes("digital_menu");

  // Someone typing is never overwritten by what a sync brings in.
  const edited = useRef(false);

  useEffect(() => {
    const load = () => loadSettings().then((s) => {
      if (edited.current) return;
      setForm(s);
      setLoadedAt(Date.now());
    });
    load();
    syncNow().catch(() => {}).then(load);
  }, []);

  function set<K extends keyof Settings>(key: K, value: Settings[K]) {
    edited.current = true;
    setForm((f) => ({ ...f, [key]: value }));
    setSaved(false);
  }

  const businessField = (key: "name" | "branch" | "address", label: string, icon: LucideIcon, options?: {
    required?: boolean; autoComplete?: string; placeholder?: string;
  }) => (
    <label htmlFor={`business-${key}`} className="block space-y-2">
      <span className="block text-sm font-medium">
        {label}{!options?.required && <span className="ml-1.5 text-xs font-normal text-muted">Optional</span>}
      </span>
      <FieldFrame icon={icon} disabled={!ownsProfile}>
        <input id={`business-${key}`} value={form[key]} required={options?.required} disabled={!ownsProfile}
          autoComplete={options?.autoComplete} placeholder={options?.placeholder} autoCapitalize="words"
          className="min-w-0 flex-1 bg-transparent py-2.5 pl-9 pr-3 text-base text-text outline-none placeholder:text-muted/65 disabled:cursor-not-allowed"
          onChange={(e) => set(key, e.target.value)} />
      </FieldFrame>
    </label>
  );

  const wifiText = (key: "wifiName" | "wifiPassword", label: string, required = false) => (
    <label className="block space-y-1">
      <span className="font-medium">{label}</span>
      <input className="field" value={form[key]} required={required} onChange={(e) => set(key, e.target.value)} />
    </label>
  );

  const heading = (Icon: typeof Store, title: string) => (
    <h2 className="flex items-center gap-2 text-[15px] font-semibold">
      <span className="grid size-8 place-items-center rounded-lg bg-accent/10 text-link"><Icon size={16} /></span>{title}
    </h2>
  );

  return (
    <>
      <PageHeader title="Settings" description="Your business details and this device's receipts."
        action={
          <div className="flex flex-wrap gap-2">
            <Link href="/settings/staff" className="btn">Staff</Link>
            <Link href="/settings/printer" className="btn">Printer</Link>
            <Link href="/settings/email" className="btn">Email reports</Link>
            {digitalMenu && <Link href="/settings/tables" className="btn">Tables and QR menu</Link>}
            {!digitalMenu && (role === "owner" || role === "manager") && <Link href="/settings/features" className="btn text-muted" title="Switch on Digital menu and QR ordering first">Tables and QR menu (off)</Link>}
            {(role === "owner" || role === "manager") && <Link href="/settings/features" className="btn">Business types and features</Link>}
          </div>
        } />
      {loadedAt > 0 && ownsProfile && missingSetup(form).length > 0 && (
        <p role="status" className="card mb-4 border-accent p-3">Set up your business: add your {missingSetup(form).join(" and ")}, then press Save.</p>
      )}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <form className="space-y-4" onSubmit={async (e) => {
          e.preventDefault();
          setPhoneTouched(true);
          if (!isPhoneComplete(form.phone)) {
            document.getElementById("business-phone")?.focus();
            return;
          }
          await saveProfile(form);
          setSaved(true);
          setLogoChanged(false);
          setPhoneTouched(false);
          syncNow().catch(() => {});
        }}>
          <section className="card space-y-4 p-4">
            {heading(Store, "Business")}
            <div className="grid gap-x-3 gap-y-4 sm:grid-cols-2">
              {businessField("name", "Business name", Building2, { required: true, autoComplete: "organization" })}
              {businessField("branch", "Branch", MapPin, { required: true, autoComplete: "off", placeholder: "e.g. Kigali branch" })}
              <PhoneField value={form.phone} disabled={!ownsProfile} touched={phoneTouched}
                onChange={(phone) => set("phone", phone)} onBlur={() => setPhoneTouched(true)} />
              {businessField("address", "Address", MapPinned, { autoComplete: "street-address", placeholder: "Street, area, city" })}
            </div>
            <LogoDropzone logo={form.logo} disabled={!ownsProfile} changed={logoChanged} error={logoError}
              onChange={(logo) => { set("logo", logo); setLogoChanged(true); }}
              onError={setLogoError} />
            <p className="text-xs text-muted">
              {ownsProfile
                ? "Shown in the sidebar, reception screen and receipts on every device."
                : "Only the owner can change the business name, branch and logo."}
            </p>
          </section>
          <section className="card space-y-3 p-4">
            {heading(Wifi, "Guest Wi-Fi")}
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={form.wifiOn} onChange={(e) => set("wifiOn", e.target.checked)} />
              Print guest Wi-Fi on receipts
            </label>
            {form.wifiOn && (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  {wifiText("wifiName", "Wi-Fi network name", true)}
                  {wifiText("wifiPassword", "Wi-Fi password")}
                </div>
                <p className="text-xs text-muted">Every customer sees this password. Do not use the staff network.</p>
              </>
            )}
          </section>
          <div className="flex items-center gap-3">
            <button className="btn btn-primary min-h-10 px-6" disabled={!loadedAt}>Save</button>
            {saved && <span role="status" className="text-ok">Saved</span>}
          </div>
        </form>

        <aside className="card p-3" aria-label="Receipt preview">
          <h2 className="mb-2 text-[15px] font-semibold">Receipt Preview</h2>
          {loadedAt > 0 && (
            <div className="rounded-lg border border-line bg-white p-2 font-mono text-xs leading-snug text-black">
              <Receipt order={{ ...SAMPLE, createdAt: loadedAt }} settings={form} />
            </div>
          )}
        </aside>
      </div>
    </>
  );
}
