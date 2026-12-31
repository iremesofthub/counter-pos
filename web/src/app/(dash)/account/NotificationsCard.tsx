"use client";

import { useConfig } from "@/lib/config";
import { QUIET_TIME_SLOTS, saveNotificationPrefs, useNotificationPrefs, type NotificationPrefs } from "@/lib/notification-prefs";
import { canOpen, type Role } from "@/lib/roles";

function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 py-2">
      <span>{label}</span>
      <input type="checkbox" role="switch" className="peer sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="relative h-5 w-9 shrink-0 rounded-full bg-line transition-colors after:absolute after:left-0.5 after:top-0.5 after:size-4 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:bg-accent peer-checked:after:translate-x-4 peer-focus-visible:outline-2 peer-focus-visible:outline-link" />
    </label>
  );
}

/** What this person's bell shows, on this device. Only the kinds their role can receive are offered. */
export function NotificationsCard({ userId, role, hidden }: { userId: string; role: Role; hidden: string[] }) {
  const config = useConfig();
  const prefs = useNotificationPrefs(userId);
  const preparing = !!config?.features.includes("kitchen");
  const kinds = ([
    ["stock", "Low stock", canOpen(role, "/stock", hidden)],
    ["kitchen", "New kitchen orders", preparing && canOpen(role, "/kitchen", hidden)],
    ["ready", "Orders ready to serve", preparing && canOpen(role, "/pickup", hidden)],
  ] as const).filter(([, , offered]) => offered);
  const save = (change: Partial<NotificationPrefs>) => saveNotificationPrefs(userId, { ...prefs, ...change });

  return (
    <section className="card p-4">
      <h2 className="border-b border-line pb-3 text-[15px] font-semibold">Notifications</h2>
      <div className="pt-2">
        {kinds.map(([key, label]) => <Switch key={key} label={label} checked={prefs[key]} onChange={(on) => save({ [key]: on })} />)}
        <div className={kinds.length ? "mt-2 border-t border-line pt-2" : ""}>
          <Switch label="Do not disturb" checked={prefs.dnd} onChange={(dnd) => save({ dnd })} />
          <div className="grid grid-cols-2 gap-2">
            {(["from", "to"] as const).map((end) => (
              <label key={end} className="space-y-1">
                <span className="text-xs text-muted">{end === "from" ? "From" : "To"}</span>
                <select className="field" value={prefs[end]} disabled={!prefs.dnd} onChange={(e) => save({ [end]: e.target.value })}>
                  {QUIET_TIME_SLOTS.map((time) => <option key={time}>{time}</option>)}
                </select>
              </label>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
