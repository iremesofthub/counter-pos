"use client";

import { useState } from "react";
import { BUSINESS_TYPES, cannotDisable, cannotEnable, cleanConfig, feature, FEATURE_KEYS, setFeature, setType, TYPE_LABEL, type Config } from "@/lib/features";
import { call, Section, SuspendDialog } from "../shared";
import type { TabProps } from "./types";

type Notice = { ok: boolean; text: string };
const said = (notice?: Notice) => notice && <span role="status" className={notice.ok ? "text-ok" : "text-bad"}>{notice.text}</span>;
const reason = (e: unknown) => (e instanceof Error ? e.message : String(e));

function Profile({ details, reload }: TabProps) {
  const b = details.business;
  const [notice, setNotice] = useState<Notice>();
  const [busy, setBusy] = useState(false);

  async function save(form: FormData) {
    setBusy(true);
    setNotice(undefined);
    try {
      await call("superadmin_set_profile", {
        target: b.id, business_name: String(form.get("name")), branch_name: String(form.get("branch")),
        new_phone: String(form.get("phone")), new_address: String(form.get("address")),
      });
      setNotice({ ok: true, text: "Saved" });
      reload();
    } catch (e) {
      setNotice({ ok: false, text: reason(e) });
    }
    setBusy(false);
  }

  const fields = [["name", "Business name", b.name, true], ["branch", "Branch name", b.branch, true], ["phone", "Phone", b.phone, false], ["address", "Address", b.address, false]] as const;
  return (
    <Section title="Business profile">
      <form className="space-y-3 p-4" onSubmit={(e) => { e.preventDefault(); save(new FormData(e.currentTarget)); }}>
        <div className="grid gap-3 sm:grid-cols-2">
          {fields.map(([name, label, value, required]) => (
            <label key={name} className="block space-y-1">
              <span className="font-medium">{label}</span>
              <input className="field" name={name} defaultValue={value ?? ""} required={required} />
            </label>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <button className="btn btn-primary" disabled={busy}>Save profile</button>
          {said(notice)}
        </div>
      </form>
    </Section>
  );
}

function TypesAndFeatures({ details, reload }: TabProps) {
  const b = details.business;
  const [config, setConfig] = useState<Config>(() => cleanConfig(b));
  const [notice, setNotice] = useState<Notice>();
  const [busy, setBusy] = useState(false);

  function change(next: () => Config) {
    try {
      setConfig(next());
      setNotice(undefined);
    } catch (e) {
      setNotice({ ok: false, text: reason(e) });
    }
  }

  async function save() {
    setBusy(true);
    setNotice(undefined);
    try {
      await call("superadmin_set_config", { target: b.id, new_types: config.types, new_features: config.features });
      setNotice({ ok: true, text: "Saved" });
      reload();
    } catch (e) {
      setNotice({ ok: false, text: reason(e) });
    }
    setBusy(false);
  }

  return (
    <Section title="Types and features">
      <div className="space-y-3 p-4">
        <p className="text-muted">The plan still decides which paid features the business can use. Switching one off hides it and deletes nothing.</p>
        <fieldset className="space-y-1">
          <legend className="font-medium">Business types</legend>
          {BUSINESS_TYPES.map((t) => (
            <label key={t} className="flex items-center gap-2">
              <input type="checkbox" checked={config.types.includes(t)} onChange={(e) => change(() => setType(config, t, e.target.checked))} />
              {TYPE_LABEL[t]}
            </label>
          ))}
        </fieldset>
        <fieldset className="space-y-2">
          <legend className="font-medium">Features</legend>
          {FEATURE_KEYS.filter((k) => !feature(k).planned).map((key) => {
            const on = config.features.includes(key);
            const blocked = on ? cannotDisable(config, key) : cannotEnable(config, key);
            return (
              <label key={key} className="flex items-start gap-2">
                <input type="checkbox" className="mt-1" checked={on} disabled={!!blocked} onChange={(e) => change(() => setFeature(config, key, e.target.checked))} />
                <span>{feature(key).label}<span className="block text-xs text-muted">{blocked ?? feature(key).about}</span></span>
              </label>
            );
          })}
        </fieldset>
        <div className="flex items-center gap-2">
          <button type="button" className="btn btn-primary" disabled={busy} onClick={save}>Save types and features</button>
          {said(notice)}
        </div>
      </div>
    </Section>
  );
}

export function SettingsTab(props: TabProps) {
  const b = props.details.business;
  const [suspending, setSuspending] = useState<boolean>();
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <div className="space-y-4">
        <Profile {...props} />
        <Section title={b.suspendedAt ? "Suspended" : "Suspend this business"}>
          <div className="space-y-3 p-4">
            <p className="text-muted">Suspending stops its people from using the system and its customers from ordering. No data is deleted.</p>
            <button type="button" className={`btn ${b.suspendedAt ? "btn-primary" : "text-bad"}`} onClick={() => setSuspending(!b.suspendedAt)}>
              {b.suspendedAt ? "Reactivate" : "Suspend business"}
            </button>
          </div>
        </Section>
      </div>
      <TypesAndFeatures {...props} />
      {suspending !== undefined && <SuspendDialog business={b} suspend={suspending} onDone={props.reload} onClose={() => setSuspending(undefined)} />}
    </div>
  );
}
