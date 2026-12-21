"use client";

import { ArrowLeft, Check, CircleAlert, Copy, Eye, EyeOff, LoaderCircle, Mail, Send } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { useCurrent } from "@/components/useMe";
import { useCanConfigure } from "@/lib/config";
import { loadEmailStatus, saveEmailSettings, sendTestEmail, type EmailSettingsInput, type EmailStatus } from "@/lib/email";

const EMPTY: EmailSettingsInput = {
  recipient: "", apiKey: "",
  sendDaily: true, sendWeekly: true, sendMonthly: false,
};

const AUTO_SAVE_MS = 800;

/** Fills the form from a status; the API key is never returned, so it always starts blank. */
const applyStatus = (f: EmailSettingsInput, s: EmailStatus | null): EmailSettingsInput => ({
  recipient: s?.recipient ?? f.recipient,
  apiKey: "",
  sendDaily: s?.sendDaily ?? f.sendDaily,
  sendWeekly: s?.sendWeekly ?? f.sendWeekly,
  sendMonthly: s?.sendMonthly ?? f.sendMonthly,
});

export default function SettingsEmailPage() {
  const [status, setStatus] = useState<EmailStatus | null>(null);
  const [loadError, setLoadError] = useState("");
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<EmailSettingsInput>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [testing, setTesting] = useState(false);
  const [test, setTest] = useState<{ ok: boolean; message: string } | null>(null);
  const [showKey, setShowKey] = useState(false);
  const [copied, setCopied] = useState(false);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);
  const role = useCurrent()?.role;
  // Like the rest of the business profile, only the owner connects email.
  const canEdit = useCanConfigure() && (!role || role === "owner");

  const refresh = useCallback(async () => {
    try {
      const s = await loadEmailStatus();
      setStatus(s);
      setForm((f) => applyStatus(f, s));
      setLoadError("");
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Could not read the email settings.");
    } finally {
      setLoading(false);
    }
  }, []);

  // The settings-page pattern: state changes live in promise callbacks, never synchronously in the effect.
  useEffect(() => {
    loadEmailStatus()
      .then((s) => {
        setStatus(s);
        setForm((f) => applyStatus(f, s));
        setLoadError("");
      })
      .catch((err: unknown) => setLoadError(err instanceof Error ? err.message : "Could not read the email settings."))
      .finally(() => setLoading(false));
  }, []);

  const set = <K extends keyof EmailSettingsInput>(key: K, value: EmailSettingsInput[K]) => {
    setSaved(false);
    setForm((f) => ({ ...f, [key]: value }));
  };

  async function save() {
    if (debounce.current) clearTimeout(debounce.current);
    setSaving(true);
    setSaveError("");
    try {
      await saveEmailSettings(form);
      setSaved(true);
      await refresh();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Could not save the settings.");
    } finally {
      setSaving(false);
    }
  }

  /** Debounced auto-save: persists changes after the user stops typing. */
  useEffect(() => {
    if (!canEdit || loading) return;
    if (debounce.current) clearTimeout(debounce.current);
    debounce.current = setTimeout(() => {
      void save();
    }, AUTO_SAVE_MS);
    return () => {
      if (debounce.current) clearTimeout(debounce.current);
    };
  }, [form, canEdit, loading]);

  async function sendTest() {
    setTesting(true);
    setTest(null);
    try {
      const message = await sendTestEmail();
      setTest({ ok: true, message });
      await refresh();
    } catch (err) {
      setTest({ ok: false, message: err instanceof Error ? err.message : "Could not send the test email." });
    } finally {
      setTesting(false);
    }
  }

  async function copyKey() {
    if (!form.apiKey) return;
    await navigator.clipboard.writeText(form.apiKey);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  const state = loading ? "loading" : loadError ? "error" : status?.connected ? "connected" : "not-connected";

  return (
    <>
      <Link href="/settings" className="mb-2 inline-flex items-center gap-1 text-[13px] text-muted hover:text-link">
        <ArrowLeft size={14} aria-hidden="true" /> Settings
      </Link>
      <PageHeader title="Email reports" description="Daily, weekly and monthly stock reports, sent to the admin by email." />

      <div className="card mb-4 p-4" role="status" aria-live="polite">
        <div className="flex items-start gap-3">
          {state === "loading" && (
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-tint text-muted">
              <LoaderCircle size={20} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
            </span>
          )}
          {state === "error" && (
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-bad/10 text-bad">
              <CircleAlert size={20} aria-hidden="true" />
            </span>
          )}
          {state === "connected" && (
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-ok/10 text-ok">
              <Check size={20} strokeWidth={2.5} aria-hidden="true" />
            </span>
          )}
          {state === "not-connected" && (
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-warn/10 text-warn">
              <Mail size={20} aria-hidden="true" />
            </span>
          )}
          <div className="min-w-0">
            <div className="text-[15px] font-semibold">
              {state === "loading" ? "Checking…" : state === "error" ? "Not working" : state === "connected" ? "Connected" : "Not connected"}
            </div>
            <p className="text-xs leading-5 text-muted">
              {state === "loading" && "Reading the email settings for this business."}
              {state === "error" && loadError}
              {state === "connected" && <>Reports go to <span className="font-medium text-text">{status?.recipient}</span>.</>}
              {state === "not-connected" && "Add your Resend API key below, then send a test to turn this green."}
            </p>
            {state === "connected" && (
              <p className="mt-1 text-xs leading-5 text-muted">
                Last test: {status?.lastTestAt ? new Date(status.lastTestAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) : "never"}
                {status?.lastTestOk === false && <span className="text-bad"> (failed)</span>}
                {" · "}Last report: {status?.lastSentAt ? new Date(status.lastSentAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) : "not yet sent"}
              </p>
            )}
          </div>
        </div>
      </div>

      <section className="card space-y-4 p-4">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold">
          <span className="grid size-8 place-items-center rounded-lg bg-accent/10 text-link"><Mail size={16} aria-hidden="true" /></span>
          Resend connection
        </h2>
        {!canEdit && (
          <p className="text-xs text-muted">Only the owner can change these settings. You can see whether email reports are connected.</p>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="font-medium">Send reports to <span className="ml-0.5 text-xs font-normal text-muted">Required</span></span>
            <input className="field mt-1" type="email" inputMode="email" autoComplete="email" value={form.recipient ?? ""} disabled={!canEdit}
              placeholder="admin@example.com" onChange={(e) => set("recipient", e.target.value)} />
          </label>
          <label className="block text-sm sm:col-span-2">
            <span className="font-medium">Resend API key <span className="ml-0.5 text-xs font-normal text-muted">Required</span></span>
            <div className="mt-1 flex items-center gap-2">
              <input className="field font-mono text-[13px] flex-1" type={showKey ? "text" : "password"} autoComplete="off" value={form.apiKey ?? ""} disabled={!canEdit}
                placeholder={status?.hasApiKey ? "Stored securely — leave blank to keep it" : "From Resend → API Keys"}
                onChange={(e) => set("apiKey", e.target.value)} />
              <button type="button" className="rounded-md p-1 hover:bg-tint" disabled={!canEdit} onClick={() => setShowKey((s) => !s)}
                aria-label={showKey ? "Hide API key" : "Show API key"}>
                {showKey ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
              <button type="button" className="rounded-md p-1 hover:bg-tint" disabled={!canEdit || !form.apiKey} onClick={copyKey}
                aria-label={copied ? "Copied!" : "Copy API key"}>
                {copied ? <Check size={16} /> : <Copy size={16} />}
              </button>
            </div>
            <span className="mt-1 block text-xs text-muted">Kept on the server only; this page never shows it again.</span>
          </label>
        </div>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Which reports to send</legend>
          {(
            [
              ["sendDaily", "Daily summary", "yesterday's sales, spend, profit, wastage and low stock"],
              ["sendWeekly", "Weekly report", "last week against the week before"],
              ["sendMonthly", "Monthly report", "last month at a glance"],
            ] as const
          ).map(([key, label, about]) => (
            <label key={key} className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1" checked={form[key]} disabled={!canEdit} onChange={(e) => set(key, e.target.checked)} />
              <span>{label} <span className="text-xs text-muted">— {about}</span></span>
            </label>
          ))}
          <p className="text-xs text-muted">Low-stock items are listed inside the daily summary.</p>
        </fieldset>

        <div className="flex flex-wrap items-center gap-3">
          <button className="btn btn-primary min-h-10 px-6" disabled={!canEdit || saving || loading} onClick={() => void save()}>
            {saving ? "Saving…" : "Save"}
          </button>
          <button className="btn min-h-10 px-4" disabled={!canEdit || testing || !status?.connected} onClick={() => void sendTest()}
            title={status?.connected ? "Send a test email to the address above" : "Save your connection first"}>
            {testing ? <LoaderCircle size={14} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Send size={14} aria-hidden="true" />}
            Send test email
          </button>
          {saved && <span role="status" className="text-ok">Saved</span>}
        </div>
        {(saveError || test) && (
          <p role={saveError || test?.ok === false ? "alert" : "status"}
            className={`flex items-start gap-1.5 text-sm font-medium ${saveError || test?.ok === false ? "text-bad" : "text-ok"}`}>
            {(saveError || test?.ok === false) && <CircleAlert size={15} className="mt-0.5 shrink-0" aria-hidden="true" />}
            {saveError || test?.message}
          </p>
        )}
      </section>

      <details className="card mt-4 p-4">
        <summary className="cursor-pointer text-sm font-semibold">How to connect Resend (about 2 minutes)</summary>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-muted">
          <li>Create a free account at <span className="font-mono text-[13px] text-text">resend.com</span> (no credit card).</li>
          <li>In <span className="text-text">API Keys</span>, create a key and copy it.</li>
          <li>Paste the key above — it saves automatically — then <span className="text-text">Send test email</span>. The card above turns green when it works.</li>
        </ol>
        <p className="mt-3 text-xs text-muted">Resend’s free plan allows up to 3,000 emails per month to unverified domains; upgrade to send more.</p>
      </details>
    </>
  );
}
