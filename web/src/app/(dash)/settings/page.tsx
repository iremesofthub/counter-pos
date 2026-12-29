"use client";

import { Building2, ChevronDown, CircleAlert, MapPin, MapPinned, Phone, ReceiptText, Store, Wifi } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ImageDropzone } from "@/components/ImageDropzone";
import { FieldFrame } from "@/components/Field";
import { PageHeader } from "@/components/PageHeader";
import { Receipt } from "@/components/Receipt";
import { SupportActivity } from "@/components/SupportActivity";
import { toLogo } from "@/lib/photo";
import { loadPrinter, savePrinter } from "@/lib/printing/config";
import { DEFAULT_RECEIPT_TEMPLATE, RECEIPT_TEMPLATES, type ReceiptTemplate } from "@/lib/receipt-templates";
import { composePhone, findPhoneCountry, formatNationalDigits, isPhoneComplete, parsePhone, PHONE_COUNTRIES, typedNational } from "./phone";
import { useCurrent } from "@/components/useMe";
import { useCanConfigure, useCanEditPayment, useConfig } from "@/lib/config";
import { DEFAULT_SETTINGS, loadSettings, missingSetup, type Settings } from "@/lib/settings";
import { saveProfile } from "@/lib/profile";
import { syncNow } from "@/lib/sync";
import type { Order } from "@/lib/types";

const SAMPLE: Omit<Order, "createdAt"> = {
  id: "preview", receiptNo: "A1B2-000001", orderNo: 1, type: "dine-in", table: "05",
  lines: [{ productId: "hot-coffee", name: "Hot Coffee", unitPrice: 1500, qty: 2, choices: [] }],
  total: 3000, method: "cash", tendered: 5000, cashier: "", status: "paid", prepStatus: "served", printCount: 0,
};

const CAFE_SAMPLE: Omit<Order, "createdAt"> = {
  ...SAMPLE,
  lines: [
    { productId: "hot-coffee", name: "Hot Coffee", unitPrice: 1500, qty: 2, choices: [] },
    { productId: "croissant", name: "Butter Croissant", unitPrice: 1200, qty: 1, choices: [] },
  ],
  total: 4200, method: "card", tendered: 4200,
  card: { last4: "4821", auth: "739201", ref: "458912" },
};

const PROFORMA_SAMPLE: Omit<Order, "createdAt"> = {
  ...SAMPLE,
  table: "22",
  lines: [
    { productId: "cafe-latte", name: "Cafe Latte Medium", unitPrice: 4000, qty: 1, choices: [] },
    { productId: "croissant", name: "Butter Croisant", unitPrice: 2000, qty: 1, choices: [] },
  ],
  total: 6000, tendered: 6000,
};

const SAMPLES: Record<ReceiptTemplate, Omit<Order, "createdAt">> = { classic: SAMPLE, cafe: CAFE_SAMPLE, proforma: PROFORMA_SAMPLE };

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
  const [logoChanged, setLogoChanged] = useState(false);
  const [phoneTouched, setPhoneTouched] = useState(false);
  const [receiptTemplate, setReceiptTemplate] = useState<ReceiptTemplate>(DEFAULT_RECEIPT_TEMPLATE);
  const me = useCurrent();
  const role = me?.role;
  // The business profile is shared by every device, and only the owner changes it.
  const ownsProfile = useCanConfigure() && (!role || role === "owner");
  // The owner or a manager may set the TIN and MoMo Pay printed on receipts.
  const editsPayment = useCanEditPayment() && (!role || role === "owner" || role === "manager");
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

  useEffect(() => {
    loadPrinter("receipt").then((p) => setReceiptTemplate(p.template));
  }, []);

  async function chooseTemplate(template: ReceiptTemplate) {
    setReceiptTemplate(template);
    const config = await loadPrinter("receipt");
    await savePrinter({ ...config, template }, "receipt");
  }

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

  const receiptText = (key: "addressLine2" | "tin" | "momoCode" | "momoName" | "ebmPhone", label: string, placeholder: string, maxLength: number) => (
    <label className="block space-y-1">
      <span className="block text-sm font-medium">{label}<span className="ml-1.5 text-xs font-normal text-muted">Optional</span></span>
      <input className="field" value={form[key]} disabled={key === "tin" || key === "momoCode" || key === "momoName" ? !editsPayment : !ownsProfile} placeholder={placeholder} maxLength={maxLength} onChange={(e) => set(key, e.target.value)} />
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
            {(role === "owner" || role === "manager") && <Link href="/settings/devices" className="btn">Kitchen and waiter devices</Link>}
            {digitalMenu && <Link href="/settings/tables" className="btn">Tables and QR menu</Link>}
            {!digitalMenu && (role === "owner" || role === "manager") && <Link href="/settings/features" className="btn text-muted" title="Switch on Digital menu and QR ordering first">Tables and QR menu (off)</Link>}
            {(role === "owner" || role === "manager") && <Link href="/settings/features" className="btn">Business types and features</Link>}
          </div>
        } />
      {loadedAt > 0 && ownsProfile && missingSetup(form).length > 0 && (
        <p role="status" className="card mb-4 border-accent p-3">Set up your business: add your {missingSetup(form).join(" and ")}, then press Save.</p>
      )}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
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
            <div className="grid grid-cols-1 gap-x-3 gap-y-4 sm:grid-cols-2">
              {businessField("name", "Business name", Building2, { required: true, autoComplete: "organization" })}
              {businessField("branch", "Branch", MapPin, { required: true, autoComplete: "off", placeholder: "e.g. Kigali branch" })}
              <PhoneField value={form.phone} disabled={!ownsProfile} touched={phoneTouched}
                onChange={(phone) => set("phone", phone)} onBlur={() => setPhoneTouched(true)} />
              {businessField("address", "Address", MapPinned, { autoComplete: "street-address", placeholder: "Street, area, city" })}
            </div>
            <ImageDropzone label="Logo" noun="logo" target="Business profile" value={form.logo}
              transform={toLogo} disabled={!ownsProfile} changed={logoChanged} statusLabel="Logo added"
              changedText="Preview updated. Press Save to apply it on all your devices."
              description="Looks good in the sidebar, reception screen and receipts. Drop a new image to replace it."
              releaseText="Release to upload it to your business profile"
              onChange={(logo) => { set("logo", logo); setLogoChanged(true); }} />
            <p className="text-xs text-muted">
              {ownsProfile
                ? "Shown in the sidebar, reception screen and receipts on every device."
                : "Only the owner can change the business name, branch and logo."}
            </p>
          </section>
          <section className="card space-y-3 p-4">
            {heading(ReceiptText, "Proforma invoice details")}
            <p className="text-xs text-muted">Printed by the Proforma invoice receipt, with your logo, address and phone.</p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {receiptText("addressLine2", "Second address line", "Sector / District", 80)}
              {receiptText("tin", "TIN", "Tax identification number", 30)}
              {receiptText("momoCode", "MoMo Pay code", "Merchant code", 20)}
              {receiptText("momoName", "MoMo Pay name", "Name the customer sees", 60)}
              {receiptText("ebmPhone", "Contact when EBM is not working", "07…", 30)}
            </div>
          </section>
          <section className="card space-y-3 p-4">
            {heading(Wifi,"Guest Wi-Fi")}
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={form.wifiOn} onChange={(e) => set("wifiOn", e.target.checked)} />
              Print guest Wi-Fi on receipts
            </label>
            {form.wifiOn && (
              <>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="text-[15px] font-semibold">Receipt Preview</h2>
            <select aria-label="Receipt template" className="field w-auto py-1 text-sm" value={receiptTemplate}
              onChange={(e) => void chooseTemplate(e.target.value as ReceiptTemplate)}>
              {RECEIPT_TEMPLATES.map((template) => <option key={template.id} value={template.id}>{template.label}</option>)}
            </select>
          </div>
          {loadedAt > 0 && (
            <div className="overflow-x-auto rounded-lg border border-line bg-white p-2 font-mono text-xs leading-snug text-black">
              <Receipt order={{ ...SAMPLES[receiptTemplate],cashier: me?.name ?? "", createdAt: loadedAt }} settings={form} template={receiptTemplate} />
            </div>
          )}
        </aside>
      </div>
      {(role === "owner" || role === "manager") && <SupportActivity />}
    </>
  );
}
